const { student, auth } = require('../../utils/api')
const { paintCard } = require('../../utils/share-card')
const haptic = require('../../utils/haptic')
const A = require('../../utils/adapter')

// 考勤码 → .sk-tag 配色（0 未签到留默认灰边）
const ATT_CLS = { 1: 'g', 2: 'y', 3: 'b', 4: 'r' }
const PAGE_SIZE = 20

// 三栏各自的空态：一句话说清「为什么这里是空的」，而不是三栏共用一句
const EMPTY = [
  { t: '还没有上课记录', s: '上过课并签到后，这里会按课次列出来' },
  { t: '还没有作业', s: '老师布置作业后，这里能看到提交与截止' },
  { t: '还没有课堂反馈', s: '老师写完课后反馈，会出现在这里' }
]

/**
 * 出勤概览：迟到算到课，请假不计入分母。
 * 「请假」不是表现问题 —— 算进缺勤会冤枉学生，算进到课又会美化数据，
 * 唯一诚实的做法是从分母里拿掉，并在明细里单独列出来。
 */
function summarize(list) {
  const arr = list || []
  let onTime = 0
  let late = 0
  let leave = 0
  let absent = 0
  arr.forEach((it) => {
    const s = it.status
    if (s === 1) onTime++
    else if (s === 2) late++
    else if (s === 3) leave++
    else absent++ // 0 未签到 / 4 缺勤：都算没到
  })
  const base = arr.length - leave
  return {
    ready: true,
    total: arr.length,
    onTime: onTime,
    late: late,
    leave: leave,
    absent: absent,
    rate: base > 0 ? Math.round(((onTime + late) / base) * 100) : null
  }
}

/**
 * 3 行大约能放多少字：正文 13px，每字约 13px 宽；可用宽 = 屏宽 − 页面左右 40 − 卡片左右 32。
 * 用它决定「要不要给展开开关」—— 写死阈值的话，
 * 窄屏上会「被截断却没有展开按钮」，宽屏上会「没截断却给个展开」。
 */
function foldLimit() {
  let w = 375
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    w = (info && info.windowWidth) || 375
  } catch (e) {
    w = 375
  }
  const perLine = Math.max(10, Math.floor((w - 72) / 13))
  return perLine * 3
}

/** 版块序号：只给实际出现的版块编号，隐藏的版块不留空号 */
function sectionNumbers(d) {
  let n = 0
  const out = {}
  if (d.base.length) out.base = ++n
  if (d.goal || d.note) out.plan = ++n
  if (d.courses.length) out.courses = ++n
  if (d.parents.length) out.parents = ++n
  out.records = ++n
  return out
}

Page({
  data: {
    id: null,
    loading: true,
    error: '',
    d: null,
    secs: {},
    avatarBad: false,
    tab: 0,
    tabs: ['考勤', '作业', '反馈'],
    counts: [0, 0, 0],
    items: [],
    more: false,
    moreLoading: false,
    allShown: false,
    emptyT: EMPTY[0].t,
    emptyS: EMPTY[0].s,
    tabLoading: false,
    tabError: '',
    // 出勤概览：随考勤首屏一起算，KPI 第三格与考勤栏顶部的概览条共用这一份
    att: { ready: false, total: 0, rate: null, onTime: 0, late: 0, leave: 0, absent: 0 },
    // 长文本折叠：默认收起，只在真的超过 3 行时才给开关
    goalFold: true,
    noteFold: true,
    goalLong: false,
    noteLong: false,
    // 分享抽屉：cardPath 是画好后导出的临时图片，抽屉里显示它（不是画布本身）
    shareOpen: false,
    cardPath: '',
    cardError: false,
    shW: 300,
  },

  onLoad(q) {
    this._alive = true
    this._tabReqSeq = 0
    this._shareSeq = 0
    // 每栏各自的分页游标与总数：切栏不串号，加载更多从各自断点续
    this.pages = [1, 1, 1]
    this.totals = [0, 0, 0]
    this.setData({ id: q && q.id ? q.id : null })
    this.load()
  },

  onUnload() {
    this._alive = false
    this._shareSeq = (this._shareSeq || 0) + 1
    if (this._shareTimer) {
      clearTimeout(this._shareTimer)
      this._shareTimer = null
    }
  },

  onPullDownRefresh() {
    this.pages = [1, 1, 1]
    this.totals = [0, 0, 0]
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  async load() {
    if (!this.data.id) {
      this.setData({ loading: false, error: '缺少学员 id' })
      return
    }
    this.setData({ loading: true, error: '', avatarBad: false })
    try {
      const raw = await student.detail(this.data.id)
      const d = A.toStudentDetail(raw)
      d.kpi = [
        { k: '剩余课时', v: d.remaining != null ? d.remaining : 0, u: '课时', warn: d.remaining != null && d.remaining <= 3 },
        { k: '在读课程', v: d.courses.length, u: '门', warn: false }
      ]
      d.lowCourses = d.courses.filter((c) => c.low).map((c) => c.name)
      d.stateText = d.active ? '在读' : '已停用'
      const limit = foldLimit()
      this.setData({
        d,
        loading: false,
        secs: sectionNumbers(d),
        goalLong: (d.goal || '').length > limit,
        noteLong: (d.note || '').length > limit,
        goalFold: true,
        noteFold: true
      })
      // 先出封头与档案，再读记录：首屏不被 20 条考勤拖住
      this.loadTab(0).then(() => this.prefetchCounts())
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '学员加载失败' })
    }
  },

  retry() {
    this.load()
  },

  /** 头像加载失败就回退首字：外链图挂了不该留一个空框 */
  onAvatarError() {
    this.setData({ avatarBad: true })
  },

  /**
   * 另外两栏的总数：首屏只读考勤，但页签上的角标应当一次就位。
   * 用 pageSize=1 只取 total，代价是一次轻查询；失败就静默 ——
   * 角标少一个不是错误，切到那一栏时仍会重新取。
   */
  async prefetchCounts() {
    try {
      const [hw, sr] = await Promise.all([
        student.homeworks(this.data.id, { page: 1, pageSize: 1 }),
        student.studyRecords(this.data.id, { page: 1, pageSize: 1 })
      ])
      const counts = this.data.counts.slice()
      if (!counts[1]) counts[1] = (hw && hw.total) || 0
      if (!counts[2]) counts[2] = (sr && sr.total) || 0
      this.setData({ counts })
    } catch (e) {
      /* 静默：只是少一个角标 */
    }
  },

  swTab(e) {
    const tab = Number(e.currentTarget.dataset.i)
    if (tab === this.data.tab) return
    haptic.light()
    this.setData({ tab, items: [], tabError: '', more: false, allShown: false })
    this.loadTab(tab)
  },

  loadTab(tab, append) {
    const seq = ++this._tabReqSeq
    const pageNo = append ? this.pages[tab] + 1 : 1
    if (append) {
      this.setData({ moreLoading: true })
    } else {
      this.setData({
        tabLoading: true,
        tabError: '',
        items: [],
        more: false,
        allShown: false,
        emptyT: EMPTY[tab].t,
        emptyS: EMPTY[tab].s
      })
    }

    return this.fetchTab(tab, pageNo)
      .then(({ items, total }) => {
        if (!this._alive || seq !== this._tabReqSeq || tab !== this.data.tab) return
        this.pages[tab] = pageNo
        this.totals[tab] = total
        const merged = append ? this.data.items.concat(items) : items
        const counts = this.data.counts.slice()
        counts[tab] = total
        this.setData({
          items: merged,
          counts,
          tabLoading: false,
          moreLoading: false,
          more: merged.length < total,
          // 只在真的翻过页时才说「已读完」：总共 8 条时这句话是噪声
          allShown: total > PAGE_SIZE && merged.length >= total
        })
      })
      .catch((e) => {
        if (!this._alive || seq !== this._tabReqSeq || tab !== this.data.tab) return
        if (append) {
          this.setData({ moreLoading: false })
          wx.showToast({ title: '没能读到更多', icon: 'none' })
        } else {
          this.setData({
            tabLoading: false,
            tabError: (e && e.message) || '加载失败',
            items: []
          })
        }
      })
  },

  async fetchTab(tab, pageNo) {
    const id = this.data.id
    let r = null
    let items = []

    if (tab === 0) {
      r = await student.attendance(id, { page: pageNo, pageSize: PAGE_SIZE })
      const raw = (r && r.items) || []
      // 概览只按第一页算（「近 20 次」），加载更多不重算，避免口径随滚动漂移
      if (pageNo === 1) {
        const sAtt = summarize(raw)
        const r0 = sAtt.rate
        sAtt.scaleOn = r0 == null ? 0 : Math.max(0, Math.min(10, Math.round(r0 / 10)))
        sAtt.scaleCls = r0 == null ? 'n' : (r0 >= 75 ? 'g' : (r0 >= 60 ? 'y' : 'r'))
        sAtt.verdict = r0 == null ? '暂无' : (r0 >= 90 ? '很稳定' : (r0 >= 75 ? '较稳定' : (r0 >= 60 ? '需留意' : '需关注')))
        sAtt.verdictCls = r0 == null ? 'none' : (r0 >= 75 ? 'ok' : (r0 >= 60 ? 'warn' : 'bad'))
        this.setData({ att: sAtt })
      }
      items = raw.map((it) => {
        // time = 签到时间 ?? 课次开始时间：只有真的落过签到时刻才写得出「几点签到」
        const start = A.toLocal(it.startTime)
        const sign = A.toLocal(it.time)
        const signed = !!(start && sign && sign.getTime() !== start.getTime())
        return {
          id: it.businessId,
          n: it.title || '课程',
          t: A.mdhm(it.startTime) + (signed ? ' · 签到 ' + A.hhmm(it.time) : ''),
          s: A.attendanceText(it.status),
          cls: ATT_CLS[it.status] || ''
        }
      })
    } else if (tab === 1) {
      r = await student.homeworks(id, { page: pageNo, pageSize: PAGE_SIZE })
      items = ((r && r.items) || []).map((it) => {
        const st = A.toLocal(it.startTime) // 布置给该生的时间
        const dl = A.toLocal(it.time) // 截止时间；后端在无截止时兜底成作业创建时间
        const hasDl = !!(st && dl && dl.getTime() > st.getTime())
        const h = A.HOMEWORK_STUDENT_STATUS[it.status] || {}
        return {
          id: it.businessId,
          n: it.title || '作业',
          t: (st ? '布置 ' + A.md(it.startTime) : '') + (hasDl ? ' · 截止 ' + A.md(it.time) : ' · 未设截止'),
          s: h.t || '—',
          cls: h.c || '',
          go: it.businessId ? '/pages/hw-detail/hw-detail?id=' + it.businessId : ''
        }
      })
    } else {
      r = await student.studyRecords(id, { page: pageNo, pageSize: PAGE_SIZE })
      items = ((r && r.items) || []).map((it) => {
        const s = A.toStudy(it)
        const lines = []
        if (s.performance) lines.push({ k: '表现', v: s.performance })
        if (s.weakness) lines.push({ k: '薄弱', v: s.weakness })
        if (s.plan) lines.push({ k: '下一步', v: s.plan })
        return { id: s.id, n: s.summary || '课堂反馈', t: s.time, teacher: s.teacher, rating: s.rating, lines: lines }
      })
    }

    const total = r && r.total != null ? r.total : items.length
    return { items, total }
  },

  loadMore() {
    if (this.data.moreLoading || !this.data.more) return
    this.loadTab(this.data.tab, true)
  },

  retryTab() {
    this.loadTab(this.data.tab)
  },

  toggleGoal() {
    this.setData({ goalFold: !this.data.goalFold })
  },

  toggleNote() {
    this.setData({ noteFold: !this.data.noteFold })
  },

  /**
   * 家长号码：点一下给两个动作。
   * 档案页最常见的下一步就是联系家长，让老师手抄一遍号码是最没道理的摩擦。
   */
  callParent(e) {
    const i = Number(e.currentTarget.dataset.i)
    const p = (this.data.d && this.data.d.parents[i]) || null
    const mobile = p && p.mobile
    if (!mobile) return
    wx.showActionSheet({
      itemList: ['拨打电话', '复制号码'],
      success: (res) => {
        if (res.tapIndex === 0) {
          wx.makePhoneCall({ phoneNumber: mobile, fail: () => {} })
        } else {
          wx.setClipboardData({ data: mobile })
        }
      },
      fail: () => {}
    })
  },

  goItem(e) {
    const url = e.currentTarget.dataset.go
    if (url) wx.navigateTo({ url })
  },

  /** 主操作：跳到「档案分析」二级页（指标 + AI 解读） */
  goAnalysis() {
    haptic.light()
    wx.navigateTo({ url: '/pages/student-analysis/student-analysis?id=' + this.data.id })
  },

  /* ═══════ 分享 ═══════ */

  openShare() {
    if (!this.data.d || this.data.shareOpen) return
    const shareSeq = ++this._shareSeq
    this.setData({ shareOpen: true, cardPath: '', cardError: false })
    this._ensureOrg().then(() => {
      if (!this._alive || shareSeq !== this._shareSeq || !this.data.shareOpen) return
      // 等一帧：抽屉与隐藏画布都挂上再查节点，早一帧会拿到空节点
      if (this._shareTimer) clearTimeout(this._shareTimer)
      this._shareTimer = setTimeout(() => this.buildShareCard(shareSeq, 0), 60)
    })
  },

  closeShare() {
    this._shareSeq = (this._shareSeq || 0) + 1
    if (this._shareTimer) {
      clearTimeout(this._shareTimer)
      this._shareTimer = null
    }
    this.setData({ shareOpen: false })
  },

  /** 遮罩上的 catchtouchmove 落点：只挡穿透，不做别的事 */
  noop() {},

  /** 机构名只有 /api/auth/me 有：分享时才取一次。取不到就不画这一行 —— 卡片给家长的，不编名字 */
  _ensureOrg() {
    if (this._org !== undefined) return Promise.resolve(this._org)
    this._org = ''
    return auth
      .me()
      .then((me) => {
        this._org = (me && me.tenantName) || ''
        return this._org
      })
      .catch(() => '')
  },

  /**
   * 画卡：隐藏画布只负责出图，抽屉里显示的是导出的临时图片。
   *
   * 为什么不让画布直接进抽屉：canvas 在小程序里走**原生层**，放在 position:fixed
   * 的容器里不参与该父级布局，会自己贴到视口顶端 —— 卡片飞到页面上方、抽屉里空一大片。
   * 让它留在文档流的屏幕外画完即导图，抽屉里就只剩一个普通 <image>，位置跟 flex 走。
   *
   * 卡高按内容算：先按上限试画拿到真实高度，再裁到那个高度重画（改 node.height 会清空画布）。
   */
  buildShareCard(shareSeq, attempt) {
    const seq = shareSeq != null ? shareSeq : this._shareSeq
    const tries = attempt || 0
    const d = this.data.d
    if (!d || !this._alive || !this.data.shareOpen || seq !== this._shareSeq) return
    const q = wx.createSelectorQuery().in(this)
    q.select('#shareCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!this._alive || !this.data.shareOpen || seq !== this._shareSeq) return
        const node = res && res[0] && res[0].node
        if (!node) {
          if (tries >= 5) {
            this.setData({ cardError: true })
            return
          }
          if (this._shareTimer) clearTimeout(this._shareTimer)
          this._shareTimer = setTimeout(() => this.buildShareCard(seq, tries + 1), 80)
          return
        }
        const W = 300
        const MAX = 660
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        const dpr = Math.min(3, info.pixelRatio || 2)
        const ctx = node.getContext('2d')

        // 画布顶部留一条卡外纸边（18px）：胶带要骑在边框上，上半截必须画在卡外
        const PAD = 18
        const paint = (h, img) => {
          node.width = W * dpr
          node.height = (h + PAD) * dpr
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          return paintCard(ctx, W, h, d, this.data.att, this._org, img, PAD)
        }

        const finish = (img) => {
          if (!this._alive || !this.data.shareOpen || seq !== this._shareSeq) return
          const total = paint(MAX, img)
          paint(total - PAD, img)
          const showW = Math.min(W, Math.max(200, (info.windowWidth || 375) - 72))
          wx.canvasToTempFilePath({
            canvas: node,
            destWidth: node.width,
            destHeight: node.height,
            success: (r) => {
              if (this._alive && this.data.shareOpen && seq === this._shareSeq) {
                this.setData({ cardPath: r.tempFilePath, shW: showW, cardError: false })
              }
            },
            fail: () => {
              if (this._alive && this.data.shareOpen && seq === this._shareSeq) {
                this.setData({ cardError: true, shW: showW })
              }
            }
          })
        }

        finish(null)
        if (d.avatar) {
          const img = node.createImage()
          img.onload = () => finish(img)
          img.onerror = () => {}
          img.src = d.avatar
        }
      })
  },

  saveCard() {
    if (this._savingCard) return
    const path = this.data.cardPath
    if (!path) {
      wx.showToast({ title: '卡片还在生成', icon: 'none' })
      return
    }
    this._savingCard = true
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: (err) => {
        const msg = String((err && err.errMsg) || '')
        if (/cancel/i.test(msg)) return
        // 拒绝了相册权限：给一条出路，而不是无声失败
        if (/auth|deny|denied/i.test(msg)) {
          wx.showModal({
            title: '需要相册权限',
            content: '在系统设置里允许保存图片，再试一次',
            confirmText: '去设置',
            success: (m) => {
              if (m.confirm) wx.openSetting()
            }
          })
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' })
        }
      },
      complete: () => { this._savingCard = false }
    })
  },

  onShareAppMessage() {
    const d = this.data.d || {}
    return {
      title: (d.name || '学员') + ' 的学员档案',
      path: '/pages/student-detail/student-detail?id=' + this.data.id
    }
  }
})
