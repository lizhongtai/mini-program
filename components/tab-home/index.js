const ARTISAN_SEALS = [
  { c1: '春', c2: '风', c3: '化', c4: '雨', quote: '每一句耐心点拨，都在悄悄发芽' },
  { c1: '桃', c2: '李', c3: '芬', c4: '芳', quote: '愿今日课堂从容生动，师生皆有收获' },
  { c1: '笃', c2: '行', c3: '致', c4: '远', quote: '把节奏握在手里，好课自有回响' },
  { c1: '静', c2: '待', c3: '花', c4: '开', quote: '慢一点也没关系，成长从来不赶路' },
  { c1: '温', c2: '故', c3: '知', c4: '新', quote: '复习是最温柔的巩固，每一步都算数' },
  { c1: '匠', c2: '心', c3: '育', c4: '人', quote: '以灯传灯，心灯不灭，祝今日顺心' }
]

const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const badge = require('../../utils/badge')
const weather = require('../../utils/weather')
const A = require('../../utils/adapter')
const { dashboard, schedule, attendance, message, homework, student, auth, parent } = require('../../utils/api')
const drawQrcode = require('../../utils/weapp.qrcode.min.js')
const qrfit = require('../../utils/qrfit')
const theme = require('../../utils/theme')
const { getRole, setRole, roleFromMe, getCurrentTenantId, getActiveChildId, setActiveChildId, switchTenantAndApply } = require('../../utils/role')

/**
 * 首页 —— 全部数据来自后端，按角色分派：
 *   老师 /api/teacher/dashboard + /api/schedules/today（后者带学员名单）
 *   学生 /api/student/dashboard
 *   家长 /api/parent/dashboard?studentId=（带 children 名单）
 * 通知横滑卡取 /api/messages 最新的 3 条。
 * 任何一端拉不到数据都显示空态，不再回退演示数据（避免真假混排）。
 */

const PALETTE = [
  { bar: 'var(--red)', tagCls: 'r', color: 'var(--red)', bg: 'var(--sk-red-face)', ink: 'var(--sk-red-text)', ch: '审' },
  { bar: 'var(--green)', tagCls: 'g', color: 'var(--green)', bg: 'var(--sk-green-face)', ink: 'var(--sk-green-text)', ch: '业' },
  { bar: 'var(--blue)', tagCls: 'b', color: 'var(--blue)', bg: 'var(--sk-blue-face)', ink: 'var(--sk-blue-text)', ch: '批' },
  { bar: 'var(--sk-yellow-text-2)', tagCls: 'y', color: 'var(--sk-yellow-text-2)', bg: 'var(--sk-yellow-face)', ink: 'var(--sk-yellow-text)', ch: '系' }
]

/** 消息类型（数字枚举）→ 邮票字 + 类型名 + 印泥色，与 utils/adapter 的 MESSAGE_TYPE 对齐 */
const MSG_ICON = {
  sys: { ch: '系', lbl: '系统', bg: 'var(--sk-blue-face)', ink: 'var(--sk-blue-text)' },
  lesson: { ch: '调', lbl: '调课', bg: 'var(--sk-yellow-face)', ink: 'var(--sk-yellow-text)' },
  hw: { ch: '业', lbl: '作业', bg: 'var(--sk-yellow-face)', ink: 'var(--sk-yellow-text)' },
  att: { ch: '勤', lbl: '考勤', bg: 'var(--sk-green-face)', ink: 'var(--sk-green-text)' },
  study: { ch: '学', lbl: '学习', bg: 'var(--sk-green-face)', ink: 'var(--sk-green-text)' },
  leave: { ch: '审', lbl: '请假', bg: 'var(--sk-red-face)', ink: 'var(--sk-red-text)' },
  notice: { ch: '告', lbl: '公告', bg: 'var(--sk-blue-face)', ink: 'var(--sk-blue-text)' }
}

function userInfo() {
  try {
    return wx.getStorageSync('user_info') || {}
  } catch (e) {
    return {}
  }
}

/** 本地日期键 YYYY-MM-DD */
function dayKey(v) {
  const d = A.toLocal(v)
  if (!d) return ''
  return A.ymd(d)
}

/** 今日日期键 */
function todayKey() {
  return A.iso(new Date())
}

/**
 * 真实课次 → 叠卡视图模型（槽位与原型一致，只换内容）
 * @param {Array} lessons adapter.toLesson 后的课次
 * @param {string} role  teacher | student | parent
 */
function cardsFromLessons(lessons, role) {
  const arr = lessons || []
  if (!arr.length) return []
  return arr.map((l, i) => {
    const c = PALETTE[i % PALETTE.length]
    const raw = l.raw || {}
    const started = l.st === 2 || /进行/.test(l.lb || '')
    const cnt = l.cnt || 0
    const signed = l.signed || 0
    // 老师看学员名，学生/家长看任课老师
    const who = role === 'teacher'
      ? (l.names || []).slice(0, 2)
      : (l.t ? [l.t] : [])
    // 与结束时间的真实差值（分钟）；负数 = 已过结束时间但状态仍停在「进行中」
    const rests = raw.endTime
      ? Math.round((A.toLocal(raw.endTime) - Date.now()) / 60000)
      : 0

    // 分钟 → 文案：≥60 用小时（整点不带小数），否则分钟
    const unit = (min) => {
      if (min >= 60) return { em: String(Math.round((min / 60) * 10) / 10), post: ' 小时' }
      return { em: String(min), post: ' 分钟' }
    }
    // 距开课的差值（分钟）：与 rests 同一算法，只把端点从结束换成开始
    const untilStart = raw.startTime
      ? Math.round((A.toLocal(raw.startTime) - Date.now()) / 60000)
      : 0

    let bigPre = ''
    let bigEm = ''
    let bigPost = ''
    if (started) {
      if (rests > 0) {
        const u = unit(rests)
        bigPre = '还剩 '
        bigEm = u.em
        bigPost = u.post
      } else if (raw.endTime) {
        // 已过结束时间但还没点「结束上课」——原代码 Math.max(1,…) 会错报「还剩 1 分钟」
        const u = unit(Math.max(1, -rests))
        bigPre = '已超时 '
        bigEm = u.em
        bigPost = u.post
      } else {
        bigPre = '还剩 '
        bigEm = '—'
        bigPost = ' 分钟'
      }
    } else if (l.st === 3) {
      bigPre = '已结束 · '
      bigEm = l.e || '--:--'
      bigPost = ''
    } else if (l.st === 4 || l.st === 5 || l.st === 6) {
      // 已请假/已调课：保留一条清晰主读数，避免主区大面积空白
      bigPre = (l.lb || '已变更') + ' · '
      bigEm = l.s || '--:--'
      bigPost = ''
    } else if (untilStart > 0) {
      // 待上课：绝对时刻书口已经写了，这里只给「还要等多久」
      const u = unit(untilStart)
      bigPre = '还有 '
      bigEm = u.em
      bigPost = u.post + '后开课'
    } else {
      // 时间已过但服务端状态还停在「待上课」——不编一个假的倒计时，如实说应已开课
      bigPre = '应已开课 · '
      bigEm = l.s || '--:--'
      bigPost = ''
    }

    // 书口第二行的人名与圆章头像：老师看学员，学生/家长看任课老师
    const namesArr = Array.isArray(l.names) ? l.names : []
    const avList = role === 'teacher'
      ? namesArr.slice(0, 3).map((nm) => ({ ch: String(nm || '?').slice(0, 1), name: nm }))
      : (l.t ? [{ ch: String(l.t).slice(0, 1), name: l.t }] : [])
    const whoStr = who.length
      ? (role === 'teacher' ? who.join(' · ') : '任课 · ' + who.join(' · ')) +
        (role === 'teacher' && cnt > who.length ? ' 等' : '')
      : (role === 'teacher' ? '学员待定' : '任课待定')

    const acts = role === 'teacher'
      ? (l.st === 3
        ? [{ text: '课后反馈', solid: true }, { text: '留作业' }]
        : (started
          ? [{ text: '扫码签到', solid: true }, { text: '结束上课' }]
          : ((l.st === 4 || l.st === 5 || l.st === 6)
            ? [{ text: '查看课次', solid: true }]
            : [{ text: '开始上课', solid: true }, { text: '取消排课' }])))
      : [{ text: '查看课次', solid: true }, { text: '请假申请' }]

    // 签到格：一格一人（8 格封顶），填充只按整格取 —— 半格是假刻度
    const cells = cnt ? Math.min(cnt, 8) : 0
    const onCells = cells ? Math.min(cells, Math.round((signed / cnt) * cells)) : 0

    return {
      id: 'r' + l.id,
      lessonId: l.id,
      courseId: raw.courseId || l.courseId || '',
      endTimeText: l.e || '',
      barColor: c.bar,
      tagClass: c.tagCls,
      lessonSt: l.st,
      tagText: l.lb || '待上课',
      no: (i + 1 < 10 ? '0' + (i + 1) : i + 1) + ' / ' + (arr.length < 10 ? '0' + arr.length : arr.length),
      bPre: bigPre,
      bEm: bigEm,
      bEmCls: started ? '' : (c.tagCls === 'y' ? '' : c.tagCls),
      bPost: bigPost,
      meta: (l.r || '教室待定') + (cnt ? ' · ' + cnt + ' 人' : ''),
      progCells: cells,
      progW: cells ? (onCells / cells) * 100 : 0,
      progColor: c.color,
      progLabel: cnt ? signed + ' / ' + cnt : '',
      signed,
      studentCount: cnt,
      date: l.date || A.ymd(raw.startTime),
      acts,
      time: l.s || '--:--',
      timeColor: c.color,
      name: l.n,
      avList,
      sub: whoStr
    }
  })
}

/** 消息 → 信箱横滑卡（邮票字 + 类型名 + 时间戳） */
function notisFromMessages(items) {
  return (items || []).slice(0, 3).map((it) => {
    const m = A.toMessage(it)
    const ic = MSG_ICON[m.cat] || MSG_ICON.sys
    return {
      id: 'm' + m.id,
      av: ic.ch,
      kind: ic.lbl,
      bg: ic.bg,
      color: ic.ink,
      title: m.t,
      time: m.time,
      body: m.d
    }
  })
}

/* ═════════ 票根存折 / 两行问候语 的视图模型 ═════════ */

/** 起始时间的毫秒值（后端给 UTC，必须经 toLocal 回到本地时区） */
function startMs(v) {
  const d = A.toLocal(v)
  return d ? d.getTime() : 0
}

/** 非今天的课次给一个日期前缀：明天 / 后天 / 周X（纯本地日期差，不碰时区） */
function dayTag(ymd) {
  if (!ymd) return ''
  const p = String(ymd).split('-')
  if (p.length !== 3) return ''
  const target = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]))
  if (isNaN(target.getTime())) return ''
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((target - today) / 86400000)
  if (diff <= 0) return ''
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  return '周' + '日一二三四五六'[target.getDay()]
}

/**
 * 「正」字计数：一笔 = 一个。三张票永远都画这一行 —— 行高由 CSS 钉死，
 * 有没有内容都不塌，编号行才会落在同一条基线上。
 *   0        → 一道短横（zero）
 *   1~8      → 对应笔数，红笔标「正在进行」的那几笔
 *   >8       → 八笔 + 省略点（more）—— 不画第九笔，数量也不再靠笔画冒充
 *   0.5 这类 → 整笔向下取整，末尾补一笔半高的（mark 2）
 *   未加载（n 缺省）→ 三者皆空，只留高度
 */
function tallyOf(n, red) {
  const out = { marks: [], zero: 0, more: 0 }
  if (n === undefined || n === null || n === '') return out
  const raw = Number(n)
  if (!isFinite(raw) || raw < 0) return out
  if (raw === 0) {
    out.zero = 1
    return out
  }
  const whole = Math.floor(raw)
  const half = raw !== whole
  const hot = Math.min(Math.max(Number(red) || 0, 0), Math.min(whole, 8))
  if (whole > 8) {
    for (let i = 0; i < 8; i++) out.marks.push(i >= 8 - hot ? 'd' : '')
    out.more = 1
    return out
  }
  for (let i = 0; i < whole; i++) out.marks.push(i >= whole - hot ? 'd' : '')
  if (half) out.marks.push('h')
  return out
}

/** 票根编号：同一本存折每天从 01 开始编 */
function ticketNo(i) {
  const d = new Date()
  const mm = String(d.getMonth() + 1)
  const dd = String(d.getDate())
  const seq = i < 9 ? '0' + (i + 1) : String(i + 1)
  return 'No.' + mm + dd + '-' + seq
}

/** 一张票根 = 一个读数 + 一个入口 */
function ticket(o) {
  const tl = tallyOf(o.n, o.red)
  return {
    k: o.k,
    v: String(o.v),
    u: o.u || '',
    c: o.c,
    tl: tl.marks,
    tlZero: tl.zero,
    tlMore: tl.more,
    no: ticketNo(o.i),
    badge: o.badge || '',
    act: o.act
  }
}

/** 未读通知票（refreshUnread 单独重算这一张） */
function unreadTicket(v) {
  return ticket({ i: 2, k: '未读通知', v: v, u: '条', c: 'var(--blue)', n: v, act: 'notice' })
}

/**
 * 问候语下面两行的数据来源：
 *   第一行 = 正在上 / 下节课（粗体课名 + 时间教室），第三行 = 今天 + 日期戳 + 共几节 · 已上完几节
 * @param {Array} today 今日课次（已排除已取消）
 * @param {Array} all   更早/更晚的课次（学生、家长拿得到未来课次；老师接口只到今天就传 today）
 */
function lessonLines(today, all, role) {
  const list = today || []
  const now = Date.now()
  const isTeacher = !role || role === 'teacher'
  const done = list.filter((l) => l.st === 3).length
  const live = list.filter((l) => l.st === 2)[0]
  const out = {
    nextPre: '下节课：',
    nextName: '',
    nextTime: '',
    liveBadge: '',
    liveCount: 0,
    // 「今天」不再拼进这句：问候语那行把它与日期戳、这句分成三段（home.wxml）
    dayLine: list.length + ' 节课 · 已上完 ' + done + ' 节'
  }
  if (live) {
    out.nextPre = '正在上：'
    out.nextName = live.n
    out.nextTime = live.s + ' · ' + (live.r || '教室待定')
    out.liveBadge = '在 上'
    out.liveCount = list.filter((l) => l.st === 2).length
    return out
  }
  out.liveCount = 0
  const open = list.filter((l) => l.st === 1 || l.st === 5)
  const soon = open.filter((l) => startMs((l.raw || {}).startTime) >= now)[0]
  if (!isTeacher) {
    // 学生/家长端不展示教师专属的「待结课」：
    // 若已到上课时间且未过下课时间，提示「上课中」；若已过下课时间则顺延到下一节未开始的课
    const ongoing = open.find((l) => {
      const st = startMs((l.raw || {}).startTime)
      const ed = startMs((l.raw || {}).endTime)
      return st > 0 && st <= now && (!ed || ed > now)
    })
    if (ongoing) {
      out.nextPre = '上课中：'
      out.nextName = ongoing.n
      out.nextTime = ongoing.s + ' · ' + (ongoing.r || '教室待定')
      out.liveBadge = '在 上'
      return out
    }
    if (soon) {
      out.nextName = soon.n
      out.nextTime = soon.s + ' · ' + (soon.r || '教室待定')
      return out
    }
  } else {
    const pick = soon || open[0]
    if (pick) {
      // 教师端已过点却还没结课：如实写「待结课」，不冒充下节课
      if (!soon) out.nextPre = '待结课：'
      out.nextName = pick.n
      out.nextTime = pick.s + ' · ' + (pick.r || '教室待定')
      return out
    }
  }
  const fut = (all || [])
    .filter((l) => l.st !== 3 && l.st !== 4 && startMs((l.raw || {}).startTime) > now)
    .sort((a, b) => startMs((a.raw || {}).startTime) - startMs((b.raw || {}).startTime))[0]
  if (fut) {
    const tag = dayTag(fut.d)
    out.nextName = fut.n
    out.nextTime = (tag ? tag + ' ' : '') + fut.s + ' · ' + (fut.r || '教室待定')
    return out
  }
  out.nextPre = list.length ? '今天的课：' : '今天'
  out.nextName = list.length ? '都上完了' : '没有排课'
  return out
}

/** 城市名三字及以上就换紧凑字号（见 home.wxss 的 --tight）：地级市两字占多数，
    三字的（哈尔滨/石家庄）按 22px 会吞掉半条 AI 栏，收到 15px 后 375pt 上仍留 6.4px 白。 */
function isCityLong(name) {
  return String(name || '').replace(/\s/g, '').length >= 3
}

/** 三张票根的「读不到」形态：数字位写 — ，不画笔画、不给章 */
function blindTickets(midLabel) {
  return [
    ticket({ i: 0, k: '今日课次', v: '—', c: 'var(--red)', act: 'schedule' }),
    ticket({ i: 1, k: midLabel, v: '—', c: 'var(--sk-yellow-text-2)', act: 'homework' }),
    ticket({ i: 2, k: '未读通知', v: '—', c: 'var(--blue)', act: 'notice' })
  ]
}

/** 待办行：勾由数据决定（该件清零 = 已办），不是可点的复选框 */
function todoRow(id, txt, tm, done, act) {
  return { id: id, txt: txt, tm: tm || '', done: !!done, act: act }
}

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  data: {
    topPad: 100,
    veilH: 100,
    bottomPad: 80,
    mode: 'day',
    dayPhaseIcon: '/assets/weather/sun.png',
    timeStampText: '午安',
    calDay: '01',
    calMonthLabel: '1月',
    greet: '早上好',
    teacherName: '老师',
    greetSub: '',
    greetVerse: '愿今天的每一节课，都从容又生动',
    greetLive: false,
    sealIdx: 0,
    seal: ARTISAN_SEALS[0],
    sealPop: false,
    meterDone: 0,
    meterTotal: 0,
    meterPct: 0,
    meterState: '今日无课',
    // 问候语下两行：① 下节课 ② 今天几节 · 已上完几节
    nextPre: '下节课：',
    nextName: '',
    nextTime: '',
    // 导航左上角的城：城市名（地级市，取不到落苏州）+ 右上况 + 右下温
    weatherCity: '苏州',
    weatherText: '',
    weatherTemp: '',
    weatherKind: 'sunny',
    cityLong: false,
    dateMain: '',
    dateWeek: '',
    unread: 0,
    role: 'student',
    roleName: '老师',
    pagePaused: false,
    stats: [
      { k: '今日课次', v: '—', u: '节', c: 'var(--red)', tl: [], tlZero: true, tlMore: false, act: 'schedule' },
      { k: '待批改', v: '—', u: '份', c: 'var(--sk-yellow-text-2)', tl: [], tlZero: true, tlMore: false, act: 'homework' },
      { k: '未读消息', v: '—', u: '条', c: 'var(--blue)', tl: [], tlZero: true, tlMore: false, act: 'notice' }
    ],
    cards: [],
    notes: [],
    todos: [],
    notis: [],
    // 搜索浮层
    searchOn: false,
    searchKey: '',
    searchGroups: [],
    searching: false,
    // 空/错：初始 true 走「加载中」空态，避免先渲染一个空叠卡
    cardsEmpty: true,
    cardsLoading: true,
    loadError: '',
    // 诊断面板（storage.sk_debug = true 打开）：手势是否进得来，一眼可见
    debug: false,
    lessonQr: null,
    lessonQrImg: '',
    lessonQrSize: 196,
    lessonQrBusy: false,
    lampShow: false,
    cxShow: false,
    cxSaving: false,
    cxLessonId: null,
    cxCourse: '',
    cxWhen: '',
    cxCnt: 0,
    cxReason: '',
    diagText: '',
    // 多机构切换
    myTenants: [],
    currentTenantId: 0,
    currentTenantName: '',
    canSwitchTenant: false,
    isSuperAdmin: false,
    tenantPickerOpen: false,
    tenantsLoading: false,
    tenantSwitching: false,
    switchingTenantId: 0
  },

  observers: {
    'searchOn, tenantPickerOpen'(s, t) {
      this.triggerEvent('lockscroll', { locked: !!(s || t) })
    }
  },

  lifetimes: {
    attached() {
      this._hwBadge = null
      this._unreadReady = false
      if (typeof this.onTabLoad === 'function') this.onTabLoad()
    },
    detached() {
      if (typeof this.stopLessonQrTimers === 'function') this.stopLessonQrTimers()
      if (typeof this.onTabUnload === 'function') this.onTabUnload()
    }
  },

  methods: {
    getTabBar() {
      return tabNav.getTabBar()
    },

    onTabLoad() {
      // 无条件先建缓存：登录守卫可能提前 return，缺了它 loadTeacher 会抛
      // 「Cannot set properties of undefined (setting 'lessons')」并把已渲染的数据覆盖成空态
      this._searchCache = { lessons: [], homeworks: [], students: [] }
      const m = sk.metrics()
      const u = userInfo()
      const cached = getRole() || 'student'
      let debug = false
      try { debug = !!wx.getStorageSync('sk_debug') } catch (e) { debug = false }
      // 登录态守卫：没有令牌就别停在首页空着，直接回登录页
      let token = ''
      try { token = wx.getStorageSync('access_token') || '' } catch (e) { token = '' }
      if (!token) {
        wx.reLaunch({ url: '/pages/auth/login/login' })
        return
      }
      this.setData({
        topPad: m.topPad,
        veilH: m.topPad,
        bottomPad: m.bottomPad,
        role: cached,
        debug,
        teacherName: u.nickname || u.realName || '老师'
      })
    },

    /** 实时天气：城市 / 天况 / 温度三段分开放（城市占两行高，天况压右上、温度压右下）。
        城市名只认地级市（后端从心知 path 二级取），空就落苏州 —— 条上不出现县级市。
        失败也保留苏州 + 破折号：导航条里不塞「天气暂不可用」这种整句。 */
    loadWeather(e) {
      const force = !!(e && e.type === 'tap')
      if (force) haptic.light()
      weather.fetchNow(force).then((r) => {
        if (r && r.ok) {
          const city = r.city || '苏州'
          this.setData({
            weatherCity: city,
            weatherText: r.text || '—',
            weatherTemp: r.temp && r.temp !== '--' ? r.temp + '°' : '—',
            weatherKind: r.kind || 'sunny',
            cityLong: isCityLong(city)
          })
          if (force) wx.showToast({ title: '天气已更新', icon: 'none' })
        } else {
          this.setData({ weatherCity: '苏州', weatherText: '—', weatherTemp: '—', cityLong: false })
          console.warn('[home] 天气不可用', r)
        }
      }).catch((e2) => {
        this.setData({ weatherCity: '苏州', weatherText: '—', weatherTemp: '—', cityLong: false })
        console.warn('[home] 天气异常', e2 && e2.message)
      })
    },

    onTabShow() {
      this._alive = true
      if (this.data.pagePaused) this.setData({ pagePaused: false })
      sk.syncTab(this, 0)
      badge.apply(this)   // 角标常驻：从全局共享态回填本页 tab-bar 实例
      this.loadWeather()   // 实时天气（30 分钟缓存，失败降级不阻塞）
      this.refreshChrome()
      this.syncTabBadges()
      this.watchCelestial()
      // 兜底：任何路径下缓存都必须存在（loadTeacher 会写 lessons）
      if (!this._searchCache) this._searchCache = { lessons: [], homeworks: [], students: [] }
      // 防卡死兜底：回到首页时强制解除叠卡的 busy（哪怕组件内部有异常路径漏解锁）
      setTimeout(() => {
        if (!this._alive) return
        const deck = this.selectComponent && this.selectComponent('#homeDeck')
        if (deck && deck.data && deck.data.busy) deck.setBusy(false)
      }, 0)
      const now = Date.now()
      const curRole = getRole() || 'student'
      const roleChanged = curRole !== this.data.role
      const curTenantId = getCurrentTenantId()
      const tenantChanged = !!curTenantId && !!this._lastTenantId && curTenantId !== this._lastTenantId
      if (curTenantId) this._lastTenantId = curTenantId
      const curChildId = curRole === 'parent' ? getActiveChildId() : 0
      const childChanged = curRole === 'parent' && !!curChildId && curChildId !== this._lastChildId
      if (roleChanged || childChanged || tenantChanged) {
        this._prefetchedAt = 0
        this._searchCache = { lessons: [], homeworks: [], students: [] }
      }
      if (roleChanged || childChanged || tenantChanged || this._dirty || !this._lastLoadedAt || now - this._lastLoadedAt > 20000) {
        this._dirty = false
        this.loadAll()
      }
      if (tenantChanged || !this._tenantsLoadedAt || now - this._tenantsLoadedAt > 60000) {
        this.loadTenants()
      }
      this.refreshUnread()
    },

    onTabHide() {
      this.stopWatchCelestial()
      if (!this.data.pagePaused) this.setData({ pagePaused: true })
    },

    onTabUnload() {
      this._alive = false
      this.stopWatchCelestial()
      clearTimeout(this._searchTimer)
    },

    /** 每分钟核对天体时段：停留跨过日出/日落时图标自动切换（仅 mode 变化才 setData） */
    watchCelestial() {
      if (this._celestialTimer) return
      this._celestialTimer = setInterval(() => {
        const m = sk.celestialMode(new Date())
        if (m !== this.data.mode) this.setData({ mode: m })
      }, 60 * 1000)
    },
    stopWatchCelestial() {
      if (this._celestialTimer) {
        clearInterval(this._celestialTimer)
        this._celestialTimer = null
      }
    },

    onTabPullDownRefresh() {
      this.loadAll().finally(() => wx.stopPullDownRefresh())
    },

    /* 与时间相关的头部信息 */
    refreshChrome() {
      const now = new Date()
      const h = now.getHours()
      const u = userInfo()
      const name = u.nickname || u.realName || '老师'
      const dp = sk.dateParts(now)
      const r = this.data.role || getRole() || 'teacher'
      const verse = r === 'teacher'
        ? (h < 9 ? '晨光正好，泡杯热茶开启今天的课堂吧'
          : (h < 12 ? '上午精力充沛，愿每一节课都从容生动'
            : (h < 14 ? '午间小憩片刻，下午的课更有节奏'
              : (h < 18 ? '午后好时光，每一份批注都在悄悄发芽'
                : (h < 22 ? '灯火可亲，整理完今日反馈早点休息' : '夜深了，辛苦一天，注意早点歇息')))))
        : (h < 12 ? '新的一天，带着好奇心去发现新知识吧'
          : (h < 18 ? '午后专注一刻，点滴积累都会发光' : '晚上好，回顾一下今天的收获再安心休息'))
      const dayNum = String(now.getDate()).padStart(2, '0')
      const monthLabel = (now.getMonth() + 1) + '月'
      const monthTag = monthLabel + ' · ' + (dp.week || '')
      const phaseIcon = (h >= 5 && h < 9)
        ? '/assets/weather/sunrise.png'
        : ((h >= 9 && h < 18) ? '/assets/weather/sun.png' : '/assets/weather/moon.png')
      const stamp = h < 5 ? '夜读'
        : (h < 9 ? '晨曦'
          : (h < 12 ? '清昼'
            : (h < 14 ? '午安'
              : (h < 18 ? '晴午'
                : (h < 22 ? '向晚' : '夜读')))))
      this.setData({
        mode: sk.celestialMode(now),
        dayPhaseIcon: phaseIcon,
        timeStampText: stamp,
        greet: sk.greeting(now),
        teacherName: name,
        greetVerse: verse,
        sealIdx: now.getDate() % ARTISAN_SEALS.length,
        seal: ARTISAN_SEALS[now.getDate() % ARTISAN_SEALS.length],
        dateMain: dp.main,
        dateWeek: dp.week,
        calDay: dayNum,
        calMonthLabel: monthLabel,
        calMonthWeek: monthTag
      })
    },

    /** 服务端角色优先（本地缓存可能是上一次登录残留） */
    async resolveRole() {
      try {
        const me = await auth.me()
        if (me) {
          const isSuper = Number(me.userType) === 1 || (me.roles || []).some((x) => String(x || '').toUpperCase() === 'SUPER_ADMIN')
          const patch = {}
          if (me.tenantName && me.tenantName !== this.data.currentTenantName) patch.currentTenantName = me.tenantName
          if (me.tenantId) {
            patch.currentTenantId = Number(me.tenantId)
            this._lastTenantId = Number(me.tenantId)
          }
          if (isSuper !== this.data.isSuperAdmin) {
            patch.isSuperAdmin = isSuper
            patch.canSwitchTenant = isSuper || (this.data.myTenants || []).length >= 2
          }
          if (Object.keys(patch).length) this.setData(patch)
        }
        const r = roleFromMe(me)
        if (r) {
          if (r !== getRole()) setRole(r)
          return r
        }
      } catch (e) {}
      return getRole() || 'student'
    },

    /** 加载当前账号名下所有可切换的所属机构 */
    loadTenants(showSkel) {
      this._tenantsLoadedAt = Date.now()
      if (showSkel && !this.data.tenantsLoading) {
        this.setData({ tenantsLoading: true })
      }
      return auth.myTenants().then((res) => {
        if (!this._alive) return
        const raw = Array.isArray(res) ? res : ((res && res.items) || [])
        const list = raw.map((it) => {
          const nm = it.tenantName || '未命名机构'
          return {
            tenantId: Number(it.tenantId),
            tenantCode: it.tenantCode || '',
            tenantName: nm,
            initial: String(nm).slice(0, 1),
            isCurrent: !!it.isCurrent,
            userType: it.userType,
            roleLabel: it.userTypeName || '成员'
          }
        })
        const cur = list.find((x) => x.isCurrent) || list[0] || null
        const canSwitch = list.length >= 2 || !!this.data.isSuperAdmin
        const patch = {
          myTenants: list,
          canSwitchTenant: canSwitch,
          tenantsLoading: false
        }
        if (cur) {
          patch.currentTenantId = cur.tenantId
          patch.currentTenantName = cur.tenantName
          this._lastTenantId = cur.tenantId
        }
        this.setData(patch)
      }).catch(() => {
        if (this._alive && this.data.tenantsLoading) {
          this.setData({ tenantsLoading: false })
        }
      })
    },

    openTenantPicker() {
      haptic.light()
      const list = this.data.myTenants || []
      if (this._tenantsLoadedAt && list.length <= 1 && !this.data.canSwitchTenant) {
        wx.showToast({ title: '当前账号仅归属一个机构', icon: 'none' })
        return
      }
      const needSkel = !list.length
      this.setData({ tenantPickerOpen: true, tenantsLoading: needSkel })
      this.loadTenants(needSkel)
    },

    closeTenantPicker() {
      if (this.data.tenantSwitching) return
      this.setData({ tenantPickerOpen: false })
    },

    async onSelectTenant(e) {
      if (this.data.tenantSwitching) return
      const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
      const targetId = Number(ds.id)
      const targetName = ds.name || '目标机构'
      if (!targetId) return
      if (targetId === Number(this.data.currentTenantId)) {
        this.setData({ tenantPickerOpen: false })
        return
      }
      haptic.light()
      this.setData({ tenantSwitching: true, switchingTenantId: targetId })
      try {
        const { role, session } = await switchTenantAndApply(targetId)
        if (!this._alive) return
        this._lastTenantId = targetId
        this._prefetchedAt = 0
        this._tenantsLoadedAt = 0
        this._hwBadge = null
        this._unreadReady = false
        this._searchCache = { lessons: [], homeworks: [], students: [] }
        this.setData({
          tenantSwitching: false,
          switchingTenantId: 0,
          tenantPickerOpen: false,
          currentTenantId: targetId,
          currentTenantName: targetName,
          role,
          roleName: role === 'teacher' ? '老师' : role === 'parent' ? '家长' : '同学',
          teacherName: (session && session.nickname) || this.data.teacherName,
          cardsLoading: true,
          cardsEmpty: true,
          cards: [],
          loadError: ''
        })
        wx.showToast({ title: '已切换至 ' + targetName, icon: 'success' })
        this.refreshChrome()
        this.loadWeather()
        this.loadTenants()
        this.loadAll()
        this.refreshUnread()
      } catch (err) {
        if (!this._alive) return
        this.setData({ tenantSwitching: false, switchingTenantId: 0 })
        wx.showToast({ title: (err && err.message) || '切换机构失败', icon: 'none' })
      }
    },

    async loadAll() {
      const reqId = (this._reqId || 0) + 1
      this._reqId = reqId
      this._lastLoadedAt = Date.now()
      this.setData({ loadError: '' })
      const role = await this.resolveRole()
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ role, roleName: role === 'teacher' ? '老师' : role === 'parent' ? '家长' : '同学' })
      if (role === 'teacher') return this.loadTeacher()
      return this.loadFamily(role)
    },

    /**
     * 兜底命令：数据落定后让叠卡组件核对一次自己的 list。
     * 组件内部已有 observer/attached/ready 三道保险，这里是第四道（页面侧主动），
     * 保证「页面有 cards ⇒ 组件一定有卡」不再依赖任何单一环节。
     */
    syncDeck() {
      const cards = this.data.cards || []
      if (!cards.length || this.data.cardsEmpty) return
      setTimeout(() => {
        const deck = this.selectComponent && this.selectComponent('#homeDeck')
        if (deck && typeof deck.syncCards === 'function') {
          deck.syncCards(cards)
        } else {
          console.warn('[home] 未取到 sk-deck 实例（selectComponent 返回空）')
        }
      }, 80)
    },

    /* ---------- 老师 ---------- */
    async loadTeacher() {
      this.setData({ loadError: '' })
      try {
        const [d, today] = await Promise.all([
          dashboard.teacher(),
          schedule.today().catch(() => [])
        ])
        const d0 = d || {}
        // today 带 students 明细，优先用它；dashboard 的列表缺学员名
        const todayArr = Array.isArray(today) ? today : ((today && today.items) || [])
        const source = todayArr.length ? todayArr : (d0.todaySchedules || [])
        const lessons = A.toLessons(source).filter((l) => l.st !== 4 && l.st !== 5)
        const cards = cardsFromLessons(lessons, 'teacher')

        const pendingHw = d0.pendingHomeworkCount || 0
        const pendingLeave = d0.pendingLeaveCount || 0
        const pendingAtt = d0.pendingAttendanceCount || 0
        const courseCount = d0.todayCourseCount != null ? d0.todayCourseCount : lessons.length
        // 老师接口只给到今天的课次，明天的课翻不出来就不硬编一句
        const lines = lessonLines(lessons, lessons, 'teacher')
        const hasNext = !!lines.nextName && lines.nextPre !== '今天的课：' && lines.nextPre !== '今天'
        const nextTm = lines.nextTime.split(' · ')[0] || ''
        const headLbl = lines.nextPre === '正在上：' ? '正在上 '
          : (lines.nextPre === '待结课：' ? '待结课 ' : '下一节 ')

        // 主便签只留一张：按「作业 → 请假 → 补点名 → 上课 → 清空」挑最要紧的那件
        let memo
        if (pendingHw) {
          memo = { id: 'n1', title: '批改 ' + pendingHw + ' 份作业', sub: '学员交上来的还等着看', action: '去批改 ›', act: 'homework' }
        } else if (pendingLeave) {
          memo = { id: 'n1', title: '裁决 ' + pendingLeave + ' 条请假', sub: '家长在等你的回复', action: '去裁决 ›', act: 'leave' }
        } else if (pendingAtt) {
          memo = { id: 'n1', title: '补点 ' + pendingAtt + ' 节课的名', sub: '到课记录还空着，结课就算没上完', action: '去课表 ›', act: 'schedule' }
        } else if (hasNext) {
          memo = {
            id: 'n1',
            title: headLbl + nextTm,
            sub: lines.nextName + ' · ' + lines.nextTime.split(' · ').slice(1).join(' · '),
            action: '去课堂 ›',
            act: 'schedule'
          }
        } else {
          memo = { id: 'n1', title: '今天要办的都办完了', sub: '空下来的时间，写两条课堂反馈', action: '去课表 ›', act: 'schedule' }
        }

        this.setData({
          cards,
          cardsEmpty: !cards.length,
          cardsLoading: false,
          stats: [
            ticket({ i: 0, k: '今日课次', v: courseCount, u: '节', c: 'var(--red)', n: courseCount, red: lines.liveCount, badge: lines.liveBadge, act: 'schedule' }),
            ticket({ i: 1, k: '待批改', v: pendingHw, u: '份', c: 'var(--sk-yellow-text-2)', n: pendingHw, act: 'homework' }),
            unreadTicket(this.data.unread)
          ],
          notes: [memo],
          todos: [
            todoRow('t1', pendingHw ? '批改 ' + pendingHw + ' 份作业' : '作业都批完了', '今天', !pendingHw, 'homework'),
            todoRow('t2', pendingLeave ? '裁决 ' + pendingLeave + ' 条请假' : '没有待裁决的请假', pendingLeave ? '等回复' : '', !pendingLeave, 'leave'),
            pendingAtt
              ? todoRow('t3', '补点 ' + pendingAtt + ' 节课的名', '今天', false, 'schedule')
              : (hasNext
                ? todoRow('t3', (lines.nextPre === '待结课：' ? '给 ' : '接着上 ') + lines.nextName + ' 结课', nextTm, false, 'schedule')
                : todoRow('t3', '今天没有待点的名', '', true, 'schedule'))
          ],
          nextPre: lines.nextPre,
          nextName: lines.nextName,
          nextTime: lines.nextTime,
          greetSub: lines.dayLine,
          greetLive: !!lines.liveBadge,
          calCountText: lessons.length ? (lessons.length + ' 节课') : '今日无课',
          meterTotal: lessons.length,
          meterDone: lessons.filter((l) => l.st === 3).length,
          meterPct: lessons.length ? Math.round((lessons.filter((l) => l.st === 3).length / lessons.length) * 100) : 0,
          meterState: !lessons.length ? '今日无课'
            : (lines.liveBadge ? '正在上课'
              : (lessons.every((l) => l.st === 3) ? '今日已收工' : '待上 ' + lessons.filter((l) => l.st !== 3).length + ' 节'))
        })

        // 作业角标权威值（老师 = 待批改份数）。数据落定后才写共享态，
        // 否则 onShow 那一刻 stats 还是空的，会把角标误清成 0（见 syncTabBadges）。
        this._hwBadge = Number(pendingHw) || 0
        this.syncTabBadges()

        this.syncDeck()

        this._searchCache.lessons = lessons
        this.loadMessages()
        this.prefetchSearch()
      } catch (e) {
        // 拉取失败 = 角标数「未知」，置 null 保留共享态里已有的值，不要用 0 覆盖
        this._hwBadge = null
        this.setData({
          cards: [],
          cardsEmpty: true,
          cardsLoading: false,
          loadError: (e && e.message) || '首页数据加载失败',
          stats: blindTickets('待批改'),
          notes: [],
          todos: [],
          nextPre: '暂时',
          nextName: '读不到课表',
          nextTime: '',
          greetSub: ''
        })
      }
    },

    /* ---------- 学生 / 家长 ---------- */
    async loadFamily(role) {
      this.setData({ loadError: '' })
      try {
        let d = null
        if (role === 'parent') {
          // 家长先用孩子列表定位当前孩子（优先读取全局选中孩子，避免锁死 arr[0]），再取该孩子的看板
          let kids = []
          try { kids = await parent.children() } catch (e) { kids = [] }
          const arr = Array.isArray(kids) ? kids : ((kids && kids.items) || [])
          this._children = arr
          const preferId = getActiveChildId()
          const hit = preferId && arr.find((k) => Number(k.studentId) === Number(preferId))
          const childId = (hit && hit.studentId) || (arr.length ? arr[0].studentId : undefined)
          if (childId) {
            setActiveChildId(childId)
            this._lastChildId = Number(childId)
          }
          d = await dashboard.parent(childId)
        } else {
          d = await dashboard.student()
        }
        const d0 = d || {}
        const recent = d0.recentSchedules || []
        const tk = todayKey()
        // 统一复用顶部基于 A.toLocal 的 dayKey，兼容 iOS 时区与日期格式
        const todayLessons = A.toLessons(recent).filter((l) => l.st !== 4 && l.st !== 5 && dayKey((l.raw && l.raw.startTime) || '') === tk)
        const cards = cardsFromLessons(todayLessons, role)

        const left = d0.remainingHours != null ? Number(d0.remainingHours) : 0
        const pendHw = d0.pendingHomeworkCount || 0
        const allLessons = A.toLessons(recent)
        // 学生 / 家长拿得到未来课次，今天的课上完就往后翻一节
        const lines = lessonLines(todayLessons, allLessons, this.data.role || getRole() || 'student')
        const hasNext = !!lines.nextName && lines.nextPre !== '今天的课：' && lines.nextPre !== '今天'
        const nextTm = lines.nextTime.split(' · ')[0] || ''
        const headLbl = lines.nextPre === '正在上：' ? '正在上 '
          : (lines.nextPre === '待结课：' ? '待结课 ' : '下一节 ')
        const unread = Number(this.data.unread) || 0

        let memo
        if (pendHw) {
          memo = { id: 'n1', title: '还有 ' + pendHw + ' 份作业', sub: '写完记得拍照上传', action: '去做作业 ›', act: 'homework' }
        } else if (hasNext) {
          memo = {
            id: 'n1',
            title: headLbl + nextTm,
            sub: lines.nextName + ' · ' + lines.nextTime.split(' · ').slice(1).join(' · '),
            action: '去课表 ›',
            act: 'schedule'
          }
        } else {
          memo = { id: 'n1', title: '今天没有安排', sub: '要改时间就提前提一条请假', action: '去请假 ›', act: 'leave' }
        }

        this.setData({
          cards,
          cardsEmpty: !cards.length,
          cardsLoading: false,
          stats: [
            ticket({ i: 0, k: '剩余课时', v: Math.round(left * 10) / 10, c: 'var(--red)', n: left, act: 'schedule' }),
            ticket({ i: 1, k: '待做作业', v: pendHw, u: '份', c: 'var(--sk-yellow-text-2)', n: pendHw, act: 'homework' }),
            unreadTicket(unread)
          ],
          notes: [memo],
          todos: [
            todoRow('t1', pendHw ? '完成 ' + pendHw + ' 份作业' : '作业都交齐了', '今天', !pendHw, 'homework'),
            hasNext
              ? todoRow('t2', headLbl + lines.nextName, nextTm, false, 'schedule')
              : todoRow('t2', '今天没有课了', '', true, 'schedule'),
            todoRow('t3', unread ? '拆 ' + unread + ' 封新信' : '信箱没有新信', unread ? '今天' : '', !unread, 'notice')
          ],
          nextPre: lines.nextPre,
          nextName: lines.nextName,
          nextTime: lines.nextTime,
          greetSub: lines.dayLine
        })

        // 作业角标权威值（学生/家长 = 待完成份数）。同 loadTeacher：落定后才写。
        this._hwBadge = Number(pendHw) || 0
        this.syncTabBadges()

        this.syncDeck()

        this._searchCache.lessons = A.toLessons(recent)
        this.loadMessages()
        if (role === 'parent') this.prefetchSearch()
      } catch (e) {
        // 拉取失败 = 角标数「未知」，保留共享态里的已知值（同 loadTeacher）
        this._hwBadge = null
        this.setData({
          cards: [],
          cardsEmpty: true,
          cardsLoading: false,
          loadError: (e && e.message) || '首页数据加载失败',
          stats: blindTickets('待做作业'),
          notes: [],
          todos: [],
          nextPre: '暂时',
          nextName: '读不到课表',
          nextTime: '',
          greetSub: ''
        })
      }
    },

    /** 最新通知横滑卡 */
    loadMessages() {
      return message.list({ page: 1, pageSize: 3 })
        .then((r) => {
          const items = (r && r.items) || []
          this.setData({ notis: notisFromMessages(items) })
        })
        .catch(() => {})
    },

    refreshUnread() {
      return message.unreadCount()
        .then((n) => {
          const v = Number(n) || 0
          this.setData({ unread: v })
          // 未读数已取到 → 通知角标从此刻起才允许写共享态
          // （onShow 那一刻 unread 还是初始 0，写下去会把上一轮的未读数清掉）
          this._unreadReady = true
          // 第三张票根随未读数走（各角色位置一致）：整张重算，
          // 不然笔画数 / 编号会停在旧值上，票面数字和正字对不上
          if (this.data.stats.length >= 3) this.setData({ 'stats[2]': unreadTicket(v) })
          this.syncTabBadges()
        })
        .catch(() => {})
    },

    /* ---------- 搜索：本地过滤已拉取的底稿 ---------- */
    prefetchSearch() {
      const now = Date.now()
      const role = this.data.role || getRole() || 'student'
      const childId = role === 'parent' ? (this._lastChildId || getActiveChildId() || 0) : 0
      const scope = role + '_' + childId
      if (this._prefetchedAt && now - this._prefetchedAt < 60000 && this._prefetchScope === scope) return
      this._prefetchedAt = now
      this._prefetchScope = scope
      const isTeacher = role === 'teacher'
      const hwReq = isTeacher
        ? homework.list({ page: 1, pageSize: 50 }).catch(() => null)
        : homework.todo(childId ? { page: 1, pageSize: 50, studentId: childId } : { page: 1, pageSize: 50 }).catch(() => null)
      Promise.all([
        hwReq,
        isTeacher ? student.list({ page: 1, pageSize: 50 }).catch(() => null) : Promise.resolve(null)
      ]).then(([hw, stu]) => {
        if (this._prefetchScope !== scope) return
        const hwItems = (hw && hw.items) || []
        const stItems = (stu && stu.items) || []
        const childQs = role === 'parent' && childId ? ('&studentId=' + childId) : ''
        this._searchCache.homeworks = hwItems.map((it) => ({
          id: it.id, title: it.title || '作业', sub: it.courseName || '课程',
          go: '/pages/hw-detail/hw-detail?id=' + it.id + childQs
        }))
        this._searchCache.students = stItems.map((it) => ({
          id: it.id, title: it.realName || '学员', sub: (it.grade || '在读') + ' · ' + (it.studentNo || ''),
          go: '/pages/student-detail/student-detail?id=' + it.id
        }))
      })
    },

    openSearch() {
      haptic.light()
      this.setData({ searchOn: true, searchKey: '', searchGroups: [] })
      this.prefetchSearch()
    },

    closeSearch() {
      haptic.light()
      this.setData({ searchOn: false, searchKey: '', searchGroups: [] })
    },

    noop() {},

    onSearchInput(e) {
      const key = (e.detail.value || '').trim()
      clearTimeout(this._searchTimer)
      if (!key) {
        this.setData({ searchKey: '', searchGroups: [] })
        return
      }
      this._searchTimer = setTimeout(() => {
        if (!this._alive) return
        const hit = (s) => String(s || '').toLowerCase().indexOf(key.toLowerCase()) >= 0
        const c = this._searchCache || { lessons: [], homeworks: [], students: [] }

        const lessons = (c.lessons || []).filter((l) => hit(l.n) || hit(l.t) || hit(l.r)).slice(0, 4)
          .map((l) => ({
            id: 'l' + l.id, title: l.n, sub: l.d + ' ' + l.s + ' · ' + (l.r || '教室待定'),
            go: '/pages/lesson-detail/lesson-detail?id=' + l.id
          }))
        const homeworks = (c.homeworks || []).filter((h) => hit(h.title) || hit(h.sub)).slice(0, 4)
        const students = (c.students || []).filter((s) => hit(s.title) || hit(s.sub)).slice(0, 4)
        const notis = (this.data.notis || []).filter((n) => hit(n.title) || hit(n.body)).slice(0, 3)
          .map((n) => ({ id: 'n' + n.id, title: n.title, sub: n.body, go: '/pages/notice/notice', tab: true }))

        const groups = []
        if (lessons.length) groups.push({ k: 'lesson', label: '课程', rows: lessons })
        if (homeworks.length) groups.push({ k: 'hw', label: '作业', rows: homeworks })
        if (students.length) groups.push({ k: 'stu', label: '学员', rows: students })
        if (notis.length) groups.push({ k: 'msg', label: '通知', rows: notis })
        this.setData({ searchKey: key, searchGroups: groups })
      }, 120)
    },

    openSearchRow(e) {
      const { go, tab } = e.currentTarget.dataset
      if (!go) return
      this.setData({ searchOn: false })
      if (tab) tabNav.go(go)
      else {
        this._dirty = true
        wx.navigateTo({ url: go })
      }
    },

    /** 点顶卡最下面一处（标签条）→ 打开课程详情（对齐原型交互） */
    onCardDetail(e) {
      const lessonId = e.detail && e.detail.lessonId
      if (!lessonId) {
        wx.showToast({ title: '这张卡还没有课次信息', icon: 'none' })
        return
      }
      this._dirty = true
      const childQs = this.data.role === 'parent' && (this._lastChildId || getActiveChildId())
        ? ('&studentId=' + (this._lastChildId || getActiveChildId()))
        : ''
      wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + lessonId + childQs })
    },

    /* ---------- 诊断：叠卡手势是否进入组件 ---------- */
    onTouchDiag(e) {
      const d = e.detail || {}
      console.log('[deck-diag]', JSON.stringify(d))
      if (!this.data.debug) return
      this.setData({
        diagText: [
          '事件 ' + d.n + '·' + d.kind,
          'dy ' + d.dy,
          '卡 ' + d.cards,
          d.busy ? '忙' : (d.dragging ? '拖' : '闲')
        ].join('  ')
      })
    },

    /* ---------- 交互 ---------- */
    onCardAct(e) {
      const { id, ai } = e.detail
      const card = this.data.cards.find((c) => c.id === id)
      if (!card) return
      const act = card.acts[ai] || {}
      const text = act.text || ''

      if (text.indexOf('请假') >= 0) {
        if (!card.lessonId) {
          wx.showToast({ title: '这张卡还没有课次信息', icon: 'none' })
          return
        }
        this._dirty = true
        wx.navigateTo({ url: '/pages/leave-apply/leave-apply?scheduleId=' + card.lessonId })
        return
      }
      if (text.indexOf('开始上课') >= 0) {
        this.startLessonFromCard(card)
        return
      }
      if (text.indexOf('取消排课') >= 0) {
        this.cancelLessonFromCard(card)
        return
      }
      if (text.indexOf('结束上课') >= 0) {
        this.completeLessonFromCard(card)
        return
      }
      if (text.indexOf('扫码') >= 0) {
        this.openLessonQr(card)
        return
      }
      if (text.indexOf('反馈') >= 0) {
        this._dirty = true
        wx.navigateTo({ url: '/pages/lesson-note/lesson-note?id=' + (card.lessonId || '') })
        return
      }
      if (text.indexOf('留作业') >= 0 || text.indexOf('作业') >= 0) {
        this._dirty = true
        const qs = card.courseId ? ('?courseId=' + card.courseId) : ''
        wx.navigateTo({ url: '/pages/hw-publish/hw-publish' + qs })
        return
      }
      if (text.indexOf('学员') >= 0) {
        this._dirty = true
        wx.navigateTo({ url: '/pages/students/students' })
        return
      }
      if (!card.lessonId) {
        wx.showToast({ title: '这张卡还没有课次信息', icon: 'none' })
        return
      }
      this._dirty = true
      const childQs = this.data.role === 'parent' && (this._lastChildId || getActiveChildId())
        ? ('&studentId=' + (this._lastChildId || getActiveChildId()))
        : ''
      wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + card.lessonId + childQs })
    },

    /* ---------- 首页课卡直连操作：开始上课 / 取消排课 / 结束上课 / 本节签到码弹窗 ---------- */
    startLessonFromCard(card) {
      if (!card || !card.lessonId || this._actBusy) return
      this._actBusy = true
      wx.showLoading({ title: '正在开课…', mask: true })
      schedule.start(card.lessonId).then(() => {
        wx.hideLoading()
        this._actBusy = false
        wx.showToast({ title: '已开始上课', icon: 'success' })
        this.loadAll()
      }).catch((err) => {
        wx.hideLoading()
        this._actBusy = false
        wx.showToast({ title: (err && err.message) || '开始上课失败', icon: 'none' })
      })
    },

    cancelLessonFromCard(card) {
      if (!card || !card.lessonId || this._actBusy || this.data.cxSaving) return
      const timeRange = card.time && card.endTimeText
        ? (card.time + ' — ' + card.endTimeText)
        : (card.time || '')
      this.setData({
        cxShow: true,
        cxSaving: false,
        cxLessonId: card.lessonId,
        cxCourse: card.name || '本节课程',
        cxWhen: [card.date, timeRange].filter(Boolean).join(' '),
        cxCnt: Number(card.studentCount || 0),
        cxReason: ''
      })
    },

    closeCx() {
      if (this.data.cxSaving) return
      this.setData({ cxShow: false, cxReason: '', cxLessonId: null })
    },

    onCxReason(e) {
      this.setData({ cxReason: e.detail.value })
    },

    submitCx() {
      const d = this.data
      if (d.cxSaving || !d.cxLessonId) return
      const reason = String(d.cxReason || '').trim()
      if (!reason) {
        wx.showToast({ title: '请填写取消原因', icon: 'none' })
        return
      }
      this.setData({ cxSaving: true })
      wx.showLoading({ title: '取消中…', mask: true })
      schedule.cancel(d.cxLessonId, reason).then(() => {
        wx.hideLoading()
        if (!this._alive) return
        this.setData({ cxSaving: false, cxShow: false, cxReason: '', cxLessonId: null })
        wx.showToast({ title: '已取消排课', icon: 'success' })
        this.loadAll()
      }).catch((err) => {
        wx.hideLoading()
        if (!this._alive) return
        this.setData({ cxSaving: false })
        wx.showToast({ title: (err && err.message) || '取消排课失败', icon: 'none' })
      })
    },

    async checkIsLastLessonToday(card) {
      if (this.data.role !== 'teacher' || !card || !card.lessonId) return false
      try {
        const day = String(card.date || '').slice(0, 10)
        if (!day || day.length < 10) return false
        const days = await schedule.calendar(day, day)
        const list = (days || []).reduce((acc, d) => acc.concat(d.schedules || []), [])
        const items = list.filter((x) => ![4, 5, 6].includes(Number(x.status)))
        if (!items.length) return false
        const latest = items.reduce((a, b) => (String(b.endTime) > String(a.endTime) ? b : a))
        return Number(latest.id) === Number(card.lessonId)
      } catch (e) {
        return false
      }
    },

    onLampClose() {
      this.setData({ lampShow: false })
    },

    completeLessonFromCard(card) {
      if (!card || !card.lessonId || this._actBusy) return
      const cnt = Number(card.studentCount || 0)
      const signed = Number(card.signed || 0)
      const unsigned = Math.max(0, cnt - signed)
      const content = unsigned > 0
        ? ('当前还有 ' + unsigned + ' 名学员未签到，结束后将自动标记缺勤，且无法再生成签到码。')
        : '本节学员已全部签到，确认结束上课并归档考勤吗？'
      wx.showModal({
        title: '结束本节课',
        content,
        confirmText: '确认结束',
        confirmColor: '#c7452a',
        success: (res) => {
          if (!res.confirm) return
          this._actBusy = true
          wx.showLoading({ title: '正在结束…', mask: true })
          this.checkIsLastLessonToday(card).then((isLast) => {
            schedule.complete(card.lessonId).then(() => {
              wx.hideLoading()
              this._actBusy = false
              wx.showToast({ title: '已结束上课', icon: 'success' })
              this.loadAll()
              if (isLast) {
                setTimeout(() => {
                  if (this._alive) this.setData({ lampShow: true })
                }, 420)
              }
            }).catch((err) => {
              wx.hideLoading()
              this._actBusy = false
              wx.showToast({ title: (err && err.message) || '结束上课失败', icon: 'none' })
            })
          })
        }
      })
    },

    stopLessonQrTimers() {
      if (this._qrTick) { clearInterval(this._qrTick); this._qrTick = null }
      if (this._qrTimer) { clearTimeout(this._qrTimer); this._qrTimer = null }
      if (this._qrRetryTimer) { clearTimeout(this._qrRetryTimer); this._qrRetryTimer = null }
    },

    openLessonQr(card) {
      if (!card || !card.lessonId || this.data.lessonQrBusy) return
      this.stopLessonQrTimers()
      this.setData({ lessonQrBusy: true })
      wx.showLoading({ title: '生成签到码…', mask: true })
      attendance.createQr({ scheduleId: card.lessonId, expireSeconds: 300, maxUseCount: 50 }).then((d) => {
        wx.hideLoading()
        if (!this._alive) return
        const res = d || {}
        const token = res.token || res.code || ''
        const qrText = res.qrText || ('teacherhub://attendance/' + token)
        const totalSec = Number(res.expireSeconds) || 300
        const expireAt = Date.now() + totalSec * 1000
        const fit = qrfit.fitSize(qrText, 200)
        const qrObj = {
          scheduleId: card.lessonId,
          qrCodeId: res.qrCodeId != null ? res.qrCodeId : res.id,
          token,
          qrText,
          course: card.name || '本节课程',
          time: (card.time || '') + (card.endTimeText ? ' — ' + card.endTimeText : ''),
          meta: card.meta || '',
          totalSec,
          expireAt,
          left: totalSec,
          leftMin: Math.floor(totalSec / 60),
          leftSec: totalSec % 60,
          expired: false
        }
        this._qrCardSnap = card
        this.setData({
          lessonQrBusy: false,
          lessonQrSize: fit.size,
          lessonQrImg: '',
          lessonQr: qrObj
        }, () => {
          this.drawLessonQr(qrText, fit.size, token, totalSec)
        })
      }).catch((err) => {
        wx.hideLoading()
        if (!this._alive) return
        this.setData({ lessonQrBusy: false })
        wx.showToast({ title: (err && err.message) || '签到码生成失败', icon: 'none' })
      })
    },

    drawLessonQr(qrText, size, tokenSnap, totalSec) {
      const paint = () => {
        if (!this._alive || !this.data.lessonQr || this.data.lessonQr.token !== tokenSnap || this.data.lessonQrImg) return
        try {
          const colors = theme.qrColors ? theme.qrColors() : { background: '#ffffff', foreground: '#222222' }
          drawQrcode({
            canvasId: 'homeQrCanvas',
            _this: this,
            text: qrText,
            width: size,
            height: size,
            background: colors.background,
            foreground: colors.foreground,
            callback: () => {
              if (!this._alive || !this.data.lessonQr || this.data.lessonQr.token !== tokenSnap) return
              wx.canvasToTempFilePath({
                canvasId: 'homeQrCanvas',
                x: 0,
                y: 0,
                width: size,
                height: size,
                destWidth: size * 3,
                destHeight: size * 3,
                success: (r) => {
                  if (this._alive && this.data.lessonQr && this.data.lessonQr.token === tokenSnap) {
                    const sec = Number(totalSec) || 300
                    this.setData({
                      lessonQrImg: r.tempFilePath,
                      'lessonQr.expireAt': Date.now() + sec * 1000,
                      'lessonQr.left': sec,
                      'lessonQr.leftMin': Math.floor(sec / 60),
                      'lessonQr.leftSec': sec % 60,
                      'lessonQr.expired': false
                    }, () => {
                      this.startLessonQrTick()
                    })
                  }
                },
                fail: (e2) => console.error('[tab-home] 签到码导出失败：', e2)
              }, this)
            }
          })
        } catch (e) {
          console.error('[tab-home] 签到码绘制失败：', e)
        }
      }
      this._qrTimer = setTimeout(paint, 120)
      this._qrRetryTimer = setTimeout(() => {
        if (this._alive && this.data.lessonQr && this.data.lessonQr.token === tokenSnap && !this.data.lessonQrImg) {
          paint()
        }
      }, 650)
    },

    startLessonQrTick() {
      if (this._qrTick) { clearInterval(this._qrTick); this._qrTick = null }
      const tick = () => {
        const qr = this.data.lessonQr
        if (!qr || !qr.expireAt) return
        const left = Math.max(0, Math.round((qr.expireAt - Date.now()) / 1000))
        if (left !== qr.left || left === 0) {
          this.setData({
            'lessonQr.left': left,
            'lessonQr.leftMin': Math.floor(left / 60),
            'lessonQr.leftSec': left % 60,
            'lessonQr.expired': left <= 0
          })
        }
        if (left <= 0 && this._qrTick) {
          clearInterval(this._qrTick)
          this._qrTick = null
        }
      }
      this._qrTick = setInterval(tick, 500)
    },

    refreshLessonQr() {
      if (this._qrCardSnap) this.openLessonQr(this._qrCardSnap)
    },

    disableLessonQr() {
      const qr = this.data.lessonQr
      if (!qr) return
      const done = () => {
        this.closeLessonQr()
        wx.showToast({ title: '签到码已停用', icon: 'none' })
      }
      if (!qr.qrCodeId || qr.expired) { done(); return }
      wx.showLoading({ title: '停用中…', mask: true })
      attendance.disableQr(qr.qrCodeId).then(() => {
        wx.hideLoading()
        done()
      }).catch((err) => {
        wx.hideLoading()
        const msg = (err && err.message) || ''
        if (/过期|失效|停用/.test(msg)) { done(); return }
        wx.showToast({ title: msg || '停用失败', icon: 'none' })
      })
    },

    closeLessonQr() {
      this.stopLessonQrTimers()
      this.setData({ lessonQr: null, lessonQrImg: '' })
    },

    /** 轻点朱砂篆印或日签，盖一枚新印并切换今日手账短句 */
    flipSeal() {
      try { haptic.light && haptic.light() } catch (e) {}
      const nextIdx = ((this.data.sealIdx || 0) + 1) % ARTISAN_SEALS.length
      const nextSeal = ARTISAN_SEALS[nextIdx]
      this.setData({
        sealIdx: nextIdx,
        seal: nextSeal,
        greetVerse: nextSeal.quote,
        sealPop: true
      })
      clearTimeout(this._sealPopTimer)
      this._sealPopTimer = setTimeout(() => {
        if (this._alive) this.setData({ sealPop: false })
      }, 280)
    },

    goNotice() {
      haptic.light()
      tabNav.go('/pages/notice/notice')
    },

    /** AI 小助手：二级页（不进 tab，保留首页返回栈） */
    goAi() {
      haptic.light()
      wx.navigateTo({ url: '/pages/ai-chat/ai-chat' })
    },

    /**
     * tabBar 真实角标：作业=待批改（老师）/ 待完成（学生、家长），通知=未读。
     *
     * ⚠️ 两个历史缺陷（「刚登录看不到作业角标，切一下页才有」的真凶）：
     *
     * ① **时序**：本函数原先在 onShow 里同步调用，此刻 loadAll() 还没回来，
     *    this.data.stats 仍是 []（初始值）。旧实现用 `stats.find(...)` 取数，
     *    找不到就落到默认 0，于是 setBadge(2, 0) + badge.set(2, 0) —— 把
     *    Storage 里上一轮的正确值一并擦掉。而 loadTeacher/loadFamily 数据
     *    落定后**从不重算**，所以整个首屏期间角标都是空的，直到下次 onShow
     *    （stats 已有上一次的旧值）才补上。
     *    实测时序：refreshUnread() 的 unreadCount 是轻查询，几乎必然先于
     *    dashboard（多表 count + join）返回，所以这条竞态几乎 100% 触发。
     *
     * ② **口径**：旧实现靠中文键名匹配 stats 取数（'待批改' / '待完成作业'），
     *    但 loadFamily 实际写出的键名是 '待做作业'，学生/家长侧**永远匹配不到**
     *    → 即使数据已就绪也恒为 0。键名一改文案就静默失效，太脆。
     *
     * 现在改为：数据落定时把权威值写进实例字段 `_hwBadge`，本函数只读该字段。
     *   · `_hwBadge === null`  → 数据未就绪（未知）：**不动共享态**，交给
     *     badge.apply() 回填 Storage 里的已知值，避免「未知」冒充「零」。
     *   · `_hwBadge === 0`     → 确实没有待办：清除角标。
     *   · `_hwBadge > 0`       → 写入。
     * 通知槽同理，用 `_unreadReady` 标记，未取到未读数前不覆盖已知值。
     */
    syncTabBadges() {
      const tb = this.getTabBar && this.getTabBar()
      if (!tb || !tb.setBadge) return

      if (typeof this._hwBadge === 'number') {
        tb.setBadge(badge.SLOT.HOMEWORK, this._hwBadge)
        badge.set(badge.SLOT.HOMEWORK, this._hwBadge)
      }
      if (this._unreadReady) {
        const n = Number(this.data.unread) || 0
        tb.setBadge(badge.SLOT.NOTICE, n)
        badge.set(badge.SLOT.NOTICE, n)
      }
      // 回填：把共享态里已知的角标推给本页 tab 实例（角标常驻）
      badge.apply(this)
    },

    goNote(e) {
      haptic.light()
      const act = e.currentTarget.dataset.act
      if (act === 'homework') tabNav.go('/pages/homework/homework')
      else if (act === 'schedule') tabNav.go('/pages/schedule/schedule')
      else if (act === 'leave') {
        this._dirty = true
        const url = this.data.role === 'teacher' ? '/pages/leave-list/leave-list' : '/pages/leave-apply/leave-apply'
        wx.navigateTo({ url })
      } else tabNav.go('/pages/notice/notice')
    },

    goScan() {
      haptic.light()
      this._dirty = true
      wx.navigateTo({ url: '/pages/scan/scan' })
    },

    goSchedule() {
      haptic.light()
      tabNav.go('/pages/schedule/schedule')
    },

    /** 空态上的「再试一次」：失败原因已显示在卡面上，点这里重新拉一遍 */
    retry() {
      haptic.light()
      this.setData({ cardsLoading: true, loadError: '' })
      this.loadAll()
      this.refreshUnread()
      wx.showToast({ title: '重新拉取中', icon: 'none' })
    },

    goPublish() {
      haptic.light()
      this._dirty = true
      if (this.data.role !== 'teacher') {
        // 学生 / 家长走请假申请（不带课次时页面会引导从课表进入）
        wx.navigateTo({ url: '/pages/leave-apply/leave-apply' })
        return
      }
      wx.navigateTo({ url: '/pages/hw-publish/hw-publish' })
    }
  }
})
