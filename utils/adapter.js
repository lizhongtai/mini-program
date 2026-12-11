// 数据适配层：把后端真实字段映射成原型模板使用的展示结构。
// 让 WXML 模板保持与原型一致，同时把「后端枚举（数字）」与「界面文案」的换算集中在这里。
//
// 后端枚举速查（src/TeacherHub.Api/Domain/Enums/Enums.cs）：
//   ScheduleStatus     1 已排课 / 2 进行中 / 3 已完成 / 4 已取消 / 5 已调课 / 6 已请假
//   AttendanceStatus   0 未签到 / 1 出勤 / 2 迟到 / 3 请假 / 4 缺勤
//   HomeworkStatus     0 草稿 / 1 已发布 / 2 已关闭
//   HomeworkStudentStatus 1 待完成 / 2 已提交 / 3 已批改
//   LeaveRequestStatus 1 待审批 / 2 已同意 / 3 已驳回 / 4 已撤销
//   ParentConfirmStatus 1 待处理 / 2 已同意 / 3 已退回
//   MessageType        1 系统 / 2 调课 / 3 作业 / 4 考勤 / 5 学习 / 6 请假 / 7 公告
//   UserType           3 老师 / 4 学生 / 5 家长
const pad = (n) => ((n < 10 ? '0' : '') + n)
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() + n)
  return x
}
const mondayOf = (d) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
/** 后端时间统一 UTC（带 Z）或本地字符串 → Date。兼容 iOS JSC 解析 */
function toLocal(v) {
  if (!v) return null
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v
  if (typeof v === 'number') {
    const d = new Date(v)
    return isNaN(d.getTime()) ? null : d
  }
  let s = String(v).trim()
  if (!s) return null
  // 截断超 3 位小数秒（如 .NET 返回的 7 位 ticks），避免老版 iOS JSC 解析失败
  s = s.replace(/(\.\d{3})\d+/, '$1')
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s)
  if (hasTz) {
    const d = new Date(s.replace(' ', 'T'))
    return isNaN(d.getTime()) ? null : d
  }
  // 无时区字符串在 iOS 上统一按 YYYY/MM/DD HH:mm:ss 本地解析
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/)
  if (m) {
    const d = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      m[4] ? Number(m[4]) : 0,
      m[5] ? Number(m[5]) : 0,
      m[6] ? Number(m[6]) : 0
    )
    return isNaN(d.getTime()) ? null : d
  }
  const d = new Date(s.replace(' ', 'T'))
  return isNaN(d.getTime()) ? null : d
}
const hhmm = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
const ymd = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
const ymdhm = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  return ymd(v) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}
const mdhm = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}
/** 月-日：档案里的历史记录用。年份是噪声 —— 学员档案看的是「最近发生了什么」 */
const md = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
/** 距今多久（审批只关心「这条压了多久」，绝对时间反而要心算） */
const agoText = (v) => {
  const d = toLocal(v)
  if (!d || isNaN(d.getTime())) return ''
  const m = Math.floor((Date.now() - d.getTime()) / 60000)
  if (m < 1) return '刚提交'
  if (m < 60) return '已等 ' + m + ' 分钟'
  const h = Math.floor(m / 60)
  if (h < 24) return '已等 ' + h + ' 小时'
  const day = Math.floor(h / 24)
  if (day < 30) return '已等 ' + day + ' 天'
  return '已等 ' + Math.floor(day / 30) + ' 个月'
}

/* ---------------- 枚举 → 文案 / 样式 ---------------- */
const SCHEDULE_STATUS = {
  1: { t: '待上课', c: '' },
  2: { t: '进行中', c: 'y' },
  3: { t: '已完成', c: 'g' },
  4: { t: '已取消', c: 'r' },
  5: { t: '已调课', c: '' },
  6: { t: '已请假', c: '' }
}
const ATTENDANCE_STATUS = { 0: '未签到', 1: '出勤', 2: '迟到', 3: '请假', 4: '缺勤' }
const HOMEWORK_STUDENT_STATUS = { 1: { t: '待完成', c: 'y' }, 2: { t: '已提交', c: '' }, 3: { t: '已批改', c: 'g' } }
const HOMEWORK_STATUS = { 0: { t: '草稿', c: '' }, 1: { t: '进行中', c: 'y' }, 2: { t: '已结束', c: 'g' } }
// c 必须是 sk-theme.wxss 里真实存在的 .sk-tag 变体（只有 r/g/b/y）：
// 之前待审批写的是 'o'，落到页面上就是一枚没有颜色的灰标签，最需要盯的状态反而最不显眼。
const LEAVE_STATUS = { 1: { t: '待审批', c: 'y' }, 2: { t: '已同意', c: 'g' }, 3: { t: '已驳回', c: 'r' }, 4: { t: '已撤销', c: '' } }
const CONFIRM_STATUS = { 1: '待处理', 2: '已同意', 3: '已退回' }
const MESSAGE_TYPE = { 1: 'sys', 2: 'lesson', 3: 'hw', 4: 'att', 5: 'study', 6: 'leave', 7: 'notice' }
const MESSAGE_TYPE_NAME = { 1: '系统', 2: '调课', 3: '作业', 4: '考勤', 5: '学习', 6: '请假', 7: '公告' }

function lessonCls(status) {
  const s = SCHEDULE_STATUS[status]
  return s ? s.c : ''
}
function lessonStatusText(status) {
  const s = SCHEDULE_STATUS[status]
  return s ? s.t : '待上课'
}

/* ---------------- 课次 ---------------- */
function toLesson(it) {
  it = it || {}
  const status = it.status
  const students = it.students || []
  const names = students.map((s) => s.realName || s.name).filter(Boolean)
  return {
    id: it.id,
    s: hhmm(it.startTime),
    e: hhmm(it.endTime),
    d: ymd(it.startTime),
    n: it.courseName || '课程',
    r: it.location || '教室待定',
    t: it.teacherName || '',
    p: (it.studentCount != null ? it.studentCount : students.length) + ' 名学生',
    names: names,
    signed: it.signedCount || 0,
    cnt: it.studentCount != null ? it.studentCount : students.length,
    raw: it,
    lb: lessonStatusText(status),
    cls: lessonCls(status),
    st: status
  }
}
function toLessons(list) { return (list || []).map(toLesson) }

/** 日历：两周日期格 + 每天课次角标数 */
function toCalendar(from, to, countMap) {
  const days = []
  let cur = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  const todayKey = iso(new Date())
  while (cur <= end) {
    const k = iso(cur)
    let cls = 'dd'
    if (k === todayKey) cls += ' today'
    days.push({ k, n: cur.getDate(), c: (countMap && countMap[k]) || 0, cls })
    cur = addDays(cur, 1)
  }
  return days
}

/** 日历接口返回 [{ date, dateLabel, schedules[] }] → 日期格 + 每天课次 */
function calendarOf(items) {
  const map = {}
  ;(items || []).forEach((g) => {
    const k = String(g.date).slice(0, 10)
    map[k] = g.schedules || []
  })
  return map
}

/* ---------------- 学员 ---------------- */
const IC_CYCLE = ['ic-sakura', 'ic-sky', 'ic-mint', 'ic-butter', 'ic-ube']
function toStudentCell(it, i) {
  it = it || {}
  const name = it.realName || it.name || '学员'
  const grade = it.grade || '在读'
  const left = it.remainingHours != null ? it.remainingHours : '—'
  return {
    id: it.id,
    name: name,
    sub: grade + ' · 剩余 ' + left + ' 课时',
    ic: IC_CYCLE[(i || 0) % IC_CYCLE.length]
  }
}

/** 学员详情 → 页面结构 */
function toStudentDetail(d) {
  d = d || {}
  // 档案格只写有值的项目：留空写成「—」的格子等于噪声，还会让人以为数据丢了
  const base = []
  const cell = (k, v) => { if (v) base.push({ k: k, v: v }) }
  cell('手机', d.mobile)
  cell('生日', d.birthday ? ymd(d.birthday) : '')
  cell('建档', d.createdTime ? ymd(d.createdTime) : '')
  cell('微信绑定', d.bound ? '已绑定' : '未绑定')
  return {
    id: d.id,
    name: d.realName || '学员',
    no: d.studentNo || '',
    active: d.status !== 0,
    // 年级 / 学校由封头标签承载，档案格不再重复一遍
    grade: d.grade || '',
    school: d.schoolName || '',
    remaining: d.remainingHours != null ? d.remainingHours : 0,
    initials: (d.realName || '学')[0],
    // 头像来自绑定微信用户（SYS_USER.AvatarUrl），为空或加载失败时前端回退首字
    avatar: d.avatarUrl || '',
    goal: d.learningGoal || '',
    note: d.remark || '',
    // 学号由封头的「档案编号」承载、剩余课时由 KPI 承载，这里不再重复一行
    base: base,
    // 课程行把「剩余课时」拆出来单独成数字：它是这一行唯一可执行的信号（要不要提醒续费），
    // 混在一句「科目 · 剩余 12 课时」里得通读一遍才知道。
    // 进度 = 已用 ÷ 总课时；未开课时账户（total=0）时不画条，只显示剩余。
    courses: (d.courses || []).map((c) => {
      const rem = c.remainingHours != null ? Number(c.remainingHours) : 0
      const total = c.totalHours != null ? Number(c.totalHours) : 0
      const used = c.usedHours != null ? Number(c.usedHours) : 0
      return {
        id: c.courseId,
        name: c.courseName || '课程',
        subject: c.subject || '未分科目',
        rem: rem,
        total: total,
        used: used,
        hasBar: total > 0,
        // 最小给 4% 的可见条宽：0% 时圆点悬在起点，看着像没加载出来
        pct: total > 0 ? Math.max(4, Math.min(100, Math.round((used / total) * 100))) : 0,
        low: rem <= 3
      }
    }),
    parents: (d.parents || []).map((p) => ({
      id: p.parentId,
      name: p.realName,
      rel: p.relation,
      mobile: p.mobile || '',
      main: !!p.isDefault,
      bound: !!p.wechatBound,
      note: p.remark || ''
    }))
  }
}

/* ---------------- 作业 ---------------- */
function toHomework(it, role) {
  it = it || {}
  // 学生/家长视角看的是「我这一份」的状态（myStatus），老师视角看整体进度
  let statusText, cls, done, total
  if (role === 'student' || role === 'parent') {
    const st = HOMEWORK_STUDENT_STATUS[it.myStatus || 1] || HOMEWORK_STUDENT_STATUS[1]
    statusText = st.t
    cls = st.c
    done = it.myStatus && it.myStatus > 1 ? 1 : 0
    total = 1
  } else {
    const st = HOMEWORK_STATUS[it.status] || HOMEWORK_STATUS[1]
    statusText = st.t
    cls = st.c
    done = it.submittedCount || 0
    total = it.studentCount || 0
  }
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0
  return {
    id: it.id,
    n: it.title || '作业',
    course: it.courseName || '课程',
    sub: (it.courseName || '课程') + ' · 截止 ' + (ymdhm(it.deadline) || '未设置'),
    dl: it.deadline ? mdhm(it.deadline) : '未设置',
    lb: statusText,
    cls: cls,
    pct: pct,
    done: done,
    total: total,
    myStatus: it.myStatus || 0,
    confirmStatus: it.myConfirmStatus || 0,
    score: it.score != null ? it.score : null,
    comment: it.comment || '',
    created: ymdhm(it.createdTime)
  }
}

/* ---------------- 消息 ---------------- */
function toMessage(it) {
  it = it || {}
  return {
    id: it.id,
    cat: MESSAGE_TYPE[it.type] || 'sys',
    typeName: MESSAGE_TYPE_NAME[it.type] || '通知',
    t: it.title || '通知',
    d: it.content || '',
    time: mdhm(it.createdTime),
    full: ymdhm(it.createdTime),
    u: it.isRead ? 0 : 1,
    relatedType: it.relatedType || 0,
    relatedId: it.relatedId || 0,
    raw: it
  }
}

/* ---------------- 公告 ---------------- */
function toNotice(it) {
  it = it || {}
  return {
    id: it.id,
    t: it.title || '公告',
    summary: it.summary || (it.content ? String(it.content).replace(/<[^>]+>/g, '').slice(0, 40) : ''),
    content: it.content || '',
    publisher: it.publisherName || '',
    role: it.publisherRoleName || '',
    audience: it.targetRoleText || '',
    top: !!it.isTop,
    time: mdhm(it.publishTime || it.createdTime),
    canDelete: !!it.canDelete
  }
}

/* ---------------- 家长确认单 ---------------- */
function toConfirm(it) {
  it = it || {}
  return {
    id: it.id,
    studentId: it.studentId,
    student: it.studentName || '',
    biz: it.bizTypeName || (it.bizType === 1 ? '作业完成' : '请假申请'),
    summary: it.summary || '',
    status: it.status,
    statusText: CONFIRM_STATUS[it.status] || '待处理',
    remark: it.resultRemark || '',
    time: mdhm(it.createdTime),
    handled: it.handledTime ? mdhm(it.handledTime) : '',
    raw: it
  }
}

/* ---------------- 请假记录 ---------------- */
function toLeave(it) {
  it = it || {}
  const st = LEAVE_STATUS[it.status] || LEAVE_STATUS[1]
  return {
    id: it.id,
    scheduleId: it.scheduleId,
    student: it.studentName || '',
    course: it.courseName || '课程',
    start: mdhm(it.scheduleStartTime),
    reason: it.reason || '',
    status: it.status,
    lb: st.t,
    cls: st.c,
    remark: it.approveRemark || '',
    time: mdhm(it.createdTime),
    // 待审批给「压了多久」，已处理给提交时间：同一个事实不在一张卡上写两遍
    wait: it.status === 1 ? agoText(it.createdTime) : ''
  }
}

/* ---------------- 考勤 ---------------- */
function toAttendanceStat(it) {
  it = it || {}
  const total = it.totalCount || 0
  return {
    studentId: it.studentId,
    name: it.studentName || '',
    total: total,
    present: it.presentCount || 0,
    late: it.lateCount || 0,
    leave: it.leaveCount || 0,
    absent: it.absentCount || 0,
    pct: total ? Math.round(((it.presentCount || 0) / total) * 100) : 0
  }
}
function attendanceText(code) { return ATTENDANCE_STATUS[code] != null ? ATTENDANCE_STATUS[code] : '未签到' }

/* ---------------- 学习记录（反馈 / 课次备注） ---------------- */
function toStudy(it) {
  it = it || {}
  return {
    id: it.id,
    studentId: it.studentId,
    student: it.studentName || '',
    teacher: it.teacherName || '',
    course: it.courseName || '',
    scheduleId: it.scheduleId,
    summary: it.summary || '',
    performance: it.performance || '',
    weakness: it.weakness || '',
    plan: it.nextPlan || '',
    rating: it.rating || 0,
    tags: (it.tags || []).map((t) => ({ id: t.id, name: t.name, type: t.type })),
    time: ymdhm(it.createdTime),
    day: ymd(it.createdTime),
    hm: hhmm(it.createdTime)
  }
}

/* ---------------- 首页仪表盘 → 页面结构 ---------------- */
/** 老师首页：/api/teacher/dashboard */
function teacherHome(d) {
  d = d || {}
  const sch = d.todaySchedules || []
  const next = d.nextSchedule ? toLesson(d.nextSchedule) : (sch.length ? toLesson(sch[0]) : null)
  return {
    stats: [
      { k: '今日课次', v: d.todayCourseCount || 0, ic: 'ic-ube' },
      { k: '待点名', v: d.pendingAttendanceCount || 0, ic: 'ic-butter' },
      { k: '待批改', v: d.pendingHomeworkCount || 0, ic: 'ic-sakura' },
      { k: '待审批', v: d.pendingLeaveCount || 0, ic: 'ic-mint' }
    ],
    next: next,
    lessons: toLessons(sch)
  }
}

/** 学生首页：/api/student/dashboard */
function studentHome(d) {
  d = d || {}
  const p = d.progress || {}
  return {
    stats: [
      { k: '剩余课时', v: p.remainingHours != null ? p.remainingHours : 0, ic: 'ic-ube' },
      { k: '待完成作业', v: d.pendingHomeworkCount || 0, ic: 'ic-butter' },
      { k: '出勤率', v: (p.attendanceRate || 0) + '%', ic: 'ic-mint' },
      { k: '作业完成率', v: (p.homeworkCompletionRate || 0) + '%', ic: 'ic-sakura' }
    ],
    lessons: toLessons(d.recentSchedules || []),
    next: d.nextSchedule ? toLesson(d.nextSchedule) : null,
    todos: (d.todos || []).map((t) => ({
      type: t.type, t: t.title, sub: t.desc || '', level: t.level,
      entry: t.entry || '', relatedId: t.relatedId
    })),
    homeworks: (d.homeworks || []).map((h) => toHomework({ ...h, myStatus: h.status }, 'student')),
    progress: {
      total: p.totalHours || 0,
      used: p.usedHours || 0,
      left: p.remainingHours || 0,
      rate: p.attendanceRate || 0,
      hwRate: p.homeworkCompletionRate || 0,
      avg: p.averageScore || 0,
      mastered: p.knowledgeMastered || 0,
      learning: p.knowledgeLearning || 0,
      improve: p.knowledgeNeedImprove || 0
    },
    lessonNote: d.lessonNote ? toStudy(Object.assign({}, d.lessonNote, { tags: [] })) : null,
    notices: (d.notices || []).map((n) => ({ id: n.id, t: n.title, time: mdhm(n.publishTime), u: n.isRead ? 0 : 1 }))
  }
}

/** 家长首页：/api/parent/dashboard（继承学生首页字段） */
function parentHome(d) {
  d = d || {}
  const base = studentHome(d)
  return Object.assign(base, {
    children: (d.children || []).map((c) => ({
      id: c.studentId, name: c.realName, grade: c.grade || '', rel: c.relation || '',
      hours: c.remainingHours != null ? c.remainingHours : 0,
      cur: c.studentId === d.currentChildId
    })),
    childId: d.currentChildId || 0,
    feedback: d.feedback ? {
      course: d.feedback.courseName || '',
      teacher: d.feedback.teacherName || '',
      time: ymdhm(d.feedback.classTime),
      rating: d.feedback.rating || 0,
      performance: d.feedback.performance || '',
      weakness: d.feedback.weakness || '',
      plan: d.feedback.nextPlan || ''
    } : null
  })
}

module.exports = {
  pad, iso, addDays, mondayOf,
  toLocal, hhmm, ymd, md, ymdhm, mdhm,
  toLesson, toLessons, lessonCls, lessonStatusText, toCalendar, calendarOf,
  toStudentCell, toStudentDetail,
  toHomework, toMessage, toNotice, toConfirm, toLeave,
  toAttendanceStat, attendanceText, toStudy,
  teacherHome, studentHome, parentHome,
  SCHEDULE_STATUS, ATTENDANCE_STATUS, HOMEWORK_STUDENT_STATUS, LEAVE_STATUS,
  MESSAGE_TYPE, MESSAGE_TYPE_NAME
}
