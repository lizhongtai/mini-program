const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const badge = require('../../utils/badge')
const aiIntent = require('../../utils/ai-intent')
const A = require('../../utils/adapter')
const { message, notice: noticeApi } = require('../../utils/api')
const { getRole, getActiveChildId } = require('../../utils/role')
const rich = require('../../utils/rich')

/**
 * 通知中心 —— 一条流同时装「系统消息」与「公告」，按类型分胶囊筛选。
 *
 * 数据源：
 *   /api/messages  消息流（审批 / 作业 / 考勤 / 调课…，带 relatedType+relatedId 可直达）
 *   /api/notices   公告（发布给全体或指定角色的正式通知，正文是 HTML）
 *
 * 「整理」= 多选后批量标为已读（后端只有 read / read-all，没有删除接口，
 * 所以不提供删除，避免做出刷新就回来的假功能）。
 */

/** 一页 100 条，滑到底再取下一页（后端 PagedRequest.Take 已把上限钳在 100） */
const PAGE_SIZE = 100

/** 分类定义：k 是内部键，label 前缀由计数拼出来 */
const CATS = [
  { k: 'all', name: '全部' },
  { k: 'unread', name: '未读' },
  { k: 'leave', name: '审批' },
  { k: 'hw', name: '作业' },
  { k: 'sys', name: '系统' }
]

/** RelatedType.Notice = 5：站内信里这一类是公告扇出来的复本，要和公告本体并成一行 */
const RELATED_NOTICE = 5

function stripHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/* ---------- 富文本 → rich-text ----------
   正文是管理端 wangEditor 产出的 HTML，各端按同一份渲染。rich-text 不吃页面 WXSS，
   所以格式只能靠内联样式带进去；现网原先用 stripHtml 打成纯文本，
   结果标题/加粗/列表/图片全丢，这就是「上传了图片但通知里不显示」的第二层成因
   （第一层是对象存储 403，在后端修）。 */

/* 样式表与清洗规则统一在 utils/rich.js —— 发布页的预览用的是同一份，
   两边只维护一张表，才不会出现「编辑时一个样、发出去另一个样」。 */
const toRichText = rich.toRichText

/** 消息时间：今天只给 HH:mm，昨天给「昨天」，更早给 MM-DD */
function timeText(v) {
  const d = A.toLocal(v)
  if (!d) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return A.hhmm(v)
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return '昨天'
  if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1 < 10 ? '0' : '') + (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate()
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()
}

/** 分组标签：置顶单独一段，其余按天切（今天 / 昨天 / MM-DD），解决「所有通知挤在一起」 */
function dayText(ts) {
  if (!ts) return '更早'
  const d = new Date(ts)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return '今天'
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return '昨天'
  if (d.getFullYear() === now.getFullYear()) {
    return (d.getMonth() + 1 < 10 ? '0' : '') + (d.getMonth() + 1) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate()
  }
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()
}

/** 后端消息类型 → 展示分类 + 图标块 */
const TYPE_META = {
  1: { cat: 'sys', ic: '系', bg: 'var(--sk-blue-face)', color: 'var(--sk-blue-text)' },
  2: { cat: 'sys', ic: '调', bg: 'var(--sk-yellow-face)', color: 'var(--sk-yellow-text)' },
  3: { cat: 'hw', ic: '业', bg: 'var(--sk-yellow-face)', color: 'var(--sk-yellow-text)' },
  4: { cat: 'sys', ic: '勤', bg: 'var(--sk-green-face)', color: 'var(--sk-green-text)' },
  5: { cat: 'sys', ic: '学', bg: 'var(--sk-green-face)', color: 'var(--sk-green-text)' },
  6: { cat: 'leave', ic: '审', bg: 'var(--sk-red-face)', color: 'var(--sk-red-text)' },
  7: { cat: 'sys', ic: '告', bg: 'var(--sk-blue-face)', color: 'var(--sk-blue-text)' },
  // 课程超时未结束提醒：橙红警示，与普通系统消息区分开
  8: { cat: 'sys', ic: '超', bg: 'var(--sk-red-face)', color: 'var(--sk-red-text)' }
}

const NOTICE_META = { cat: 'sys', ic: '告', bg: 'var(--sk-blue-face)', color: 'var(--sk-blue-text)' }

/** 公告出处：发布人 + 身份；同名时不重复挂身份（管理员身份中文由后端 RoleMeta 兜住） */
function noticeSrc(it) {
  const name = it.publisherName || ''
  const role = it.publisherRoleName || ''
  if (name && role && role !== name) return '公告 · ' + name + '（' + role + '）'
  if (name) return '公告 · ' + name
  return '公告'
}

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  data: {
    topPad: 100,
    veilH: 100,
    bottomPad: 80,
    cats: CATS.map((c) => ({ k: c.k, label: c.name })),
    catIndex: 0,
    all: [],
    list: [],
    unread: 0,
    loading: true,
    loadError: '',
    // 下滑续取
    hasMore: true,
    loadingMore: false,
    // 整理模式
    tidy: false,
    picked: {},
    pickedCount: 0,
    // 详情弹层
    pop: null,
    popOpen: false,
    // 返回顶部按钮：滚过一屏才出现
    showTop: false
  },

  observers: {
    popOpen(v) {
      this.triggerEvent('lockscroll', { locked: !!v })
    }
  },

  lifetimes: {
    attached() {
      if (typeof this.onTabLoad === 'function') this.onTabLoad()
    },
    detached() {
      if (typeof this.onTabUnload === 'function') this.onTabUnload()
    }
  },

  methods: {
    getTabBar() {
      return tabNav.getTabBar()
    },

    onTabLoad() {
      this._alive = true
      this._reqId = 0
      const m = sk.metrics()
      this.setData({ topPad: m.topPad, veilH: m.topPad, bottomPad: m.bottomPad })
      // 已取回的原始行只放在实例上：翻页要增量合并，但 setData 只送加工后的列表，
      // 免得每页 100 条 × 两端数据整体过一遍通信层。
      this._msgs = []
      this._notices = []
      this._mp = 0
      this._np = 0
      this._msgMore = true
      this._noticeMore = true
      // 阈值 = 一屏高度。取不到就退 600，别让按钮永远不出现
      let h = 0
      try {
        const w = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        h = (w && w.windowHeight) || 0
      } catch (e) { h = 0 }
      this._topLine = h || 600
    },

    /**
     * 滚动：只判「要不要显示返回顶部」。
     *
     * 不要在每次滚动都 setData —— onPageScroll 一秒能触发几十次，
     * 每次都过通信层会让列表滚动发涩。只在**状态翻转**时写一次。
     */
    onTabPageScroll(e) {
      const show = (e.scrollTop || 0) > this._topLine
      if (show !== this.data.showTop) this.setData({ showTop: show })
    },

    /**
     * 回到顶部。
     * 先把按钮收起来再滚：滚动是 300ms 动画，让按钮跟着内容一起往上飘很怪；
     * 收起来的同时它也变成要淡出，等滚到顶时刚好消失。
     */
    backTop() {
      this.setData({ showTop: false })
      wx.pageScrollTo({ scrollTop: 0, duration: 300, fail: () => {} })
    },

    onTabShow() {
      sk.syncTab(this, 3)
      badge.apply(this)   // 角标常驻：从全局共享态回填本页 tab-bar 实例
      aiIntent.greet('/pages/notice/notice')
      const curRole = getRole() || 'student'
      let curUid = ''
      try {
        const ui = wx.getStorageSync('user_info') || {}
        curUid = String(ui.userId || ui.teacherId || ui.studentId || ui.phone || '')
      } catch (e) {}
      const sessionKey = curRole + '_' + curUid
      if (this._sessionKey && this._sessionKey !== sessionKey) {
        this._lastLoadedAt = 0
      }
      this._sessionKey = sessionKey
      if (!this._lastLoadedAt || Date.now() - this._lastLoadedAt > 15000 || !this.data.all.length) {
        this.load()
      }
    },

    onTabPullDownRefresh() {
      this.load().finally(() => wx.stopPullDownRefresh())
    },

    onTabReachBottom() {
      this.loadMore()
    },

    onTabUnload() {
      this._alive = false
      clearTimeout(this._popCloseTimer)
    },

    syncBadge(n) {
      const v = Math.max(0, Number(n) || 0)
      this.setData({ unread: v })
      const tb = this.getTabBar && this.getTabBar()
      if (tb && tb.setBadge) tb.setBadge(badge.SLOT.NOTICE, v)
      badge.set(badge.SLOT.NOTICE, v)
    },

    /** 第一页：清空游标重取两端 */
    async load() {
      this._reqId = (this._reqId || 0) + 1
      this._msgs = []
      this._notices = []
      this._mp = 0
      this._np = 0
      this._msgMore = true
      this._noticeMore = true
      this._lastLoadedAt = Date.now()
      this.setData({ loading: true, loadError: '', hasMore: true, loadingMore: false })
      await this.fetch(1, this._reqId)
    },

    /** 滑到底：哪一端还有就继续翻那一端，两端同步推进，避免第 2 页整页都是同一类 */
    async loadMore() {
      if (this.data.loadingMore || this.data.loading) return
      if (!this._msgMore && !this._noticeMore) return
      this.setData({ loadingMore: true })
      await this.fetch(0, this._reqId)
      if (this._alive) this.setData({ loadingMore: false })
    },

    /**
     * @param first 1 = 首屏（任一端失败要能报错），0 = 续取（失败只停止这一次，用户再往下滑可以重试）
     */
    async fetch(first, reqId) {
      const wantMsg = !!(first || this._msgMore)
      const wantNotice = !!(first || this._noticeMore)
      try {
        const [msgRes, noticeRes] = await Promise.all([
          wantMsg ? message.list({ page: this._mp + 1, pageSize: PAGE_SIZE }) : Promise.resolve(null),
          wantNotice ? noticeApi.list({ page: this._np + 1, pageSize: PAGE_SIZE }) : Promise.resolve(null)
        ])
        if (!this._alive || reqId !== this._reqId) return

        if (msgRes) {
          this._msgs = this._append(this._msgs, this.mapMsgs(msgRes.items), 'rawId')
          this._mp += 1
          this._msgMore = this._msgs.length < Number(msgRes.total || 0) && (msgRes.items || []).length > 0
        }
        if (noticeRes) {
          this._notices = this._append(this._notices, this.mapNotices(noticeRes.items), 'rawId')
          this._np += 1
          this._noticeMore = this._notices.length < Number(noticeRes.total || 0) && (noticeRes.items || []).length > 0
        }

        const all = this.buildAll()
        this.setData({ loading: false, loadError: '', all, hasMore: this._msgMore || this._noticeMore })
        this.applyCat(this.data.catIndex, all)
        this.refreshUnread()
      } catch (e) {
        if (!this._alive || reqId !== this._reqId) return
        if (first) {
          this.setData({ loading: false, hasMore: false, loadError: (e && e.message) || '通知加载失败', all: [], list: [] })
        } else {
          // 续取失败：已有内容留在屏上，游标不推进，hasMore 保持原值让用户能再滑一次重试
          this.setData({ loading: false, loadingMore: false, loadError: '' })
        }
      }
    },

    /** 翻页期间库里可能新增/回撤数据，导致上一页边界那几条重复返回 —— 按 rawId 去重再收 */
    _append(existing, incoming, key) {
      if (!incoming || !incoming.length) return existing
      const seen = {}
      existing.forEach((x) => { seen[x[key]] = 1 })
      const fresh = incoming.filter((x) => !seen[x[key]])
      return existing.concat(fresh)
    },

    /**
     * 把「本地已点过已读」写回原始行。
     * buildAll 每次都从 _msgs / _notices 重建列表，不写回的话下一屏续取会把刚点的已读冲回未读。
     * @param ids 站内信 rawId 数组；传 null = 全部（用于「全部标为已读」）
     */
    markLocalRead(ids) {
      const all = ids === null
      const set = {}
      if (!all) (ids || []).forEach((r) => { set[r] = 1 })

      this._msgs.forEach((m) => { if (all || set[m.rawId]) m.unread = false })
      this._notices.forEach((n) => { if (all || (n.msgId && set[n.msgId])) n.unread = false })
    },

    mapMsgs(items) {
      return ((items || []).map((it) => {
        const meta = TYPE_META[it.type] || TYPE_META[1]
        const ts = A.toLocal(it.createdTime) ? A.toLocal(it.createdTime).getTime() : 0
        return {
          id: 'm' + it.id,
          rawId: it.id,
          kind: 'msg',
          cat: meta.cat,
          ic: meta.ic,
          bg: meta.bg,
          color: meta.color,
          unread: it.isRead === false,
          title: it.title || '通知',
          desc: it.content || '',
          full: it.content || '',
          nodes: '',
          time: timeText(it.createdTime),
          sort: ts,
          day: dayText(ts),
          pin: 0,
          // 公告扇出来的复本，合并时按这个号找到本体
          noticeId: it.relatedType === RELATED_NOTICE ? Number(it.relatedId || 0) : 0,
          src: it.sourceText || '系统自动',
          relatedType: it.relatedType || 0,
          relatedId: it.relatedId || 0,
          type: it.type || 0
        }
      }))
    },

    mapNotices(items) {
      return ((items || []).map((it) => {
        const body = stripHtml(it.content || it.summary || '')
        const ts = A.toLocal(it.publishTime || it.createdTime) ? A.toLocal(it.publishTime || it.createdTime).getTime() : 0
        return {
          id: 'n' + it.id,
          rawId: it.id,
          kind: 'notice',
          cat: 'sys',
          ic: NOTICE_META.ic,
          bg: NOTICE_META.bg,
          color: NOTICE_META.color,
          // 未读由扇出的那一条站内信承载（合并时在 buildAll 里回填）
          unread: false,
          msgId: 0,
          // 置顶不再拼进标题：标题里那三个字会被时间重排冲掉后变成「有字没置顶」的假象
          title: it.title || '公告',
          desc: it.summary ? stripHtml(it.summary) : body,
          full: body,
          nodes: toRichText(it.content || ''),
          time: timeText(it.publishTime || it.createdTime),
          sort: ts,
          day: dayText(ts),
          pin: it.isTop ? 1 : 0,
          relatedType: 0,
          relatedId: 0,
          type: 7,
          src: noticeSrc(it),
          publisher: it.publisherName || ''
        }
      }))
    },

    /**
     * 两端合成一条流。
     * 一条公告在库里是 MSG_NOTICE 1 行 + 每个收件人 1 行 MSG_MESSAGE（这是扇出设计，
     * 不是故障），所以按 relatedType=5 + relatedId 并成一行：展示用公告本体，
     * 未读与「标为已读」用站内信那一行。
     */
    buildAll() {
      const byId = {}
      this._notices.forEach((n) => { byId[n.rawId] = n })

      const msgs = []
      this._msgs.forEach((m) => {
        const host = m.noticeId ? byId[m.noticeId] : null
        if (host) {
          host.msgId = m.rawId
          host.unread = m.unread
          if (!host.sort) host.sort = m.sort
          return
        }
        msgs.push(m)
      })

      // 置顶压过时间：后端 ORDER BY IsTop DESC, PublishTime DESC 给的顺序
      // 不能在这里被一次纯时间排序抹掉
      const all = msgs.concat(this._notices).sort((a, b) => (b.pin - a.pin) || (b.sort - a.sort))

      let prev = ''
      all.forEach((x, i) => {
        const g = x.pin ? '置顶' : x.day
        x.grp = g
        x.grpFirst = g !== prev
        prev = g
        x.tilt = i % 2 ? 'tilt-r' : 'tilt-l'
      })
      return all
    },

    /** 分组线要在「看得见的这一条流」上重算：筛选后首条未必是原流里的组首 */
    markGroups(list) {
      let prev = ''
      list.forEach((x) => {
        const g = x.grp
        x.grpFirst = g !== prev
        prev = g
      })
      return list
    },

    refreshUnread() {
      return message.unreadCount()
        .then((cnt) => {
          this.setData({ unread: Number(cnt) || 0 })
          // 同步 tabBar 通知角标（真实未读数）
          const tb = this.getTabBar && this.getTabBar()
          if (tb && tb.setBadge) tb.setBadge(badge.SLOT.NOTICE, Number(cnt) || 0)
          badge.set(badge.SLOT.NOTICE, Number(cnt) || 0)   // 同步全局共享态（角标常驻）
        }).catch(() => {})
    },

    /** 按分类过滤并重算胶囊计数 */
    applyCat(i, source) {
      const all = source || this.data.all
      const k = (CATS[i] || CATS[0]).k
      let list = all
      if (k === 'unread') list = all.filter((x) => x.unread)
      else if (k !== 'all') list = all.filter((x) => x.cat === k)
      list = this.markGroups(list.slice())

      const cnt = (kk) => {
        if (kk === 'all') return all.length
        if (kk === 'unread') return all.filter((x) => x.unread).length
        return all.filter((x) => x.cat === kk).length
      }
      // 「未读」页签只挂红点：页头那句「N 条未读」已经把数字说过一遍了
      const cats = CATS.map((c) => {
        const n = cnt(c.k)
        if (c.k === 'unread') return { k: c.k, label: c.name, count: n }
        return { k: c.k, label: c.name + ' ' + n, count: 0 }
      })
      this.setData({ list, cats, catIndex: i })
    },

    switchCat(e) {
      const i = Number(e.currentTarget.dataset.i)
      if (i === this.data.catIndex) return
      haptic.light()
      this.applyCat(i)
      // 换一类＝换一份列表，新列表可能短得多，停在原来的位置会是一片空白。
      // 顺手把返回顶部按钮收起来，回顶后它本来也不该在。
      this.setData({ showTop: false })
      wx.pageScrollTo({ scrollTop: 0, duration: 0, fail: () => {} })
    },

    /* ---------- 打开一条 ---------- */
    openOne(e) {
      const id = e.currentTarget.dataset.id
      const item = this.data.all.filter((x) => x.id === id)[0]
      if (!item) return

      // 整理模式下点击 = 勾选，不跳转
      if (this.data.tidy) {
        this.togglePick(id)
        return
      }

      // 公告本体的已读状态挂在扇出的站内信上
      const mid = item.kind === 'msg' ? item.rawId : item.msgId
      if (item.unread && mid) {
        message.read(mid).catch(() => {})
        this.markLocalRead([mid])
        const all = this.buildAll()
        this.setData({ all })
        this.syncBadge(this.data.unread - 1)
        this.applyCat(this.data.catIndex, all)
      }

      // 公告与长消息：弹纸卡看全文
      if (item.kind === 'notice' || (item.full && item.full.length > 40)) {
        haptic.light()
        clearTimeout(this._popCloseTimer)
        this.setData({ pop: item, popOpen: true })
        return
      }
      haptic.light()
      this.jump(item)
    },

    /** 消息直达相关页面 */
    jump(item) {
      if (!item) return
      const rt = Number(item.relatedType)
      const rid = item.relatedId
      if (item.type === 6) {
        wx.navigateTo({ url: '/pages/leave-list/leave-list' })
        return
      }
      const isParent = (getRole() || 'student') === 'parent'
      const activeChildId = isParent ? getActiveChildId() : 0
      const childQs = activeChildId ? ('&studentId=' + activeChildId) : ''
      if (rt === 2 && rid) {
        wx.navigateTo({ url: '/pages/hw-detail/hw-detail?id=' + rid + childQs })
        return
      }
      if (rt === 1 && rid) {
        wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + rid + childQs })
        return
      }
      if (item.kind === 'notice') return
      wx.showToast({ title: '这条没有可跳转的详情', icon: 'none' })
    },

    closePop() {
      haptic.light()
      this.setData({ popOpen: false })
      clearTimeout(this._popCloseTimer)
      this._popCloseTimer = setTimeout(() => this.setData({ pop: null }), 220)
    },

    noop() {},

    popJump() {
      const p = this.data.pop
      this.setData({ popOpen: false })
      clearTimeout(this._popCloseTimer)
      this._popCloseTimer = setTimeout(() => this.setData({ pop: null }), 220)
      if (p) this.jump(p)
    },

    /* ---------- 整理模式 ---------- */
    onEdit() {
      haptic.light()
      const tidy = !this.data.tidy
      this.setData({ tidy, picked: {}, pickedCount: 0 })
      if (tidy) wx.showToast({ title: '点条目勾选，再批量标为已读', icon: 'none' })
    },

    togglePick(id) {
      haptic.light()
      const picked = Object.assign({}, this.data.picked)
      if (picked[id]) delete picked[id]
      else picked[id] = 1
      this.setData({ picked, pickedCount: Object.keys(picked).length })
    },

    pickAll() {
      const picked = {}
      this.data.list.forEach((x) => { if (x.unread) picked[x.id] = 1 })
      this.setData({ picked, pickedCount: Object.keys(picked).length })
      if (!Object.keys(picked).length) wx.showToast({ title: '当前分类没有未读', icon: 'none' })
    },

    async readPicked() {
      if (this._marking) return
      const ids = Object.keys(this.data.picked)
      if (!ids.length) {
        wx.showToast({ title: '先选几条', icon: 'none' })
        return
      }
      // 公告行的 msgId 就是它那条站内信，勾公告也能标已读（原先只认 kind==='msg'）
      const targets = this.data.all.filter((x) => this.data.picked[x.id] && x.unread && (x.kind === 'msg' ? x.rawId : x.msgId))
      if (!targets.length) {
        this.setData({ tidy: false, picked: {}, pickedCount: 0 })
        wx.showToast({ title: '这些已经是已读', icon: 'none' })
        return
      }
      this._marking = true
      try {
        const okIds = []
        let cursor = 0
        const workers = Array.from({ length: Math.min(4, targets.length) }, async () => {
          while (cursor < targets.length) {
            const t = targets[cursor++]
            const mid = t.kind === 'msg' ? t.rawId : t.msgId
            await message.read(mid).then(() => okIds.push(mid)).catch(() => null)
          }
        })
        await Promise.all(workers)
        if (!this._alive) return
        if (!okIds.length) {
          wx.showToast({ title: '标记失败，请检查网络后重试', icon: 'none' })
          return
        }
        this.markLocalRead(okIds)
        const all = this.buildAll()
        this.setData({ all, tidy: false, picked: {}, pickedCount: 0 })
        this.applyCat(this.data.catIndex, all)
        this.refreshUnread()
        haptic.medium()
        const failCnt = targets.length - okIds.length
        wx.showToast({
          title: failCnt ? '已标记 ' + okIds.length + ' 条（' + failCnt + ' 条失败）' : '已标记 ' + okIds.length + ' 条',
          icon: 'none'
        })
      } catch (e) {
        if (this._alive) wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' })
      } finally {
        this._marking = false
      }
    },

    cancelTidy() {
      this.setData({ tidy: false, picked: {}, pickedCount: 0 })
    },

    markAll() {
      // 按钮常驻后，无未读时也不该弹确认框、更不该发请求
      if (!this.data.unread || this._marking) return
      wx.showModal({
        title: '全部标为已读',
        content: '所有消息都会变成已读，公告不受影响',
        confirmText: '确定',
        success: (r) => {
          if (!r.confirm || this._marking) return
          this._marking = true
          message.readAll().then(() => {
            if (!this._alive) return
            this.markLocalRead(null)
            const all = this.buildAll()
            this.setData({ all })
            this.syncBadge(0)
            this.applyCat(this.data.catIndex, all)
            haptic.medium()
            wx.showToast({ title: '已全部标为已读', icon: 'none' })
          }).catch((e) => {
            if (this._alive) wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' })
          }).finally(() => {
            this._marking = false
          })
        }
      })
    }
  }
})
