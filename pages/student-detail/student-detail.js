const { student, auth, points } = require('../../utils/api')
const { getRole } = require('../../utils/role')
const { paintCard } = require('../../utils/share-card')
const haptic = require('../../utils/haptic')
const A = require('../../utils/adapter')

// 考勤码 → .sk-tag 配色（0 未签到留默认灰边）
const ATT_CLS = { 1: 'g', 2: 'y', 3: 'b', 4: 'r' }
const PAGE_SIZE = 20

// 四栏动态记录各自的空态（顺序：0 课后反馈 · 1 作业批阅 · 2 考勤记录 · 3 积分明细）
const EMPTY = [
  { t: '还没有课堂反馈', s: '老师写完每节课的课后反馈后，会按课次清晰展示在这里' },
  { t: '还没有作业记录', s: '老师布置作业并批阅后，评分、小红花与评语都会展示在这里' },
  { t: '还没有考勤记录', s: '上过课并签到后，这里会按课程与课次时间列出来' },
  { t: '还没有积分明细', s: '课后反馈打分、手动调分与兑换礼物记录都会展示在这里' }
]


const PT_WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function fmtPtNum(v, signed) {
  const n = Math.round((Number(v) || 0) * 10) / 10
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1)
  if (signed && n > 0) return '+' + s
  return s
}

function fmtPtLessonSlot(startIso, endIso) {
  const s = A.toLocal(startIso)
  if (!s) return ''
  const md = (s.getMonth() + 1) + '月' + s.getDate() + '日 ' + PT_WD[s.getDay()]
  const sh = String(s.getHours()).padStart(2, '0') + ':' + String(s.getMinutes()).padStart(2, '0')
  const e = A.toLocal(endIso)
  if (!e) return md + ' ' + sh
  const eh = String(e.getHours()).padStart(2, '0') + ':' + String(e.getMinutes()).padStart(2, '0')
  return md + ' ' + sh + '–' + eh
}

function mapPointRecord(r) {
  const pts = Number(r.points) || 0
  const st = r.sourceType
  let tagCls = 'pt-t-add'
  let barCls = 'bar-add'
  if (st === 1) {
    tagCls = pts >= 0 ? 'pt-t-fb-pos' : 'pt-t-fb-neg'
    barCls = pts >= 0 ? 'bar-fb-pos' : 'bar-fb-neg'
  } else if (st === 3) {
    tagCls = 'pt-t-sub'
    barCls = 'bar-sub'
  } else if (st === 4) {
    tagCls = 'pt-t-red'
    barCls = 'bar-red'
  }
  const lessonSlot = fmtPtLessonSlot(r.lessonStartTime, r.lessonEndTime)
  return {
    id: r.id,
    sourceType: st,
    sourceTypeName: r.sourceTypeName || '积分变动',
    points: pts,
    pointsText: fmtPtNum(pts, true),
    balanceText: fmtPtNum(r.balanceAfter, false),
    isPos: pts > 0,
    isNeg: pts < 0,
    tagCls,
    barCls,
    courseName: r.courseName || '',
    subject: r.subject || '',
    teacherName: r.teacherName || '',
    lessonSlot,
    hasLesson: !!(r.courseName || lessonSlot),
    rating: r.rating || 0,
    remark: r.remark || '',
    signatureUrl: r.signatureUrl || '',
    operatorName: r.operatorName || '系统',
    timeText: A.mdhm(r.createdTime) || '',
    go: r.scheduleId ? '/pages/lesson-detail/lesson-detail?id=' + r.scheduleId : ''
  }
}

function buildPtsSummary(r) {
  const total = Number(r && r.totalPoints) || 0
  const threshold = Number(r && r.redeemThreshold) || 30
  const pct = total <= 0 ? 0 : Math.min(100, Math.round((total / threshold) * 100))
  return {
    ready: true,
    totalPoints: total,
    totalText: fmtPtNum(total, false),
    canRedeem: !!(r && r.canRedeem),
    threshold,
    progressPct: pct,
    redeemedCount: (r && r.redeemedCount) || 0
  }
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 出勤概览：迟到算到课，请假不计入分母。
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
    else absent++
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

/** 第 5 栏「档案资料」内部版块序号：只给当前角色实际出现的版块编号 */
function sectionNumbers(d, role) {
  let n = 0
  const out = {}
  if (d.courses.length) out.courses = ++n
  if (d.base.length) out.base = ++n
  if (d.goal || (role === 'teacher' && d.note)) out.plan = ++n
  if (role !== 'student' && d.parents.length) out.parents = ++n
  return out
}

Page({
  data: {
    id: null,
    role: 'student',
    loading: true,
    error: '',
    d: null,
    secs: {},
    avatarBad: false,
    tab: 0,
    tabs: ['课后反馈', '作业批阅', '考勤记录', '积分明细', '档案资料'],
    shortTabs: ['反馈', '作业', '考勤', '积分', '档案'],
    counts: [0, 0, 0, 0, 0],
    pts: { ready: false, totalPoints: 0, totalText: '—', canRedeem: false, threshold: 30, progressPct: 0, redeemedCount: 0 },
    items: [],
    more: false,
    moreLoading: false,
    allShown: false,
    emptyT: EMPTY[0].t,
    emptyS: EMPTY[0].s,
    tabLoading: false,
    tabError: '',
    att: { ready: false, total: 0, rate: null, onTime: 0, late: 0, leave: 0, absent: 0 },
    goalFold: true,
    noteFold: true,
    goalLong: false,
    noteLong: false,
    shareOpen: false,
    cardPath: '',
    cardError: false,
    shW: 300
  },

  onLoad(q) {
    this._alive = true
    this._tabReqSeq = 0
    this._shareSeq = 0
    const role = getRole() || 'student'
    // 4 个分页动态栏各自游标（Tab 4「档案资料」由详情直接渲染，不分页）
    this.pages = [1, 1, 1, 1]
    this.totals = [0, 0, 0, 0]
    this._tabCache = {}
    this.setData({ id: q && q.id ? q.id : null, role })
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
    this.pages = [1, 1, 1, 1]
    this.totals = [0, 0, 0, 0]
    this._tabCache = {}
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
      d.remainingWarn = d.remaining != null && d.remaining <= 3
      d.lowCourses = d.courses.filter((c) => c.low).map((c) => c.name)
      d.stateText = d.active ? '在读' : '已停用'
      // 补齐每门课任课老师名称（adapter 未映射时从 raw.courses 回填）
      if (raw && Array.isArray(raw.courses) && Array.isArray(d.courses)) {
        const tMap = {}
        raw.courses.forEach((c) => { if (c && c.courseId) tMap[c.courseId] = c.teacherName || '' })
        d.courses = d.courses.map((c) => Object.assign({}, c, { teacherName: tMap[c.id] || c.teacherName || '' }))
      }
      const limit = foldLimit()
      const role = this.data.role
      this.setData({
        d,
        loading: false,
        secs: sectionNumbers(d, role),
        goalLong: (d.goal || '').length > limit,
        noteLong: (d.note || '').length > limit,
        goalFold: true,
        noteFold: true
      })
      if (this.data.tab < 4) {
        this.loadTab(this.data.tab).then(() => this.prefetchCounts())
      } else {
        this.prefetchCounts()
      }
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '学员加载失败' })
    }
  },

  retry() {
    this.load()
  },

  onAvatarError() {
    this.setData({ avatarBad: true })
  },

  async prefetchCounts() {
    try {
      const [hw, attRes, ptRes] = await Promise.all([
        student.homeworks(this.data.id, { page: 1, pageSize: 1 }).catch(() => null),
        student.attendance(this.data.id, { page: 1, pageSize: PAGE_SIZE }).catch(() => null),
        points.records(this.data.id, { page: 1, pageSize: 1 }).catch(() => null)
      ])
      const counts = this.data.counts.slice()
      if (!counts[1]) counts[1] = (hw && hw.total) || 0
      if (!counts[2]) counts[2] = (attRes && attRes.total) || 0
      if (ptRes && !counts[3]) counts[3] = ptRes.total || 0
      const rawAtt = (attRes && attRes.items) || []
      const sAtt = summarize(rawAtt)
      const r0 = sAtt.rate
      sAtt.scaleOn = r0 == null ? 0 : Math.max(0, Math.min(10, Math.round(r0 / 10)))
      sAtt.scaleCls = r0 == null ? 'n' : (r0 >= 75 ? 'g' : (r0 >= 60 ? 'y' : 'r'))
      sAtt.verdict = r0 == null ? '暂无' : (r0 >= 90 ? '很稳定' : (r0 >= 75 ? '较稳定' : (r0 >= 60 ? '需留意' : '需关注')))
      sAtt.verdictCls = r0 == null ? 'none' : (r0 >= 75 ? 'ok' : (r0 >= 60 ? 'warn' : 'bad'))
      const patch = { counts, att: sAtt }
      if (ptRes) patch.pts = buildPtsSummary(ptRes)
      this.setData(patch)
    } catch (e) {
      /* 静默 */
    }
  },

  swTab(e) {
    const tab = Number(e.currentTarget.dataset.i)
    if (tab === this.data.tab) return
    haptic.light()
    if (tab === 4) {
      this._tabReqSeq++
      this.setData({ tab: 4, tabLoading: false, tabError: '', more: false, allShown: false })
      return
    }
    const cached = this._tabCache && this._tabCache[tab]
    if (cached) {
      this._tabReqSeq++
      this.setData({
        tab,
        items: cached.items,
        tabLoading: false,
        tabError: '',
        moreLoading: false,
        more: cached.more,
        allShown: cached.allShown,
        emptyT: EMPTY[tab].t,
        emptyS: EMPTY[tab].s
      })
      return
    }
    this.loadTab(tab, false, true)
  },

  jumpToPoints() {
    haptic.light()
    if (this.data.tab !== 3) {
      const cached = this._tabCache && this._tabCache[3]
      if (cached) {
        this._tabReqSeq++
        this.setData({
          tab: 3,
          items: cached.items,
          tabLoading: false,
          tabError: '',
          more: cached.more,
          allShown: cached.allShown,
          emptyT: EMPTY[3].t,
          emptyS: EMPTY[3].s
        })
      } else {
        this.loadTab(3, false, true)
      }
    }
    wx.pageScrollTo({ selector: '#sd-records-sec', duration: 260 })
  },

  jumpToProfile() {
    haptic.light()
    if (this.data.tab !== 4) {
      this._tabReqSeq++
      this.setData({ tab: 4, tabLoading: false, tabError: '', more: false, allShown: false })
    }
    wx.pageScrollTo({ selector: '#sd-records-sec', duration: 260 })
  },

  previewPointSig(e) {
    const url = e.currentTarget.dataset.url
    if (!url) return
    wx.previewImage({ urls: [url], current: url })
  },

  loadTab(tab, append, switchTab) {
    if (tab >= 4) return Promise.resolve()
    const seq = ++this._tabReqSeq
    const pageNo = append ? (this.pages[tab] || 1) + 1 : 1
    if (append) {
      this.setData({ moreLoading: true })
    } else {
      // 单次原子 setData 同时切换 tab 与进入加载态，避免二次重排抖动
      const patch = {
        tabLoading: true,
        tabError: '',
        items: [],
        more: false,
        allShown: false,
        emptyT: EMPTY[tab].t,
        emptyS: EMPTY[tab].s
      }
      if (switchTab) patch.tab = tab
      this.setData(patch)
    }

    return this.fetchTab(tab, pageNo)
      .then(({ items, total, extra }) => {
        if (!this._alive || seq !== this._tabReqSeq || tab !== this.data.tab) return
        this.pages[tab] = pageNo
        this.totals[tab] = total
        const merged = append ? this.data.items.concat(items) : items
        const counts = this.data.counts.slice()
        counts[tab] = total
        const more = merged.length < total
        const allShown = total > PAGE_SIZE && merged.length >= total
        this._tabCache = this._tabCache || {}
        this._tabCache[tab] = { items: merged, total, more, allShown }
        const finalPatch = Object.assign({
          items: merged,
          counts,
          tabLoading: false,
          moreLoading: false,
          more,
          allShown
        }, extra || {})
        this.setData(finalPatch)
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
    const extra = {}

    if (tab === 0) {
      r = await student.studyRecords(id, { page: pageNo, pageSize: PAGE_SIZE })
      items = ((r && r.items) || []).map((it) => {
        const s = A.toStudy(it)
        const lines = []
        if (s.performance) lines.push({ k: '课堂表现', v: s.performance })
        if (s.weakness) lines.push({ k: '薄弱环节', v: s.weakness })
        if (s.plan) lines.push({ k: '下节计划', v: s.plan })
        const lessonTime = it.scheduleStartTime
          ? (A.mdhm(it.scheduleStartTime) + (it.scheduleEndTime ? '–' + A.hhmm(it.scheduleEndTime) : ''))
          : s.time
        return {
          id: s.id,
          courseName: it.courseName || '课堂学习反馈',
          lessonTime: lessonTime || '',
          n: s.summary || '老师已完成本节课学习反馈',
          t: s.time,
          teacher: s.teacher || '任课老师',
          rating: s.rating,
          hasFlower: !!it.hasFlower,
          lines,
          go: it.scheduleId ? '/pages/lesson-detail/lesson-detail?id=' + it.scheduleId : ''
        }
      })
    } else if (tab === 1) {
      r = await student.homeworks(id, { page: pageNo, pageSize: PAGE_SIZE })
      items = ((r && r.items) || []).map((it) => {
        const st = A.toLocal(it.startTime)
        const dl = A.toLocal(it.time)
        const hasDl = !!(st && dl && dl.getTime() > st.getTime())
        const h = A.HOMEWORK_STUDENT_STATUS[it.status] || {}
        const hasScore = it.score !== null && it.score !== undefined
        const maxS = it.maxScore ? Number(it.maxScore) : 0
        const scoreText = hasScore
          ? (maxS > 5 ? (it.score + '/' + maxS + '分') : (it.score + '星'))
          : ''
        return {
          id: it.businessId,
          courseName: it.courseName || '课程作业',
          teacher: it.teacherName || '',
          n: it.title || '作业',
          t: (st ? '布置 ' + A.md(it.startTime) : '') + (hasDl ? ' · 截止 ' + A.md(it.time) : ''),
          s: scoreText || h.t || '—',
          cls: hasScore ? 'g' : (h.c || ''),
          hasFlower: !!it.hasFlower,
          commentPreview: stripHtml(it.comment),
          hasSignature: !!it.signatureData,
          go: it.businessId ? ('/pages/hw-detail/hw-detail?id=' + it.businessId + '&studentId=' + id) : ''
        }
      })
    } else if (tab === 3) {
      r = await points.records(id, { page: pageNo, pageSize: PAGE_SIZE })
      if (pageNo === 1 && r) {
        extra.pts = buildPtsSummary(r)
      }
      items = ((r && r.items) || []).map(mapPointRecord)
    } else {
      r = await student.attendance(id, { page: pageNo, pageSize: PAGE_SIZE })
      const raw = (r && r.items) || []
      if (pageNo === 1) {
        const sAtt = summarize(raw)
        const r0 = sAtt.rate
        sAtt.scaleOn = r0 == null ? 0 : Math.max(0, Math.min(10, Math.round(r0 / 10)))
        sAtt.scaleCls = r0 == null ? 'n' : (r0 >= 75 ? 'g' : (r0 >= 60 ? 'y' : 'r'))
        sAtt.verdict = r0 == null ? '暂无' : (r0 >= 90 ? '很稳定' : (r0 >= 75 ? '较稳定' : (r0 >= 60 ? '需留意' : '需关注')))
        sAtt.verdictCls = r0 == null ? 'none' : (r0 >= 75 ? 'ok' : (r0 >= 60 ? 'warn' : 'bad'))
        extra.att = sAtt
      }
      items = raw.map((it) => {
        const start = A.toLocal(it.startTime)
        const sign = A.toLocal(it.time)
        const signed = !!(start && sign && sign.getTime() !== start.getTime())
        const range = A.mdhm(it.startTime) + (it.endTime ? '–' + A.hhmm(it.endTime) : '')
        return {
          id: it.businessId,
          courseName: it.courseName || it.title || '课程',
          teacher: it.teacherName || '',
          location: it.location || '',
          n: it.courseName || it.title || '课程',
          t: range,
          signText: signed ? ('签到 ' + A.hhmm(it.time)) : '',
          s: A.attendanceText(it.status),
          cls: ATT_CLS[it.status] || '',
          go: it.scheduleId ? '/pages/lesson-detail/lesson-detail?id=' + it.scheduleId : ''
        }
      })
    }

    const total = r && r.total != null ? r.total : items.length
    return { items, extra, total }
  },

  loadMore() {
    if (this.data.moreLoading || !this.data.more || this.data.tab >= 4) return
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

  callParent(e) {
    if (this.data.role === 'student') return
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

  goAnalysis() {
    if (this.data.role !== 'teacher') return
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

  noop() {},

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
