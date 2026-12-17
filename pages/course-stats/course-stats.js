const haptic = require('../../utils/haptic')
const tabNav = require('../../utils/tab-nav')
const A = require('../../utils/adapter')
const { course, schedule } = require('../../utils/api')
const { getRole } = require('../../utils/role')

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
const WK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function pad2(n) {
  return n < 10 ? '0' + n : String(n)
}

function fmtYmd(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

function parseYmd(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim())
  if (!m) return new Date()
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function fmtDateLabel(dateStr) {
  const d = parseYmd(dateStr)
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WK_CN[d.getDay()]
}

function fmtMoney(v) {
  const n = Number(v || 0)
  return n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function fmtHours(v) {
  const n = Math.round(Number(v || 0) * 10) / 10
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function monthEnd(y, m0) {
  return new Date(y, m0 + 1, 0)
}

function formatDayGroup(d) {
  return {
    date: d.date,
    dateLabel: fmtDateLabel(d.date),
    lessonCount: Number(d.lessonCount || 0),
    hoursText: fmtHours(d.hours),
    amountText: fmtMoney(d.amount),
    lessons: (d.lessons || []).map((l) => Object.assign({}, l, {
      hoursText: fmtHours(l.hours),
      amountText: fmtMoney(l.amount),
      statusText: l.status === 3 ? '已结课' : (l.status === 2 ? '进行中' : '待上课'),
      statusCls: l.status === 3 ? 'is-done' : (l.status === 2 ? 'is-live' : 'is-wait'),
      stuStr: (l.studentNames || []).join('、') || ((l.studentCount || 0) + '人')
    }))
  }
}

/** 根据任意区间 [fromStr, toStr] 构造按自然月分段的完整日历网格（支持单月与跨多月） */
function buildCalendarMonths(fromStr, toStr, dayMap) {
  const start = parseYmd(fromStr)
  const end = parseYmd(toStr)
  const todayStr = fmtYmd(new Date())
  const months = []

  let y = start.getFullYear()
  let m = start.getMonth()
  const endY = end.getFullYear()
  const endM = end.getMonth()

  while (y < endY || (y === endY && m <= endM)) {
    const firstDay = new Date(y, m, 1)
    const lastDay = monthEnd(y, m)
    const daysInMonth = lastDay.getDate()
    const startOffset = (firstDay.getDay() + 6) % 7

    const cells = []
    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true, key: y + '-' + m + '-e-' + i })
    }

    let rangeStartD = null
    let rangeEndD = null
    let monthTeachDays = 0
    let monthLessons = 0

    for (let d = 1; d <= daysInMonth; d++) {
      const cur = new Date(y, m, d)
      const dateStr = fmtYmd(cur)
      const inRange = dateStr >= fromStr && dateStr <= toStr
      if (inRange) {
        if (rangeStartD === null) rangeStartD = d
        rangeEndD = d
      }
      const info = inRange ? dayMap[dateStr] : null
      const hasClass = !!(info && info.lessonCount > 0)
      if (hasClass) {
        monthTeachDays++
        monthLessons += info.lessonCount
      }
      const allDone = hasClass && info.completedCount === info.lessonCount
      cells.push({
        empty: false,
        key: dateStr,
        date: dateStr,
        day: d,
        inRange,
        isToday: dateStr === todayStr,
        hasClass,
        allDone,
        tag: hasClass ? (info.lessonCount + '节') : ''
      })
    }

    while (cells.length % 7 !== 0) {
      cells.push({ empty: true, key: y + '-' + m + '-t-' + cells.length })
    }

    const spanLabel = rangeStartD !== null
      ? ((m + 1) + '/' + rangeStartD + '–' + (m + 1) + '/' + rangeEndD)
      : ''

    months.push({
      key: y + '-' + pad2(m + 1),
      title: y + '年' + (m + 1) + '月',
      shortTitle: (m + 1) + '月',
      spanLabel,
      teachDays: monthTeachDays,
      lessonCount: monthLessons,
      cells
    })

    m++
    if (m > 11) {
      m = 0
      y++
    }
    if (months.length >= 6) break
  }

  return months
}

Page({
  data: {
    denied: false,
    loading: true,
    error: '',
    preset: 'thisMonth',
    from: '',
    to: '',
    isCrossMonth: false,
    weekdays: WEEKDAYS,
    calOpen: true,
    months: [],
    activeMonthIdx: 0,
    activeMonth: null,
    selectedDate: '',
    activeTab: 'lessons',
    studentsOpen: true,
    allDayGroups: [],
    displayDayGroups: [],
    summary: {
      completedAmountText: '0.00',
      estimatedAmountText: '0.00',
      hasEstimated: false,
      totalHoursText: '0',
      completedHoursText: '0',
      upcomingHoursText: '0',
      teachingDays: 0,
      totalLessons: 0,
      completedLessons: 0,
      upcomingLessons: 0,
      cancelledLessons: 0,
      avgUnitPriceText: '0',
      attendanceRate: 100,
      lowHoursStudentCount: 0
    },
    students: [],
    courses: []
  },

  onLoad() {
    this._alive = true
    this._visited = false
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ denied: true, loading: false })
      return
    }
    this.applyPreset('thisMonth')
  },

  onShow() {
    if (this.data.denied) return
    if (this._visited && this.data.from && this.data.to) {
      this.loadStats()
    }
    this._visited = true
  },

  onUnload() {
    this._alive = false
  },

  onPullDownRefresh() {
    if (this.data.denied) {
      wx.stopPullDownRefresh()
      return
    }
    this.loadStats().finally(() => wx.stopPullDownRefresh())
  },

  goHome() {
    tabNav.go('/pages/home/home')
  },

  onPresetTap(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return
    haptic.light()
    this.applyPreset(key)
  },

  applyPreset(key) {
    const now = new Date()
    let s, e
    if (key === 'thisMonth') {
      s = new Date(now.getFullYear(), now.getMonth(), 1)
      e = monthEnd(now.getFullYear(), now.getMonth())
    } else if (key === 'lastMonth') {
      s = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      e = monthEnd(now.getFullYear(), now.getMonth() - 1)
    } else if (key === 'cross15') {
      s = new Date(now.getFullYear(), now.getMonth() - 1, 15)
      e = new Date(now.getFullYear(), now.getMonth(), 15)
    } else {
      e = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      s = new Date(e.getTime() - 29 * 86400000)
    }
    const from = fmtYmd(s)
    const to = fmtYmd(e)
    this.setData({
      preset: key,
      from,
      to,
      isCrossMonth: from.slice(0, 7) !== to.slice(0, 7),
      selectedDate: ''
    })
    this.loadStats()
  },

  onFromChange(e) {
    const from = e.detail.value
    let to = this.data.to
    if (from > to) to = from
    this.setData({
      preset: 'custom',
      from,
      to,
      isCrossMonth: from.slice(0, 7) !== to.slice(0, 7),
      selectedDate: ''
    })
    this.loadStats()
  },

  onToChange(e) {
    const to = e.detail.value
    let from = this.data.from
    if (to < from) from = to
    this.setData({
      preset: 'custom',
      from,
      to,
      isCrossMonth: from.slice(0, 7) !== to.slice(0, 7),
      selectedDate: ''
    })
    this.loadStats()
  },

  toggleCal() {
    haptic.light()
    this.setData({ calOpen: !this.data.calOpen })
  },

  onSwitchMonth(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const months = this.data.months || []
    if (isNaN(idx) || idx < 0 || idx >= months.length) return
    haptic.light()
    this.setData({
      activeMonthIdx: idx,
      activeMonth: months[idx]
    })
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (!tab || tab === this.data.activeTab) return
    haptic.light()
    this.setData({ activeTab: tab })
  },

  jumpLowStudents() {
    haptic.light()
    this.setData({ activeTab: 'students', studentsOpen: true })
  },

  toggleStudents() {
    haptic.light()
    this.setData({ studentsOpen: !this.data.studentsOpen })
  },

  onSelectDay(e) {
    const date = e.currentTarget.dataset.date
    const inRange = e.currentTarget.dataset.inrange
    if (!date || !inRange) return
    haptic.light()
    if (this.data.selectedDate === date) {
      this.setData({
        selectedDate: '',
        displayDayGroups: this.data.allDayGroups
      })
      return
    }
    const matched = (this.data.allDayGroups || []).filter((g) => g.date === date)
    this.setData({
      selectedDate: date,
      activeTab: 'lessons',
      displayDayGroups: matched
    })
  },

  clearSelectedDate() {
    haptic.light()
    this.setData({
      selectedDate: '',
      displayDayGroups: this.data.allDayGroups
    })
  },

  openLesson(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    haptic.light()
    wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + id })
  },

  openStudent(e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name || ''
    if (!id) return
    haptic.light()
    wx.navigateTo({ url: '/pages/student-detail/student-detail?id=' + id + '&name=' + encodeURIComponent(name) })
  },

  async loadStats() {
    const reqSeq = (this._reqSeq = (this._reqSeq || 0) + 1)
    const { from, to } = this.data
    this.setData({ loading: true, error: '' })
    try {
      let data = null
      try {
        data = await course.statistics(from, to)
      } catch (apiErr) {
        data = await this.fallbackAggregate(from, to)
      }
      if (!this._alive || reqSeq !== this._reqSeq) return
      this.applyStatsData(data || {}, from, to)
    } catch (e) {
      if (!this._alive || reqSeq !== this._reqSeq) return
      this.setData({
        loading: false,
        error: (e && e.message) || '课程统计加载失败'
      })
    }
  },

  async fallbackAggregate(from, to) {
    const sDate = parseYmd(from)
    const eDate = parseYmd(to)
    const startUtc = new Date(sDate.getFullYear(), sDate.getMonth(), sDate.getDate(), 0, 0, 0).toISOString()
    const endUtc = new Date(eDate.getFullYear(), eDate.getMonth(), eDate.getDate(), 23, 59, 59).toISOString()
    const [sRes, cRes] = await Promise.all([
      schedule.list({ page: 1, pageSize: 500, from: startUtc, to: endUtc }),
      course.list({ page: 1, pageSize: 200 }).catch(() => ({ items: [] }))
    ])
    const scheds = (sRes && sRes.items) || []
    const crsList = (cRes && cRes.items) || (Array.isArray(cRes) ? cRes : [])
    const crsPriceMap = {}
    const crsDurMap = {}
    crsList.forEach((c) => {
      crsPriceMap[c.id] = Number(c.price || 0)
      crsDurMap[c.id] = Number(c.durationMinutes || 60)
    })

    const dayMap = {}
    const stuMap = {}
    const crsMap = {}
    let completedAmount = 0
    let estimatedAmount = 0
    let totalHours = 0
    let completedHours = 0
    let upcomingHours = 0
    let totalLessons = 0
    let completedLessons = 0
    let upcomingLessons = 0
    let cancelledLessons = 0

    scheds.forEach((it) => {
      if (it.status === 4) { cancelledLessons++; return }
      const st = A.toLocal(it.startTime)
      const ed = A.toLocal(it.endTime)
      if (!st) return
      const dk = fmtYmd(st)
      if (dk < from || dk > to) return
      const mins = ed ? Math.max(0, (ed.getTime() - st.getTime()) / 60000) : (crsDurMap[it.courseId] || 60)
      const hrs = Math.round(((mins > 0 ? mins : 60) / 60) * 100) / 100
      const unitPrice = crsPriceMap[it.courseId] || 0
      const stus = Array.isArray(it.students) ? it.students : []
      const billCnt = stus.length || 1
      const amt = Math.round(hrs * unitPrice * billCnt * 100) / 100
      const isDone = it.status === 3

      totalLessons++
      totalHours += hrs
      if (isDone) { completedLessons++; completedHours += hrs; completedAmount += amt }
      else { upcomingLessons++; upcomingHours += hrs; estimatedAmount += amt }

      if (!dayMap[dk]) dayMap[dk] = { date: dk, lessonCount: 0, completedCount: 0, hours: 0, amount: 0, lessons: [] }
      dayMap[dk].lessonCount++
      if (isDone) dayMap[dk].completedCount++
      dayMap[dk].hours += hrs
      dayMap[dk].amount += amt
      dayMap[dk].lessons.push({
        scheduleId: it.id,
        courseId: it.courseId,
        courseName: it.courseName || '课程',
        startTime: A.hhmm(it.startTime),
        endTime: A.hhmm(it.endTime),
        status: it.status,
        hours: hrs,
        unitPrice,
        amount: amt,
        studentCount: stus.length,
        studentNames: stus.map((s) => s.realName || s.name).filter(Boolean)
      })

      if (!crsMap[it.courseId]) {
        crsMap[it.courseId] = { courseId: it.courseId, courseName: it.courseName || '课程', unitPrice, lessonCount: 0, hours: 0, amount: 0, studentCount: 0, _stus: {} }
      }
      crsMap[it.courseId].lessonCount++
      crsMap[it.courseId].hours += hrs
      if (isDone) crsMap[it.courseId].amount += amt

      stus.forEach((s) => {
        const sid = s.studentId != null ? s.studentId : s.id
        if (!sid) return
        crsMap[it.courseId]._stus[sid] = 1
        if (!stuMap[sid]) {
          stuMap[sid] = { studentId: sid, realName: s.realName || s.name || '学员', lessonCount: 0, completedCount: 0, hours: 0, amount: 0, estimatedAmount: 0, remainingHours: 0, lowHours: false, _crs: {} }
        }
        stuMap[sid].lessonCount++
        stuMap[sid].hours += hrs
        stuMap[sid]._crs[it.courseName || '课程'] = 1
        const sAmt = Math.round(hrs * unitPrice * 100) / 100
        if (isDone) { stuMap[sid].completedCount++; stuMap[sid].amount += sAmt }
        else { stuMap[sid].estimatedAmount += sAmt }
      })
    })

    const days = Object.keys(dayMap).sort().map((k) => dayMap[k])
    const students = Object.keys(stuMap).map((k) => {
      const s = stuMap[k]
      s.courseNames = Object.keys(s._crs)
      delete s._crs
      return s
    }).sort((a, b) => (b.amount - a.amount) || (b.hours - a.hours))
    const courses = Object.keys(crsMap).map((k) => {
      const c = crsMap[k]
      c.studentCount = Object.keys(c._stus).length
      delete c._stus
      return c
    }).sort((a, b) => (b.amount - a.amount) || (b.hours - a.hours))

    return {
      from,
      to,
      completedAmount,
      estimatedAmount,
      totalHours,
      completedHours,
      upcomingHours,
      teachingDays: days.length,
      totalLessons,
      completedLessons,
      upcomingLessons,
      cancelledLessons,
      avgUnitPrice: completedHours > 0 ? completedAmount / completedHours : 0,
      attendanceRate: 100,
      lowHoursStudentCount: 0,
      days,
      students,
      courses
    }
  },

  applyStatsData(d, from, to) {
    const dayMap = {}
    const rawDays = Array.isArray(d.days) ? d.days : []
    rawDays.forEach((it) => {
      if (it && it.date) dayMap[it.date] = it
    })
    this._dayMap = dayMap

    const months = buildCalendarMonths(from, to, dayMap)
    // 跨月时默认定位到最后一个月（包含当前/结束日期），体验最顺手
    const activeMonthIdx = months.length > 0 ? months.length - 1 : 0
    const activeMonth = months[activeMonthIdx] || null

    // 区间内全部授课明细（按日期倒序，最近的课在最上面，方便快速核对）
    const allDayGroups = rawDays
      .filter((it) => it && it.date && (it.lessons || []).length > 0)
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : (a.date > b.date ? -1 : 0)))
      .map(formatDayGroup)

    const rawStus = Array.isArray(d.students) ? d.students : []
    const maxAmt = rawStus.reduce((mx, s) => Math.max(mx, Number(s.amount || 0)), 0) || 1
    const students = rawStus.map((s) => {
      const name = String(s.realName || '学员')
      const amt = Number(s.amount || 0)
      const est = Number(s.estimatedAmount || 0)
      return {
        studentId: s.studentId,
        realName: name,
        ini: name.slice(0, 1),
        lessonCount: Number(s.lessonCount || 0),
        hoursText: fmtHours(s.hours),
        amountText: fmtMoney(amt),
        estimatedText: est > 0 ? fmtMoney(est) : '',
        remText: fmtHours(s.remainingHours),
        lowHours: !!s.lowHours,
        courseStr: Array.isArray(s.courseNames) ? s.courseNames.slice(0, 2).join(' · ') : '',
        pct: Math.max(6, Math.min(100, Math.round((amt / maxAmt) * 100)))
      }
    })

    const rawCrs = Array.isArray(d.courses) ? d.courses : []
    const courses = rawCrs.map((c) => ({
      courseId: c.courseId,
      courseName: c.courseName || '课程',
      unitPriceText: fmtHours(c.unitPrice),
      lessonCount: Number(c.lessonCount || 0),
      hoursText: fmtHours(c.hours),
      studentCount: Number(c.studentCount || 0),
      amountText: fmtMoney(c.amount)
    }))

    const estAmt = Number(d.estimatedAmount || 0)
    this.setData({
      loading: false,
      error: '',
      months,
      activeMonthIdx,
      activeMonth,
      selectedDate: '',
      allDayGroups,
      displayDayGroups: allDayGroups,
      summary: {
        completedAmountText: fmtMoney(d.completedAmount),
        estimatedAmountText: fmtMoney(estAmt),
        hasEstimated: estAmt > 0,
        totalHoursText: fmtHours(d.totalHours),
        completedHoursText: fmtHours(d.completedHours),
        upcomingHoursText: fmtHours(d.upcomingHours),
        teachingDays: Number(d.teachingDays || 0),
        totalLessons: Number(d.totalLessons || 0),
        completedLessons: Number(d.completedLessons || 0),
        upcomingLessons: Number(d.upcomingLessons || 0),
        cancelledLessons: Number(d.cancelledLessons || 0),
        avgUnitPriceText: fmtHours(d.avgUnitPrice),
        attendanceRate: Math.round(Number(d.attendanceRate != null ? d.attendanceRate : 100)),
        lowHoursStudentCount: Number(d.lowHoursStudentCount || 0)
      },
      students,
      courses
    })
  }
})
