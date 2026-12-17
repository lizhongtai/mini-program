const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const badge = require('../../utils/badge')
const aiIntent = require('../../utils/ai-intent')
const A = require('../../utils/adapter')
const { homework, dashboard, parent } = require('../../utils/api')
const { getRole, getActiveChildId, setActiveChildId } = require('../../utils/role')

/**
 * 作业本 —— 老师看布置出去的（/api/homeworks），学生/家长看自己的（/api/homeworks/todo）。
 * 版式：按截止日分层的便签墙，每张便签中部一条虚线 + 左右半圆缺口（票根），
 * 下半张只放截止与动作。红色纸面只给「今天到期且还有事要做」的那一张。
 * 待批数 = submittedCount − reviewedCount（reviewedCount 由列表接口返回）。
 */

/** 老师视角的服务端状态筛选（-1 = 全部） */
const STATUS_TABS = [
  { v: -1, t: '全部' },
  { v: 1, t: '进行中' },
  { v: 2, t: '已结束' }
]

/** 学生视角的本地状态筛选（myStatus 枚举） */
const MY_STATUS_TABS = [
  { v: -1, t: '全部' },
  { v: 1, t: '待完成' },
  { v: 2, t: '已提交' },
  { v: 3, t: '已批改' }
]

const DAY = 86400000
const pad2 = (n) => (n < 10 ? '0' : '') + n
const md = (d) => pad2(d.getMonth() + 1) + '/' + pad2(d.getDate())
const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const timeOf = (v) => {
  const d = A.toLocal(v)
  return d ? d.getTime() : 0
}

/** 票根下半张的截止：今天/明天说人话，其余回到 11-04 20:00 */
function whenText(iso) {
  const d = A.toLocal(iso)
  if (!d) return '未设截止'
  const diff = Math.round((sod(d) - sod(new Date())) / DAY)
  const hm = A.hhmm(iso)
  if (diff === 0) return '今天 ' + hm
  if (diff === 1) return '明天 ' + hm
  if (diff === -1) return '昨天 ' + hm
  return A.mdhm(iso)
}

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  data: {
    topPad: 100,
    veilH: 100,
    bottomPad: 80,
    role: 'student',
    headStat: '作业本',
    mainEm: '慢慢来',
    sub: '',
    hint: '',
    sections: [],
    archived: [],
    archivedOpen: false,
    archivedPreview: '',
    loading: true,
    loadError: '',
    // 筛选
    filterOn: false,
    statusTabs: STATUS_TABS,
    myStatusTabs: MY_STATUS_TABS,
    statusFilter: -1,
    children: [],
    childId: 0,
    courseFilter: 0,
    courseFilterOptions: [],
    filtered: false
  },

  observers: {
    filterOn(v) {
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
      this.setData({ topPad: m.topPad, veilH: m.topPad, bottomPad: m.bottomPad, role: getRole() || 'student' })
    },

    onTabUnload() {
      this._alive = false
    },

    onTabShow() {
      sk.syncTab(this, 2)
      badge.apply(this)   // 角标常驻：从全局共享态回填本页 tab-bar 实例
      const curRole = getRole()
      if (curRole && curRole !== this.data.role) {
        this.setData({
          role: curRole,
          statusFilter: -1,
          courseFilter: 0,
          courseFilterOptions: [],
          children: [],
          childId: 0
        })
      } else if (curRole === 'parent') {
        const activeId = getActiveChildId()
        if (activeId && activeId !== this.data.childId) {
          this.setData({ childId: activeId })
        }
      }
      // 上一次的点亮不带到这一次：切回来还亮着，用户只会以为那是「紧急」标记
      this._aiKey = ''
      aiIntent.greet('/pages/homework/homework', (it) => this.markAiTarget(it))
      this.loadData()
    },

    /**
     * 记下 AI 卡片指的是哪一份作业，稍后在列表里点亮它。
     * 先认 id（后端解析器查出来的那条），没有 id 才退回标题 —— 标题匹配可能命中多条，
     * 那种情况一律点亮，不做「猜第一条」。
     */
    markAiTarget(intent) {
      const ids = intent.ids || {}
      if (ids.homework) {
        this._aiKey = { id: String(ids.homework) }
        return
      }
      const p = intent.params || {}
      const title = String(p.homework || p.title || '').trim()
      if (title) this._aiKey = { title }
    },

    aiHit(it) {
      const key = this._aiKey
      if (!key) return false
      if (key.id) return String(it.id) === key.id
      const t = String(it.title || '')
      return !!key.title && !!t && t.indexOf(key.title) >= 0
    },

    onTabPullDownRefresh() {
      this.loadData().finally(() => wx.stopPullDownRefresh())
    },

    /** 一张票根便签 */
    buildTicket(it, role, opts) {
      const isTeacher = role === 'teacher'
      const o = opts || {}
      const total = it.studentCount || 0
      const done = Math.min(total, it.submittedCount || 0)
      // 旧后端没有 reviewedCount 时不能把「已交」当成「待批」，宁可少显示一个数字
      const pendingKnown = typeof it.reviewedCount === 'number'
      const pending = pendingKnown ? Math.max(0, done - it.reviewedCount) : 0
      const missing = Math.max(0, total - done)
      const my = it.myStatus || 1
      const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0
      const urgent = !!o.urgent
      const wide = !!o.wide

      let meta
      let flag = ''
      let stamp = ''
      let actText = '查看'
      let actGo = false
      let actWait = false
      let actRemind = false

      if (isTeacher) {
        if (!total) {
          meta = '还没发给学生'
        } else {
          meta = total + ' 人 · 已交 ' + done + '/' + total
          if (pending > 0) meta += ' · ' + pending + ' 份待批'
          else if (missing > 0) meta += ' · 还差 ' + missing + ' 人'
          else meta += ' · 已交齐'
        }

        if (total && pendingKnown && pending === 0 && done === total) stamp = '已批完'
        if (urgent) flag = pending > 0 ? '先批这张' : (missing > 0 ? '先催一催' : '')

        if (!total) {
          actText = '查看'
        } else if (pending > 0) {
          actText = wide ? '去批改 ' + pending + ' 份' : '批改 ' + pending
          actGo = true
        } else if (!pendingKnown && done > 0) {
          actText = '去批改'
          actGo = true
        } else if (missing > 0) {
          actText = '催 ' + missing + ' 人'
          actRemind = true
        } else {
          actText = '查看'
        }
      } else {
        meta = my === 1 ? '还没交 · 点开写一写' : '已提交 · 等老师批改'
        if (urgent && my === 1) flag = '今天要交'
        if (my === 1) {
          actText = '去完成'
          actGo = true
        } else {
          actText = '等批改'
          actWait = true
        }
      }

      const dots = []
      let bar = false
      if (isTeacher && total > 0) {
        if (total <= 8) {
          for (let i = 0; i < total; i++) dots.push({ i, on: i < done })
        } else {
          bar = true
        }
      }

      let cls = 'k-card'
      if (wide) cls += ' wide'
      if (urgent) cls += ' urgent'
      if (o.tilt) cls += ' tilt'
      if (isTeacher && total > 0 && pendingKnown && pending === 0 && done === total) cls += ' done'
      if (o.ai) cls += ' on-ai'

      const when = whenText(it.deadline)
      return {
        id: 'r' + it.id,
        kind: 'ticket',
        cls,
        tag: it.courseName || '作业',
        title: it.title || '作业',
        meta,
        flag,
        stamp,
        dots,
        bar,
        barW: pct,
        frac: done + ' / ' + total,
        when,
        hwTitle: it.title || '作业',
        hwWhen: when,
        missing,
        showLabel: wide,
        actText,
        actGo,
        actWait,
        actRemind
      }
    },

    /** 按截止日分层：已过期 / 今天 / 明天 / 本周 / 之后 / 没设截止，已结束的进档案条 */
    groupItems(items, role) {
      const isTeacher = role === 'teacher'
      const now = new Date()
      const today0 = sod(now)
      const isoDay = ((now.getDay() + 6) % 7) + 1
      const weekEnd = new Date(today0.getTime() + (7 - isoDay) * DAY + DAY - 1)
      const buckets = { overdue: [], today: [], tomorrow: [], week: [], later: [], none: [] }
      const archivedRaw = []

      items.forEach((it) => {
        const total = it.studentCount || 0
        const done = Math.min(total, it.submittedCount || 0)
        const pendingKnown = typeof it.reviewedCount === 'number'
        const pending = pendingKnown ? Math.max(0, done - it.reviewedCount) : 0
        const allReviewed = isTeacher && total > 0 && pendingKnown && pending === 0 && done === total
        const closed = isTeacher ? (it.status === 2 || allReviewed) : (it.myStatus || 1) === 3
        if (closed) {
          archivedRaw.push(it)
          return
        }
        const d = A.toLocal(it.deadline)
        if (!d) {
          buckets.none.push(it)
          return
        }
        if (d.getTime() < now.getTime()) {
          buckets.overdue.push(it)
          return
        }
        const diff = Math.round((sod(d) - today0) / DAY)
        if (diff === 0) buckets.today.push(it)
        else if (diff === 1) buckets.tomorrow.push(it)
        else if (d.getTime() <= weekEnd.getTime()) buckets.week.push(it)
        else buckets.later.push(it)
      })

      const byDeadline = (a, b) => timeOf(a.deadline) - timeOf(b.deadline)
      const byCreated = (a, b) => timeOf(b.createdTime) - timeOf(a.createdTime)
      buckets.overdue.sort(byDeadline)
      buckets.today.sort(byDeadline)
      buckets.tomorrow.sort(byDeadline)
      buckets.week.sort(byDeadline)
      buckets.later.sort(byDeadline)
      buckets.none.sort(byCreated)

      archivedRaw.sort((a, b) => {
        const da = timeOf(a.deadline)
        const db = timeOf(b.deadline)
        if (da !== db) return db - da
        return timeOf(b.createdTime) - timeOf(a.createdTime)
      })

      const sections = []
      const push = (key, label, date, list, countText, isToday) => {
        if (!list.length) return
        const tickets = list.map((it, i) => this.buildTicket(it, role, {
          ai: this.aiHit(it),
          tilt: i % 2 === 1
        }))
        let head = null
        if (isToday) {
          const first = list[0]
          const total = first.studentCount || 0
          const done = Math.min(total, first.submittedCount || 0)
          const pendingKnown = typeof first.reviewedCount === 'number'
          const pending = pendingKnown ? Math.max(0, done - first.reviewedCount) : 0
          const missing = Math.max(0, total - done)
          const urgent = isTeacher
            ? (pendingKnown ? pending > 0 : done > 0) || missing > 0
            : (first.myStatus || 1) === 1
          head = this.buildTicket(first, role, { ai: this.aiHit(first), wide: true, urgent })
          tickets.shift()
        }
        const left = []
        const right = []
        tickets.forEach((t, i) => (i % 2 === 0 ? left : right).push(t))
        sections.push({ key, label, date, countText, today: isToday, plain: false, head, left, right })
      }

      const todayMD = md(today0)
      push('overdue', '已过期', '', buckets.overdue, buckets.overdue.length + ' 份欠着', false)
      push('today', '今天', todayMD, buckets.today, buckets.today.length + ' 份到期', true)
      push('tomorrow', '明天', md(new Date(today0.getTime() + DAY)), buckets.tomorrow, buckets.tomorrow.length + ' 份', false)
      if (buckets.week.length) {
        const range = md(A.toLocal(buckets.week[0].deadline)) + '–' + md(new Date(weekEnd.getTime()))
        push('week', '本周', range, buckets.week, buckets.week.length + ' 份', false)
      }
      push('later', '之后', '', buckets.later, buckets.later.length + ' 份', false)
      push('none', '没设截止', '', buckets.none, buckets.none.length + ' 份', false)

      const archived = archivedRaw.map((it) => {
        const total = it.studentCount || 0
        const done = Math.min(total, it.submittedCount || 0)
        const pendingKnown = typeof it.reviewedCount === 'number'
        const pending = pendingKnown ? Math.max(0, done - it.reviewedCount) : 0
        const allReviewed = isTeacher && total > 0 && pendingKnown && pending === 0 && done === total
        const d = A.toLocal(it.deadline)
        const c = A.toLocal(it.createdTime)
        return {
          id: 'r' + it.id,
          course: it.courseName || '作业',
          label: allReviewed ? '已批完' : (isTeacher ? '已归档' : '已批改'),
          date: d ? md(d) : (c ? md(c) : ''),
          title: it.title || '作业',
          frac: isTeacher && total ? done + '/' + total : '',
          stamp: allReviewed ? '已批完' : (isTeacher ? '已结束' : '已批改'),
          ai: this.aiHit(it)
        }
      })

      return { sections, archived, buckets }
    },

    async loadData() {
      const reqId = ++this._reqId
      const role = this.data.role
      const isTeacher = role === 'teacher'
      this.setData({ loading: true, loadError: '' })
      try {
        const query = { page: 1, pageSize: 100 }
        let curChildId = this.data.childId || 0
        if (isTeacher) {
          // 老师端「已批完」在后端 status 仍可能为 1，统一拉取后按前端口径区分「进行中 / 已结束」
          if (this.data.courseFilter) query.courseId = this.data.courseFilter
        } else if (role === 'parent') {
          const rawKids = await parent.children().catch(() => null)
          if (!this._alive || reqId !== this._reqId) return
          let kids = this.data.children || []
          if (rawKids !== null) {
            const arr = Array.isArray(rawKids) ? rawKids : ((rawKids && rawKids.items) || [])
            kids = arr.map((k) => ({ id: k.studentId, name: k.realName || '孩子' })).filter((k) => k.id)
          }
          if (kids.length) {
            const preferId = curChildId || getActiveChildId()
            curChildId = preferId && kids.some((k) => Number(k.id) === Number(preferId)) ? Number(preferId) : kids[0].id
            setActiveChildId(curChildId)
            this.setData({ children: kids, childId: curChildId })
          } else {
            curChildId = 0
            this.setData({ children: [], childId: 0 })
          }
          if (curChildId) query.studentId = curChildId
        }
        const r = isTeacher ? await homework.list(query) : await homework.todo(query)
        if (!this._alive || reqId !== this._reqId) return
        // 全量（本地过滤前）—— 作业角标必须基于它：角标是「全局待办」，
        // 若用过滤后的 items 算，切到「已批改」tab 时就会被算成 0 而消失。
        const allItems = (r && r.items) || []
        let items = allItems

        // 统一状态筛选：老师端「已批完」与后端 status===2 同属「已结束」
        if (isTeacher && this.data.statusFilter >= 0) {
          const isEndedItem = (it) => {
            const total = it.studentCount || 0
            const done = Math.min(total, it.submittedCount || 0)
            const pendingKnown = typeof it.reviewedCount === 'number'
            const pending = pendingKnown ? Math.max(0, done - it.reviewedCount) : 0
            const allReviewed = total > 0 && pendingKnown && pending === 0 && done === total
            return it.status === 2 || allReviewed
          }
          if (this.data.statusFilter === 1) items = items.filter((it) => !isEndedItem(it))
          else if (this.data.statusFilter === 2) items = items.filter((it) => isEndedItem(it))
        } else if (!isTeacher && this.data.statusFilter >= 0) {
          items = items.filter((it) => (it.myStatus || 1) === this.data.statusFilter)
        }

        const grouped = this.groupItems(items, role)
        const sections = grouped.sections
        const archived = grouped.archived
        const todayDue = grouped.buckets.today.length
        const overdueCount = grouped.buckets.overdue.length

        // 今日待批 / 全部待批 / 未交，用来写抬头那句「今天怎么办」
        let todayPending = 0
        let totalPending = 0
        let unknownSubmitted = 0
        let todoCount = 0
        const openLists = [grouped.buckets.overdue, grouped.buckets.today, grouped.buckets.tomorrow, grouped.buckets.week, grouped.buckets.later, grouped.buckets.none]
        openLists.forEach((list, li) => {
          list.forEach((it) => {
            const total = it.studentCount || 0
            const done = Math.min(total, it.submittedCount || 0)
            const pendingKnown = typeof it.reviewedCount === 'number'
            const pending = pendingKnown ? Math.max(0, done - it.reviewedCount) : 0
            if (isTeacher) {
              totalPending += pending
              if (!pendingKnown) unknownSubmitted += done
              if (li === 1) todayPending += pending
            } else if ((it.myStatus || 1) === 1) {
              todoCount++
            }
          })
        })

        // 空着的时候把「贴新便签」塞进最后一层的短列（没有分层就单独起一块）
        if (isTeacher && items.length) {
          const addCard = {
            id: 'add',
            kind: 'add',
            noteTitle: '贴一张新便签',
            noteSub: '从课程里挑一份，30 秒写完。',
            noteBtn: '＋ 布置新作业'
          }
          if (sections.length) {
            const last = sections[sections.length - 1]
            if (last.left.length <= last.right.length) last.left.push(addCard)
            else last.right.push(addCard)
          } else {
            sections.push({ key: 'add', label: '', date: '', countText: '', today: false, plain: true, head: null, left: [addCard], right: [] })
          }
        }

        // 课程筛选选项：仅在未按课程筛选（或尚无选项）时收集，避免选完某门课后其余课程选项消失
        let nextCourseOpts = this.data.courseFilterOptions
        if (!this.data.courseFilter || !nextCourseOpts.length) {
          const seen = {}
          const cOpts = []
          allItems.forEach((it) => {
            if (it.courseId && !seen[it.courseId]) {
              seen[it.courseId] = 1
              cOpts.push({ id: it.courseId, name: it.courseName || '课程' })
            }
          })
          nextCourseOpts = cOpts
        }

        const todayPart = todayDue ? '今天 ' + todayDue + ' 份到期' : '今天没有到期'
        let mainEm = '慢慢来'
        let sub = todayPart + ' · ' + (isTeacher ? '提交都批完了' : '作业都交齐了')
        if (isTeacher) {
          const pendingPart = totalPending
            ? totalPending + ' 份提交还没批'
            : (unknownSubmitted ? unknownSubmitted + ' 份已交' : '提交都批完了')
          sub = todayPart + ' · ' + pendingPart
          if (todayPending > 0) mainEm = '先批今天这张'
          else if (overdueCount > 0) mainEm = '先把欠的补上'
          else if (totalPending > 0 || unknownSubmitted > 0) mainEm = '慢慢批'
          else mainEm = '都清静了'
        } else {
          sub = todayPart + ' · ' + (todoCount ? todoCount + ' 份待完成' : '作业都交齐了')
          if (todayDue > 0) mainEm = '今天就交'
          else if (overdueCount > 0) mainEm = '先把欠的补上'
          else mainEm = '别拖欠'
        }

        this.setData({
          headStat: '作业本 · ' + (new Date().getMonth() + 1) + ' 月',
          mainEm,
          sub,
          hint: isTeacher ? '批改结果 学生端、家长端同步可见' : '交上来的作业，老师批完会在这里回你',
          sections,
          archived,
          archivedPreview: archived.slice(0, 2).map((x) => x.title).join(' · '),
          archivedOpen: (isTeacher && this.data.statusFilter === 2) || (!isTeacher && this.data.statusFilter === 3),
          courseFilterOptions: nextCourseOpts,
          filtered: this.data.statusFilter >= 0 || !!this.data.courseFilter,
          loading: false
        })

        // 先立即落列表与兜底角标，教师看板待批数异步静默校准，不阻塞首屏渲染
        const tb = this.getTabBar && this.getTabBar()
        const hwN = isTeacher
          ? totalPending
          : allItems.filter((it) => (it.myStatus || 1) === 1).length
        if (tb && tb.setBadge) tb.setBadge(badge.SLOT.HOMEWORK, hwN)
        badge.set(badge.SLOT.HOMEWORK, hwN)
        if (isTeacher) {
          dashboard.teacher().then((d) => {
            if (!this._alive || reqId !== this._reqId) return
            if (d && d.pendingHomeworkCount != null) {
              const realN = Number(d.pendingHomeworkCount) || 0
              const curTb = this.getTabBar && this.getTabBar()
              if (curTb && curTb.setBadge) curTb.setBadge(badge.SLOT.HOMEWORK, realN)
              badge.set(badge.SLOT.HOMEWORK, realN)
            }
          }).catch(() => {})
        }
      } catch (e) {
        if (!this._alive || reqId !== this._reqId) return
        this.setData({
          loading: false,
          loadError: (e && e.message) || '作业加载失败',
          sections: [],
          archived: []
        })
      }
    },

    /* ---------- 筛选 ---------- */
    toggleArchived() {
      haptic.light()
      this.setData({ archivedOpen: !this.data.archivedOpen })
    },

    openFilter() {
      haptic.light()
      this.setData({ filterOn: true })
    },

    closeFilter() {
      haptic.light()
      this.setData({ filterOn: false })
    },

    noop() {},

    setStatus(e) {
      const v = Number(e.currentTarget.dataset.v)
      if (v === this.data.statusFilter) return
      haptic.light()
      const nextPatch = { statusFilter: v }
      if (v === 2) nextPatch.archivedOpen = true
      this.setData(nextPatch, () => this.loadData())
    },

    setCourse(e) {
      const v = Number(e.currentTarget.dataset.v) || 0
      if (v === this.data.courseFilter) return
      haptic.light()
      this.setData({ courseFilter: v }, () => this.loadData())
    },

    resetFilter() {
      haptic.light()
      this.setData({ statusFilter: -1, courseFilter: 0 }, () => this.loadData())
    },

    addHomework() {
      haptic.light()
      wx.navigateTo({ url: '/pages/hw-publish/hw-publish' })
    },

    pickChild(e) {
      const cid = Number((e.currentTarget.dataset || {}).id || 0)
      if (!cid || cid === this.data.childId) return
      haptic.light()
      setActiveChildId(cid)
      this.setData({ childId: cid })
      this.loadData()
    },

    openCard(e) {
      const id = String((e.currentTarget.dataset || {}).id || '').replace(/^r/, '')
      if (!id || id === 'add') return
      haptic.light()
      const extra = this.data.role === 'parent' && this.data.childId ? '&studentId=' + this.data.childId : ''
      wx.navigateTo({ url: '/pages/hw-detail/hw-detail?id=' + id + extra })
    },

    /** 没有催交接口：把提醒文案放进剪贴板，老师自己发到群里 */
    remind(e) {
      haptic.medium()
      const ds = e.currentTarget.dataset || {}
      const title = ds.title || '作业'
      const when = ds.when || ''
      const missing = Number(ds.missing) || 0
      const text = when && when !== '未设截止'
        ? '【作业提醒】《' + title + '》将于 ' + when + ' 截止，还有 ' + missing + ' 位同学未提交，请尽快完成。'
        : '【作业提醒】《' + title + '》还有 ' + missing + ' 位同学未提交，请尽快完成。'
      wx.setClipboardData({
        data: text,
        success() {
          wx.showToast({ title: '提醒文案已复制', icon: 'none' })
        }
      })
    }
  }
})
