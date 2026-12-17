const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const badge = require('../../utils/badge')
const aiIntent = require('../../utils/ai-intent')
const theme = require('../../utils/theme')
const A = require('../../utils/adapter')
const { student, schedule, attendance, auth, parent, confirmApi, dashboard, notice, study, message, course } = require('../../utils/api')
const { getRole, getCurrentTenantId, getActiveChildId, setActiveChildId } = require('../../utils/role')

/**
 * 我的 —— 一页四件事：本周打成什么样（打卡带）/ 教得怎么样（主指标）/
 *            现在要做（带状态的清单）/ 我的学员（一整排左右滑的拍立得）。
 */

const WALL_PALETTE = [
  ['var(--sk-green-face)', 'var(--sk-green-text)'],
  ['var(--sk-blue-face)', 'var(--sk-blue-text)'],
  ['var(--sk-red-face)', 'var(--sk-red-text)'],
  ['var(--sk-yellow-face)', 'var(--sk-yellow-text)']
]

const LOW_HOURS = 3
const AUX_TTL = 60000
const DAY = ['日', '一', '二', '三', '四', '五', '六']

const ALL_DUTIES = [
  { id: 'd1', ic: '✓', bg: 'var(--sk-red-face)', t: '请假审批', st: '', chip: 'n', act: 'leave', roles: ['teacher'] },
  { id: 'd2', ic: '✎', img: 'pen', bg: 'var(--sk-warm-4)', t: '课后反馈', st: '', chip: 'n', act: 'feedback', roles: ['teacher'] },
  { id: 'd8', ic: '¥', bg: 'var(--sk-green-face)', t: '课程统计', st: '课时与课酬账本', chip: 'g', act: 'courseStats', roles: ['teacher'] },
  { id: 'd7', ic: '★', bg: 'var(--sk-yellow-face)', t: '积分管理', st: '评分积分与兑换', chip: 'n', act: 'points', roles: ['teacher'] },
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

function waitText(hours) {
  if (hours < 1) return '刚刚'
  if (hours < 48) return hours + 'h'
  if (hours < 24 * 180) return Math.round(hours / 24) + ' 天'
  return '半年以上'
}

function mapStudentCourses(rawCourses) {
  const cArr = Array.isArray(rawCourses) ? rawCourses : ((rawCourses && rawCourses.items) || [])
  return cArr.map((c) => {
    const leftH = c.remainingHours != null ? Math.round(Number(c.remainingHours) * 10) / 10 : 0
    const totalH = c.totalHours != null ? Math.round(Number(c.totalHours) * 10) / 10 : 0
    const pct = totalH > 0 ? Math.min(100, Math.max(0, Math.round((leftH / totalH) * 100))) : 0
    return {
      id: c.courseId,
      name: c.courseName || '课程',
      subject: c.subject || '',
      teacher: c.teacherName || '任课老师待定',
      left: leftH,
      total: totalH,
      pct,
      hasBar: totalH > 0,
      low: leftH <= LOW_HOURS
    }
  })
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
    isTeacher: false,
    initial: '同',
    name: '同学',
    meta: '',
    meta2: '',
    ready: false,
    lanyardDragging: false,
    lanyardRaised: false,
    poetryOpen: false,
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
    // 学员墙与课程课时
    students: [],
    courses: [],
    activeChildId: 0,
    activeChildName: '',
    myStudentId: 0,
    total: 0,
    rest: 0,
    // 学生端：下一节课
    next: null,
    // 活页工作台当前页签（默认先展示「课程与课时」）
    mineTab: 'courses',
    // 外观档位：只有深 / 浅两档
    themeMode: 'light',
    themeOptions: [
      { v: 'dark', t: '深色' },
      { v: 'light', t: '浅色' }
    ],
    themeHint: ''
  },

  observers: {
    'lanyardDragging, poetryOpen'(dragging, poetry) {
      this.triggerEvent('lockscroll', { locked: !!(dragging || poetry) })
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
      const m = sk.metrics()
      const u = userInfo()
      const nm = u.nickname || u.realName || '同学'
      this.setData({
        topPad: m.topPad,
        veilH: m.topPad,
        bottomPad: m.bottomPad,
        name: nm,
        initial: String(nm).slice(0, 1),
        week: weekBand(A.mondayOf(new Date()), {}).cells
      })
      this.syncTheme()
      this._unsubTheme = theme.subscribe(() => this.syncTheme())
    },

    onTabShow() {
      this._alive = true
      sk.syncTab(this, 4)
      badge.apply(this)
      aiIntent.greet('/pages/mine/mine')
      const role = getRole() || 'student'
      const roleChanged = role !== this.data.role
      const curTenantId = getCurrentTenantId()
      const tenantChanged = !!curTenantId && !!this._lastTenantId && curTenantId !== this._lastTenantId
      if (curTenantId) this._lastTenantId = curTenantId
      if (roleChanged || tenantChanged) {
        this._auxAt = 0
        this._aux = null
      }
      const u = userInfo()
      const nm = u.nickname || u.realName || this.data.name || '同学'
      const patch = {
        role,
        isTeacher: role === 'teacher',
        name: nm,
        initial: String(nm).slice(0, 1)
      }
      if (role === 'student' && this.data.mineTab === 'students') patch.mineTab = 'courses'
      if (roleChanged || !this.data.duties || !this.data.duties.length) {
        patch.duties = dutiesFor(role)
      }
      this.setData(patch)
      this.syncTheme()
      this.load()
    },

    _syncProfileName(me) {
      if (me && me.tenantId) {
        this._lastTenantId = Number(me.tenantId)
      }
      const nm = (me && (me.nickname || me.realName)) || ''
      if (!nm) return
      try {
        const cur = userInfo()
        if (cur.nickname !== nm) {
          wx.setStorageSync('user_info', Object.assign({}, cur, { nickname: nm }))
        }
      } catch (e) {}
      if (nm !== this.data.name) {
        this.setData({ name: nm, initial: String(nm).slice(0, 1) })
      }
    },

    onTabUnload() {
      this._alive = false
      clearTimeout(this._lanyardLowerTimer)
      if (this._unsubTheme) {
        this._unsubTheme()
        this._unsubTheme = null
      }
    },

    onTabPullDownRefresh() {
      this._auxAt = 0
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
        this._lanyardLowerTimer = setTimeout(() => {
          if (!this.data.lanyardDragging && this.data.lanyardRaised) {
            this.setData({ lanyardRaised: false })
          }
        }, 900)
      }
    },

    onPoetryToggle(e) {
      const open = !!(e && e.detail && e.detail.open)
      if (this.data.poetryOpen !== open) {
        this.setData({ poetryOpen: open })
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

    async aux() {
      const now = Date.now()
      if (this._aux && now - (this._auxAt || 0) < AUX_TTL) return this._aux
      const isTeacher = (this.data.role || getRole() || 'student') === 'teacher'
      const [rec, last, subs] = await Promise.all([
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
        const [me, cal, att, stu, pending, aux, crsRes] = await Promise.all([
          auth.me().catch(() => { meFailed = true; return {} }),
          schedule.calendar(from, to).catch(() => null),
          attendance.statistics({ from, to }).catch(() => []),
          student.list({ page: 1, pageSize: 6 }).catch(() => null),
          schedule.leaveRequests({ page: 1, pageSize: 20 }, 1).catch(() => null),
          this.aux(),
          course.list({ page: 1, pageSize: 50, status: 1 }).catch(() => null)
        ])
        if (meFailed && !cal) {
          throw new Error('网络不太稳定，下拉再试一次')
        }
        this._syncProfileName(me)
        const dayMap = A.calendarOf(
          Array.isArray(cal) ? cal : ((cal && cal.items) || [])
        )
        const band = weekBand(monday, dayMap)

        const rawAtt = Array.isArray(att) ? att : ((att && (att.items || att.list || att.records)) || [])
        const rows = rawAtt.map(A.toAttendanceStat)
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

        const courses = (((crsRes && crsRes.items) || (Array.isArray(crsRes) ? crsRes : [])).map((c) => {
          const leftH = c.totalRemainingHours != null ? Math.round(Number(c.totalRemainingHours) * 10) / 10 : 0
          const totalH = c.totalPurchasedHours != null ? Math.round(Number(c.totalPurchasedHours) * 10) / 10 : 0
          const lowCnt = Number(c.lowHoursStudentCount || 0)
          const stuCnt = Number(c.studentCount || 0)
          const pct = totalH > 0 ? Math.min(100, Math.max(0, Math.round((leftH / totalH) * 100))) : 0
          return {
            id: c.id,
            name: c.courseName || '课程',
            subject: c.subject || '',
            teacher: stuCnt + ' 位在读学员',
            left: leftH,
            total: totalH,
            lowCount: lowCnt,
            pct,
            hasBar: totalH > 0,
            low: lowCnt > 0 || (totalH > 0 && leftH <= LOW_HOURS)
          }
        }))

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
            v: rate != null ? String(rate) : '0',
            u: '%',
            k: '本周出勤率',
            tone: rate == null ? 'muted' : (rate >= 85 ? 'green' : (rate >= 60 ? 'amber' : 'red')),
            c: '#3e6b4a',
            pct: rate != null ? Math.max(0, Math.min(100, rate)) : 0,
            bar: true,
            emptyHint: totalCnt ? '' : '本周暂无考勤记录，开课签到后自动更新',
            a: '在读学员 ' + stuTotal + ' 位',
            b: '本周在教 ' + band.courses + ' 门课',
            notes: [
              { k: '到课/迟到', v: presentCnt + ' 人次' },
              { k: '请假', v: leaveCnt + ' 人次' },
              { k: '缺勤', v: absentCnt + ' 人次' }
            ]
          },
          courses,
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
      const preferChildId = getActiveChildId() || this.data.activeChildId || 0
      try {
        const [me, kids, cal, pending, aux, initBoard] = await Promise.all([
          auth.me().catch(() => ({})),
          parent.children().catch(() => []),
          schedule.calendar(from, to).catch(() => null),
          confirmApi.list({ page: 1, pageSize: 1, status: 1 }).catch(() => null),
          this.aux(),
          dashboard.parent(preferChildId || undefined).then((raw) => A.parentHome(raw)).catch(() => null)
        ])
        this._syncProfileName(me)
        const calList = Array.isArray(cal) ? cal : ((cal && cal.items) || [])
        const dayMap = A.calendarOf(calList)
        const band = weekBand(monday, dayMap)
        const nowMs = Date.now()
        let nx = null
        Object.keys(dayMap).sort().some((k) => {
          const hit = (dayMap[k] || []).find((it) => {
            if (!it || (it.status !== 1 && it.status !== 2)) return false
            const t = A.toLocal(it.startTime)
            return !t || t.getTime() >= nowMs - 3600000
          })
          if (hit) { nx = { id: hit.id, n: hit.courseName || '课程' }; return true }
          return false
        })
        const arr = Array.isArray(kids) ? kids : ((kids && kids.items) || [])
        const primaryChildId = preferChildId && arr.some((k) => Number(k.studentId) === Number(preferChildId))
          ? Number(preferChildId)
          : ((initBoard && initBoard.childId) || (arr[0] && arr[0].studentId) || 0)
        if (primaryChildId) setActiveChildId(primaryChildId)
        const primaryChild = arr.find((k) => Number(k.studentId) === Number(primaryChildId)) || arr[0] || null

        let board = initBoard
        if (primaryChildId && Number(primaryChildId) !== Number(preferChildId) && (!initBoard || Number(initBoard.childId) !== Number(primaryChildId))) {
          board = await dashboard.parent(primaryChildId).then((raw) => A.parentHome(raw)).catch(() => initBoard)
        }
        const attRate = board && board.progress && board.progress.rate != null
          ? Math.round(Number(board.progress.rate) * 10) / 10
          : null

        let parentCourses = []
        if (primaryChildId) {
          const rawCourses = await student.courses(primaryChildId).catch(() => [])
          parentCourses = mapStudentCourses(rawCourses)
        }
        const wall = arr.slice(0, 6).map((k, i) => {
          const left = k.remainingHours
          const rel = k.relation || ''
          const showAtt = attRate != null && (Number(k.studentId) === Number(primaryChildId) || (arr.length === 1 && i === 0))
          return {
            id: k.studentId,
            ch: String(k.realName || '孩').slice(0, 1),
            bg: WALL_PALETTE[i % 4][0],
            color: WALL_PALETTE[i % 4][1],
            name: k.realName || '孩子',
            sub: left != null ? (rel ? rel + ' · 剩 ' + left : '剩 ' + left + ' 课时') : rel,
            att: showAtt ? Math.round(attRate) : 0,
            hasAtt: showAtt,
            low: left != null && left <= LOW_HOURS,
            flag: left != null && left <= LOW_HOURS ? '该续了' : ''
          }
        })
        let leftHours = null
        if (primaryChild && primaryChild.remainingHours != null) {
          leftHours = Math.round(Number(primaryChild.remainingHours) * 10) / 10
        }
        const pendConfirm = (pending && pending.total) || 0
        this._parentKids = arr
        this._parentPendConfirm = pendConfirm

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

        const childDisplayName = (primaryChild && primaryChild.realName) || (wall.length ? wall[0].name : '孩子')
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
            { v: attRate != null ? attRate + '%' : '—', k: '出勤率', c: 'var(--green)' },
            { v: leftHours != null ? String(leftHours) : '—', k: '剩余课时', c: 'var(--red)' },
            { v: String(pendConfirm), k: '待确认', c: 'var(--blue)' }
          ],
          hero: {
            v: attRate != null ? String(attRate) : (leftHours != null ? String(leftHours) : '—'),
            u: attRate != null ? '%' : (leftHours != null ? '课时' : ''),
            k: childDisplayName + (attRate != null ? ' 的出勤率' : ' 的剩余课时'),
            c: 'var(--green)',
            pct: attRate != null ? Math.min(100, Math.max(0, attRate)) : null,
            bar: attRate != null,
            a: leftHours != null ? '剩余 ' + leftHours + ' 课时' : ('孩子 ' + arr.length + ' 位'),
            b: pendConfirm > 0 ? '待确认 ' + pendConfirm + ' 单' : '没有待确认单',
            notes: attRate != null && arr.length > 1 ? [{ k: '绑定孩子', v: arr.length + ' 位' }] : []
          },
          students: wall,
          courses: parentCourses,
          activeChildId: primaryChildId,
          activeChildName: (primaryChild && primaryChild.realName) || '',
          total: arr.length,
          rest: 0,
          next: nx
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
        this._syncProfileName(me)
        const myStudentId = (me && me.studentId) || (d && d.studentId) || 0
        let courseList = []
        if (myStudentId) {
          const rawCourses = await student.courses(myStudentId).catch(() => [])
          courseList = mapStudentCourses(rawCourses)
        }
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
          myStudentId,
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
          courses: courseList,
          total: 0,
          rest: 0,
          next: nx
        })
      } catch (e) {
        this.setData({ loadError: (e && e.message) || '资料加载失败' })
      }
    },

    /* ---------- 交互 ---------- */
    switchMineTab(e) {
      const t = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.t
      if (!t || t === this.data.mineTab) return
      haptic.light()
      this.setData({ mineTab: t })
    },

    openDuty(e) {
      const act = e.currentTarget.dataset.act
      if (act === 'leaveApply') {
        haptic.light()
        const nx = this.data.next
        if (nx && nx.id) {
          wx.navigateTo({ url: '/pages/leave-apply/leave-apply?scheduleId=' + nx.id })
        } else {
          wx.showToast({ title: '请先在课表选择要请假的课次', icon: 'none' })
          tabNav.go('/pages/schedule/schedule')
        }
        return
      }
      const map = {
        leave: '/pages/leave-list/leave-list',
        feedback: '/pages/lesson-note/lesson-note',
        courseStats: '/pages/course-stats/course-stats',
        points: '/pages/points/points',
        profile: '/pages/profile-edit/profile-edit',
        announce: '/pages/notice-publish/notice-publish',
        confirm: '/pages/confirm/confirm'
      }
      const url = map[act]
      if (!url) return
      wx.navigateTo({ url })
    },

    async switchChildCourses(e) {
      const id = Number(e.currentTarget.dataset.id)
      const name = e.currentTarget.dataset.name || ''
      if (!id || id === this.data.activeChildId) return
      haptic.light()
      setActiveChildId(id)
      const seq = (this._childSwitchSeq = (this._childSwitchSeq || 0) + 1)
      this.setData({ activeChildId: id, activeChildName: name })
      const [rawCourses, board] = await Promise.all([
        student.courses(id).catch(() => []),
        dashboard.parent(id).then((raw) => A.parentHome(raw)).catch(() => null)
      ])
      if (seq !== this._childSwitchSeq) return
      const arr = this._parentKids || []
      const child = arr.find((k) => Number(k.studentId) === id)
      const childName = (child && child.realName) || name || '孩子'
      const attRate = board && board.progress && board.progress.rate != null
        ? Math.round(Number(board.progress.rate) * 10) / 10
        : null
      const leftHours = child && child.remainingHours != null
        ? Math.round(Number(child.remainingHours) * 10) / 10
        : (board && board.progress && board.progress.left != null && board.progress.left !== '—'
          ? Math.round(Number(board.progress.left) * 10) / 10
          : null)
      const pendConfirm = this._parentPendConfirm != null ? this._parentPendConfirm : 0
      const students = (this.data.students || []).map((w) => {
        const showAtt = attRate != null && Number(w.id) === id
        return Object.assign({}, w, { att: showAtt ? Math.round(attRate) : 0, hasAtt: showAtt })
      })
      this.setData({
        courses: mapStudentCourses(rawCourses),
        students,
        stats: [
          { v: attRate != null ? attRate + '%' : '—', k: '出勤率', c: 'var(--green)' },
          { v: leftHours != null ? String(leftHours) : '—', k: '剩余课时', c: 'var(--red)' },
          { v: String(pendConfirm), k: '待确认', c: 'var(--blue)' }
        ],
        hero: {
          v: attRate != null ? String(attRate) : (leftHours != null ? String(leftHours) : '—'),
          u: attRate != null ? '%' : (leftHours != null ? '课时' : ''),
          k: childName + (attRate != null ? ' 的出勤率' : ' 的剩余课时'),
          c: 'var(--green)',
          pct: attRate != null ? Math.min(100, Math.max(0, attRate)) : null,
          bar: attRate != null,
          a: leftHours != null ? '剩余 ' + leftHours + ' 课时' : ('孩子 ' + arr.length + ' 位'),
          b: pendConfirm > 0 ? '待确认 ' + pendConfirm + ' 单' : '没有待确认单',
          notes: attRate != null && arr.length > 1 ? [{ k: '绑定孩子', v: arr.length + ' 位' }] : []
        }
      })
    },

    openMyProfile() {
      const id = this.data.myStudentId
      if (!id) {
        wx.showToast({ title: '学员档案加载中，请稍候', icon: 'none' })
        return
      }
      haptic.light()
      wx.navigateTo({ url: '/pages/student-detail/student-detail?id=' + id })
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

    applyThemeState(mode) {
      const hint = mode === 'dark'
        ? '深色 · 夜间护眼，一直保持'
        : '浅色 · 始终明亮的白纸'
      this.setData({
        themeMode: mode,
        themeHint: hint
      })
    },

    syncTheme() {
      let mode = theme.mode()
      if (mode === 'system') {
        if (!theme.systemThemeKnown()) {
          this.setData({ themeMode: '', themeHint: '正在读取手机设置…' })
          return
        }
        mode = theme.isDark() ? 'dark' : 'light'
        theme.setMode(mode)
        return
      }
      this.applyThemeState(mode)
    },

    onThemeMode(e) {
      const m = e.currentTarget.dataset.m
      if (theme.MODES.indexOf(m) < 0) return
      if (m === this.data.themeMode) return
      theme.setMode(m)
      this.applyThemeState(m)
    },

    toggleThemeMode() {
      haptic.light()
      const next = this.data.themeMode === 'dark' ? 'light' : 'dark'
      theme.setMode(next)
      this.applyThemeState(next)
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
          try {
            wx.removeStorageSync('access_token')
            wx.removeStorageSync('refresh_token')
            wx.removeStorageSync('user_info')
            wx.removeStorageSync('mochi_role')
          } catch (e) {}
          badge.clear()
          wx.reLaunch({ url: '/pages/auth/login/login' })
        }
      })
    }
  }
})
