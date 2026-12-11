const sk = require('../../utils/sk')
const badge = require('../../utils/badge')
const aiIntent = require('../../utils/ai-intent')
const theme = require('../../utils/theme')
const A = require('../../utils/adapter')
const { student, schedule, attendance, auth, parent, confirmApi, dashboard, notice, study, message } = require('../../utils/api')
const { getRole } = require('../../utils/role')

/**
 * 我的 —— 一页四件事：本周打成什么样（打卡带）/ 教得怎么样（主指标）/
 *            现在要做（带状态的清单）/ 我的学员（一整排左右滑的拍立得）。
 *   老师  打卡带=本周课次状态；主指标=全体出勤率；清单=审批·反馈·公告·提醒
 *   家长  打卡带=孩子的课；主指标=剩余课时；清单=请假·确认单·资料
 *   学生  打卡带=我的课；主指标=出勤率；清单=请假·资料
 * 深浅档不在弹层里，直接摊在页面下方（外观三档），退出登录独立成卡。
 * 每个数字都来自接口已返回的字段，接口没给的元素不渲染。
 */

const WALL_PALETTE = [
  ['var(--sk-green-face)', 'var(--sk-green-text)'],
  ['var(--sk-blue-face)', 'var(--sk-blue-text)'],
  ['var(--sk-red-face)', 'var(--sk-red-text)'],
  ['var(--sk-yellow-face)', 'var(--sk-yellow-text)']
]

/** 少于这个课时就提醒「催课时」——与家长续费的真实节奏对齐 */
const LOW_HOURS = 3
/** 附属角标（反馈/公告/订阅）多久回源一次：onShow 每次全刷太贵 */
const AUX_TTL = 60000
const DAY = ['日', '一', '二', '三', '四', '五', '六']

const ALL_DUTIES = [
  { id: 'd1', ic: '✓', bg: 'var(--sk-red-face)', t: '请假审批', st: '', chip: 'n', act: 'leave', roles: ['teacher'] },
  { id: 'd2', ic: '✎', img: 'pen', bg: 'var(--sk-warm-4)', t: '课后反馈', st: '', chip: 'n', act: 'feedback', roles: ['teacher'] },
  { id: 'd3', ic: '告', bg: 'var(--sk-green-face)', t: '广播通知', st: '', chip: 'n', act: 'announce', roles: ['teacher'] },
  { id: 'd6', ic: '✎', img: 'pen', bg: 'var(--sk-red-face)', t: '请假申请', st: '提前说一声', chip: 'n', act: 'leaveApply', roles: ['student', 'parent'] },
  { id: 'd5', ic: '签', bg: 'var(--sk-yellow-face)', t: '确认单', st: '', chip: 'n', act: 'confirm', roles: ['parent'] },
  { id: 'd4', ic: '铃', bg: 'var(--sk-blue-face)', t: '订阅通知', st: '消息提醒开关', chip: 'n', act: 'profile', roles: ['teacher', 'student', 'parent'] }
]

function dutiesFor(role) {
  return ALL_DUTIES.filter((d) => !d.roles || d.roles.indexOf(role) >= 0)
}

function userInfo() {
  try {
    return wx.getStorageSync('user_info') || {}
  } catch (e) {
    return {}
  }
}

/**
 * 打卡带：把日历接口的每一天压成一颗状态格。
 * 4 已取消不算课；全周没课 = off；未来有课 = todo；上完 = done；上完一部分 = has。
 * @param {Date} monday 本周一
 * @param {Object} dayMap iso(日期) → ScheduleListDto[]
 */
function weekBand(monday, dayMap) {
  const todayK = A.iso(new Date())
  const cells = []
  const courseSet = {}
  let total = 0
  let doneN = 0
  let openN = 0
  const doneIds = []
  for (let i = 0; i < 7; i++) {
    const day = A.addDays(monday, i)
    const k = A.iso(day)
    const list = (dayMap[k] || []).filter((x) => x && x.status !== 4)
    const finished = list.filter((x) => x.status === 3)
    const open = list.filter((x) => x.status === 1 || x.status === 2)
    total += list.length
    doneN += finished.length
    openN += open.length
    finished.forEach((x) => { if (x.id != null) doneIds.push(x.id) })
    list.forEach((x) => { if (x.courseName) courseSet[x.courseName] = 1 })
    // 只按真实状态定色：全上完=done、全没上=todo、混着=has。
    // 不按「日期在今天就后」强行染成待上——那样会出现「小结说已上 4 节、
    // 带子上只亮 1 格」的自相矛盾（后端提前考勤就会撞上）。
    let s = 'off'
    if (list.length) {
      if (finished.length === list.length) s = 'done'
      else if (open.length === list.length) s = 'todo'
      else s = 'has'
    }
    if (k === todayK) s += ' now'
    cells.push({ k, d: day.getDate(), w: DAY[day.getDay()], n: list.length, s })
  }
  return { cells, total, doneN, openN, courses: Object.keys(courseSet).length, doneIds }
}

/** 等待时长说人话：两天内报小时，往上按天，超过半年不装精确 */
function waitText(hours) {
  if (hours < 1) return '刚刚'
  if (hours < 48) return hours + 'h'
  if (hours < 24 * 180) return Math.round(hours / 24) + ' 天'
  return '半年以上'
}

Page({
  data: {
    topPad: 100,
    veilH: 100,
    bottomPad: 80,
    role: 'teacher',
    isTeacher: false,
    initial: '同',
    name: '同学',
    meta: '',
    meta2: '',
    ready: false,
    lanyardDragging: false,
    lanyardRaised: false,
    loadError: '',
    // ① 打卡带
    week: [],
    weekSum: '',
    weekEmpty: false,
    // ② 主指标（一主两辅）
    hero: null,
    // ③ 清单
    stats: [],
    duties: [],
    // 学员墙
    students: [],
    total: 0,
    rest: 0,
    // 学生端：下一节课
    next: null,
    // 外观档位：只有深 / 浅两档（「跟随系统」已下线）
    themeMode: 'light',
    themeOptions: [
      { v: 'dark', t: '深色' },
      { v: 'light', t: '浅色' }
    ],
    themeHint: ''
  },

  onLoad() {
    const m = sk.metrics()
    const u = userInfo()
    const nm = u.nickname || u.realName || '同学'
    this.setData({
      topPad: m.topPad,
      veilH: m.topPad,
      bottomPad: m.bottomPad,
      name: nm,
      initial: String(nm).slice(0, 1),
      // 打卡带的日期与「今天」是本地就能算的，先摆出来，接口回来只换填充色
      week: weekBand(A.mondayOf(new Date()), {}).cells
    })
    this.syncTheme()
    this._unsubTheme = theme.subscribe(() => this.syncTheme())
  },

  onShow() {
    sk.syncTab(this, 4)
    badge.apply(this)   // 角标常驻：从全局共享态回填本页 tab-bar 实例
    aiIntent.greet('/pages/mine/mine')   // 订阅提醒这类只能自己勾的项，至少把 AI 听懂的那句念出来
    const role = getRole() || 'teacher'
    const roleChanged = role !== this.data.role
    const patch = { role, isTeacher: role === 'teacher' }
    // 仅在首次尚无清单或角色切换时才重置默认骨架，避免同角色切回时「现在要做」四栏先清空再刷出导致闪动
    if (roleChanged || !this.data.duties || !this.data.duties.length) {
      patch.duties = dutiesFor(role)
    }
    this.setData(patch)
    this.syncTheme()
    this.load()
  },

  onUnload() {
    clearTimeout(this._lanyardLowerTimer)
    if (this._unsubTheme) {
      this._unsubTheme()
      this._unsubTheme = null
    }
  },

  onPullDownRefresh() {
    this._auxAt = 0   // 手动下拉 = 用户要新数据，附属角标也回源
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  onLanyardDrag(e) {
    const dragging = !!(e && e.detail && e.detail.dragging)
    clearTimeout(this._lanyardLowerTimer)
    if (dragging) {
      if (!this.data.lanyardDragging || !this.data.lanyardRaised) {
        this.setData({ lanyardDragging: true, lanyardRaised: true })
      }
    } else {
      if (this.data.lanyardDragging) {
        this.setData({ lanyardDragging: false })
      }
      // 松手后等工牌回弹归位再降回层级，既不截断摆荡，又不遮挡下方学员墙横向滑动
      this._lanyardLowerTimer = setTimeout(() => {
        if (!this.data.lanyardDragging && this.data.lanyardRaised) {
          this.setData({ lanyardRaised: false })
        }
      }, 900)
    }
  },

  retryLoad() {
    this._auxAt = 0
    this.load()
  },

  async load() {
    const role = this.data.role
    if (role === 'teacher') return this.loadTeacher()
    if (role === 'parent') return this.loadParent()
    return this.loadStudent()
  },

  /**
   * 反馈缺口 / 公告日期 / 订阅开关这三项不参与主链路，60 秒内复用。
   * 失败只让对应角标消失，不拖垮整页。
   */
  async aux() {
    const now = Date.now()
    if (this._aux && now - (this._auxAt || 0) < AUX_TTL) return this._aux
    const isTeacher = (this.data.role || getRole() || 'teacher') === 'teacher'
    const [rec, last, subs] = await Promise.all([
      // 仅教师端拉反馈缺口与管理公告，避免家长/学生角色误调教师管理接口
      isTeacher ? study.list({ page: 1, pageSize: 100 }, { loading: false }).catch(() => null) : Promise.resolve(null),
      isTeacher ? notice.manage({ page: 1, pageSize: 1 }, { loading: false }).catch(() => null) : Promise.resolve(null),
      message.subscriptions().catch(() => null)
    ])
    const ids = {}
    ;((rec && rec.items) || (Array.isArray(rec) ? rec : [])).forEach((r) => {
      if (r && r.scheduleId != null) ids[r.scheduleId] = 1
    })
    const li = ((last && last.items) || [])[0]
    const subArr = Array.isArray(subs) ? subs : ((subs && subs.items) || [])
    this._aux = {
      recordIds: ids,
      noticeDay: li ? A.mdhm(li.publishTime || li.createdTime) : '',
      subOn: subArr.filter((s) => s && (s.enabled !== false && s.subscribed !== false)).length,
      subTotal: subArr.length
    }
    this._auxAt = now
    return this._aux
  },

  /* ---------- 老师 ---------- */
  async loadTeacher() {
    this.setData({ loadError: '' })
    const monday = A.mondayOf(new Date())
    const from = A.iso(monday)
    const to = A.iso(A.addDays(monday, 6))
    try {
      let meFailed = false
      const [me, cal, att, stu, pending, aux] = await Promise.all([
        auth.me().catch(() => { meFailed = true; return {} }),
        schedule.calendar(from, to).catch(() => null),
        attendance.statistics({ from, to }).catch(() => []),
        student.list({ page: 1, pageSize: 6 }).catch(() => null),
        // 待审批请假：多取几条才能算出「最长等了多久」
        schedule.leaveRequests({ page: 1, pageSize: 20 }, 1).catch(() => null),
        this.aux()
      ])
      if (meFailed && !cal) {
        throw new Error('网络不太稳定，下拉再试一次')
      }
      const dayMap = A.calendarOf(
        Array.isArray(cal) ? cal : ((cal && cal.items) || [])
      )
      const band = weekBand(monday, dayMap)

      // 出勤率与每人一行考勤：rows 既用来算总数，也回填到学员墙上
      const rows = (Array.isArray(att) ? att : []).map(A.toAttendanceStat)
      let totalCnt = 0
      let presentCnt = 0
      let leaveCnt = 0
      let absentCnt = 0
      const attMap = {}
      rows.forEach((r) => {
        totalCnt += r.total
        presentCnt += r.present + r.late
        leaveCnt += r.leave
        absentCnt += r.absent
        // 口径必须和大数一致：adapter 的 r.pct 只算 present，
        // 这里带上 late，否则墙上写 80%、头顶写 95%，同一屏两个「出勤率」。
        if (r.studentId != null) {
          attMap[r.studentId] = {
            total: r.total,
            pct: r.total ? Math.round(((r.present + r.late) / r.total) * 100) : 0
          }
        }
      })
      const rate = totalCnt ? Math.round((presentCnt / totalCnt) * 100) : null
      const stuTotal = (stu && stu.total) || 0

      const pendingItems = pending
        ? ((pending.items || (Array.isArray(pending) ? pending : [])))
        : []
      const pendingTotal = pending && pending.total != null ? pending.total : pendingItems.length
      let longest = 0
      pendingItems.forEach((x) => {
        const dt = x && x.createdTime ? A.toLocal(x.createdTime) : null
        const t = dt ? dt.getTime() : 0
        if (t) longest = Math.max(longest, Date.now() - t)
      })

      // 本周上完但还没写反馈的课次
      const gap = band.doneIds.filter((id) => !aux.recordIds[id]).length

      const items = (stu && stu.items) || []
      const wall = items.map((s, i) => {
        const a = attMap[s.id]
        const left = s.remainingHours
        const grade = s.grade || ''
        let sub = ''
        if (left != null) sub = grade ? grade + ' · 剩 ' + left + ' 课时' : '剩 ' + left + ' 课时'
        else if (grade) sub = grade
        return {
          id: s.id,
          ch: String(s.realName || '学').slice(0, 1),
          bg: WALL_PALETTE[i % 4][0],
          color: WALL_PALETTE[i % 4][1],
          name: s.realName || '学员',
          sub,
          att: a && a.total ? a.pct : 0,
          // 0% 也是一条真实记录，所以「有没有」单独给布尔，不让 WXML 用真值判断
          hasAtt: !!(a && a.total),
          low: left != null && left <= LOW_HOURS,
          flag: left != null && left <= LOW_HOURS ? '催课时' : ''
        }
      })

      const duties = dutiesFor('teacher').map((d) => {
        const x = Object.assign({}, d)
        if (d.act === 'leave') {
          x.st = pendingTotal > 0
            ? (longest ? pendingTotal + ' 条 · 最长等 ' + waitText(Math.round(longest / 3600000)) : pendingTotal + ' 条待批')
            : '都批完了'
          x.chip = pendingTotal > 0 ? 'r' : 'g'
          x.row = pendingTotal > 0 ? 'flat' : 'done'
        } else if (d.act === 'feedback') {
          x.st = gap > 0 ? '还差 ' + gap + ' 份' : (band.doneN ? '本周齐了' : '本周没课')
          x.chip = gap > 0 ? 'y' : (band.doneN ? 'g' : 'n')
          x.row = gap === 0 && band.doneN ? 'done' : 'flat'
        } else if (d.act === 'announce') {
          x.st = aux.noticeDay ? aux.noticeDay + ' 发过' : '还没发过'
          x.chip = 'n'
        } else if (d.act === 'profile') {
          x.st = aux.subTotal ? '已开 ' + aux.subOn + '/' + aux.subTotal : '消息开关'
          x.chip = 'n'
        }
        return x
      })

      this.setData({
        ready: true,
        duties,
        meta: ((me.roleNames && me.roleNames[0]) || '老师') + (me.tenantName ? ' · ' + me.tenantName : ''),
        meta2: '手机 ' + (me.mobile || '—'),
        week: band.cells,
        weekSum: band.total
          ? ('共 ' + band.total + ' 节 · 已上 ' + band.doneN + ' · 待上 ' + band.openN)
          : '本周没有排课 · 周历在课表页',
        weekEmpty: !band.total,
        stats: [
          { v: rate != null ? rate + '%' : '—', k: '出勤率', c: 'var(--green)' },
          { v: String(stuTotal), k: '学员', c: 'var(--blue)' },
          { v: String(band.courses), k: '在教课程', c: 'var(--red)' }
        ],
        hero: {
          v: rate != null ? String(rate) : '—',
          u: rate != null ? '%' : '',
          k: '出勤率',
          c: 'var(--green)',
          pct: rate,
          bar: rate != null,
          a: '学员 ' + stuTotal + ' 位',
          b: '在教 ' + band.courses + ' 门课',
          notes: totalCnt ? [
            { k: '到 + 迟到', v: presentCnt + ' 人次' },
            { k: '请假', v: String(leaveCnt) },
            { k: '缺勤', v: String(absentCnt) }
          ] : []
        },
        students: wall,
        total: stuTotal,
        rest: Math.max(0, stuTotal - wall.length)
      })
    } catch (e) {
      this.setData({ loadError: (e && e.message) || '资料加载失败' })
    }
  },

  /* ---------- 家长 ---------- */
  async loadParent() {
    this.setData({ loadError: '' })
    const monday = A.mondayOf(new Date())
    const from = A.iso(monday)
    const to = A.iso(A.addDays(monday, 6))
    try {
      const [me, kids, cal, pending, aux] = await Promise.all([
        auth.me().catch(() => ({})),
        parent.children().catch(() => []),
        schedule.calendar(from, to).catch(() => null),
        confirmApi.list({ page: 1, pageSize: 1, status: 1 }).catch(() => null),
        this.aux()
      ])
      const band = weekBand(monday, A.calendarOf(Array.isArray(cal) ? cal : ((cal && cal.items) || [])))
      const arr = Array.isArray(kids) ? kids : ((kids && kids.items) || [])
      const wall = arr.slice(0, 6).map((k, i) => {
        const left = k.remainingHours
        const rel = k.relation || ''
        return {
          id: k.studentId,
          ch: String(k.realName || '孩').slice(0, 1),
          bg: WALL_PALETTE[i % 4][0],
          color: WALL_PALETTE[i % 4][1],
          name: k.realName || '孩子',
          sub: left != null ? (rel ? rel + ' · 剩 ' + left : '剩 ' + left + ' 课时') : rel,
          att: 0,
          hasAtt: false,
          low: left != null && left <= LOW_HOURS,
          flag: left != null && left <= LOW_HOURS ? '该续了' : ''
        }
      })
      let leftHours = null
      if (arr.length && arr[0].remainingHours != null) {
        leftHours = Math.round(arr[0].remainingHours * 10) / 10
      }
      const pendConfirm = (pending && pending.total) || 0

      const duties = dutiesFor('parent').map((d) => {
        const x = Object.assign({}, d)
        if (d.act === 'confirm') {
          x.st = pendConfirm > 0 ? pendConfirm + ' 单待确认' : '没有待确认'
          x.chip = pendConfirm > 0 ? 'r' : 'g'
          x.row = pendConfirm > 0 ? 'flat' : 'done'
        } else if (d.act === 'profile') {
          x.st = aux.subTotal ? '已开 ' + aux.subOn + '/' + aux.subTotal : '消息开关'
          x.chip = 'n'
        } else if (d.act === 'leaveApply') {
          x.st = band.openN ? '本周待上 ' + band.openN + ' 节' : '提前说一声'
          x.chip = 'n'
        }
        return x
      })

      this.setData({
        ready: true,
        duties,
        meta: ((me.roleNames && me.roleNames[0]) || '家长') + (me.tenantName ? ' · ' + me.tenantName : ''),
        meta2: '手机 ' + (me.mobile || '—'),
        week: band.cells,
        weekSum: band.total
          ? ('共 ' + band.total + ' 节 · 已上 ' + band.doneN + ' · 待上 ' + band.openN)
          : '本周没有排课 · 周历在课表页',
        weekEmpty: !band.total,
        stats: [
          { v: leftHours != null ? String(leftHours) : '—', k: '剩余课时', c: 'var(--green)' },
          { v: String(arr.length), k: '孩子', c: 'var(--red)' },
          { v: String(pendConfirm), k: '待确认', c: 'var(--blue)' }
        ],
        hero: {
          v: leftHours != null ? String(leftHours) : '—',
          u: leftHours != null ? '课时' : '',
          k: (wall.length ? wall[0].name : '孩子') + ' 的剩余课时',
          c: 'var(--green)',
          pct: null,
          bar: false,
          a: '孩子 ' + arr.length + ' 位',
          b: pendConfirm > 0 ? '待确认 ' + pendConfirm + ' 单' : '没有待确认单',
          notes: []
        },
        students: wall,
        total: arr.length,
        rest: 0
      })
    } catch (e) {
      this.setData({ loadError: (e && e.message) || '资料加载失败' })
    }
  },

  /* ---------- 学生 ---------- */
  async loadStudent() {
    this.setData({ loadError: '' })
    const monday = A.mondayOf(new Date())
    const from = A.iso(monday)
    const to = A.iso(A.addDays(monday, 6))
    try {
      const [me, d, cal] = await Promise.all([
        auth.me().catch(() => ({})),
        dashboard.student().then((raw) => A.studentHome(raw)).catch(() => null),
        schedule.calendar(from, to).catch(() => null)
      ])
      const band = weekBand(monday, A.calendarOf(Array.isArray(cal) ? cal : ((cal && cal.items) || [])))
      const d0 = d || {}
      const left = d0.progress ? d0.progress.left : '—'
      const rate = d0.progress && d0.progress.rate != null ? d0.progress.rate : null
      const pend = (d0.stats && d0.stats[1]) ? d0.stats[1].v : 0
      const nx = d0.next

      const duties = dutiesFor('student').map((x) => Object.assign({}, x))

      this.setData({
        ready: true,
        duties,
        meta: ((me.roleNames && me.roleNames[0]) || '同学') + (me.tenantName ? ' · ' + me.tenantName : ''),
        meta2: nx ? '下一节 ' + nx.d + ' ' + nx.s + ' · ' + nx.n : '近期没有排课',
        week: band.cells,
        weekSum: band.total
          ? ('共 ' + band.total + ' 节 · 已上 ' + band.doneN + ' · 待上 ' + band.openN)
          : '本周没有排课 · 周历在课表页',
        weekEmpty: !band.total,
        stats: [
          { v: rate != null ? rate + '%' : '—', k: '出勤率', c: 'var(--green)' },
          { v: String(left), k: '剩余课时', c: 'var(--red)' },
          { v: String(pend), k: '待做作业', c: 'var(--blue)' }
        ],
        hero: {
          v: rate != null ? String(rate) : '—',
          u: rate != null ? '%' : '',
          k: '出勤率',
          c: 'var(--green)',
          pct: rate,
          bar: rate != null,
          a: '剩余 ' + left + ' 课时',
          b: pend > 0 ? '待做作业 ' + pend + ' 项' : '作业都交了',
          notes: []
        },
        students: [],
        total: 0,
        rest: 0,
        next: nx
      })
    } catch (e) {
      this.setData({ loadError: (e && e.message) || '资料加载失败' })
    }
  },

  /* ---------- 交互 ---------- */
  openDuty(e) {
    const act = e.currentTarget.dataset.act
    if (act === 'leaveApply') {
      haptic.light()
      const nx = this.data.next
      if (nx && nx.id) {
        wx.navigateTo({ url: '/pages/leave-apply/leave-apply?scheduleId=' + nx.id })
      } else {
        wx.showToast({ title: '请先在课表选择要请假的课次', icon: 'none' })
        wx.switchTab({ url: '/pages/schedule/schedule' })
      }
      return
    }
    const map = {
      leave: '/pages/leave-list/leave-list',
      feedback: '/pages/lesson-note/lesson-note',
      profile: '/pages/profile-edit/profile-edit',
      announce: '/pages/notice-publish/notice-publish',
      confirm: '/pages/confirm/confirm'
    }
    const url = map[act]
    if (!url) return
    wx.navigateTo({ url })
  },

  openStudent(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/pages/student-detail/student-detail?id=' + id })
  },

  allStudents() {
    if (this.data.role === 'parent') {
      wx.showToast({ title: '孩子在上面这一排', icon: 'none' })
      return
    }
    wx.navigateTo({ url: '/pages/students/students' })
  },

  goLesson() {
    const nx = this.data.next
    if (nx && nx.id) wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + nx.id })
  },

  /* ---------- 外观档位（深 / 浅两档） ---------- */

  /**
   * 把档位写进 UI（选中态 + 说明文案）。
   * @param {'dark'|'light'} mode
   */
  applyThemeState(mode) {
    const hint = mode === 'dark'
      ? '深色 · 夜间护眼，一直保持'
      : '浅色 · 始终明亮的白纸'
    this.setData({
      themeMode: mode,
      themeHint: hint
    })
  },

  /**
   * 外观只有深 / 浅两档：把还停在历史值 'system' 的档位落成实际的一档。
   * 探针回报之前（约首帧 50~200ms）JS 不知道系统深浅，此时先不选中任何一档，
   * 等 utils/theme.js 的 setSystemTheme 落库后由订阅回调再进来一次。
   */
  syncTheme() {
    let mode = theme.mode()
    if (mode === 'system') {
      if (!theme.systemThemeKnown()) {
        this.setData({ themeMode: '', themeHint: '正在读取手机设置…' })
        return
      }
      mode = theme.isDark() ? 'dark' : 'light'
      theme.setMode(mode)
      return   // setMode 会广播，下面那次 applyThemeState 由订阅回调完成
    }
    this.applyThemeState(mode)
  },

  /**
   * 用户点了某个档位。
   * theme.setMode 会写 Storage + 广播 → 页面上的 <sk-theme> 与底栏
   * 各自订阅到广播后换 class（同一次样式重算里整体切换，无闪烁）。
   */
  onThemeMode(e) {
    const m = e.currentTarget.dataset.m
    if (theme.MODES.indexOf(m) < 0) return
    if (m === this.data.themeMode) return
    theme.setMode(m)
    this.applyThemeState(m)
  },

  doLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需重新登录，本机记住的账号密码会保留',
      confirmText: '退出',
      confirmColor: theme.token('red'),
      success: (r) => {
        if (!r.confirm) return
        auth.logout().catch(() => {})
        // 只清会话（令牌 / 用户信息 / 角色缓存），保留「记住的账号密码」cc-remember——
        // 普通退出登录不应抹掉本机记住的账号密码（原 clearStorageSync 一把梭会连它一起清掉）
        try {
          wx.removeStorageSync('access_token')
          wx.removeStorageSync('refresh_token')
          wx.removeStorageSync('user_info')
          wx.removeStorageSync('mochi_role')
        } catch (e) {}
        badge.clear()   // 清掉角标共享态，避免下个账号登录后残留上个账号的未读数
        wx.reLaunch({ url: '/pages/auth/login/login' })
      }
    })
  }
})
