/**
 * 回归测试：首页冷启动时的 tabBar 作业角标
 * ════════════════════════════════════════════════════════════════
 * 复现并锁死这个缺陷：
 *   「刚登录进小程序，底部『作业』右上角没有数量徽标；切一下页再回来就有了」
 *
 * 根因（两个叠加）：
 *   ① 时序 —— onShow 里同步调 syncTabBadges()，此刻 stats 还是 []（loadAll 未回），
 *      旧实现算出 0 并 badge.set(2, 0)，把 Storage 里的正确值一起擦掉；
 *      数据落定后**从不重算** → 整个首屏都是空的。
 *   ② 口径 —— 旧实现靠中文键名匹配 stats（'待批改' / '待完成作业'），
 *      而 loadFamily 写出的键名是 '待做作业' → 学生/家长侧恒为 0。
 *
 * 本测试用**真实页面代码**跑两条时序：
 *   · 冷启动 · Storage 空         → 数据回来后角标必须 = dashboard.pendingHomeworkCount
 *   · 冷启动 · Storage 有旧值 8   → 数据回来前角标必须仍是 8（不能被"未知"清零）
 * 老师 / 学生两种角色各跑一遍（学生额外覆盖键名口径）。
 *
 * 关键：把 dashboard 的响应延迟拉到 120ms，让 unreadCount（0ms）先回 ——
 * 这正是真机上必然发生的顺序（轻查询先于多表 count + join 的重查询）。
 */
const path = require('path')

const ROOT = path.resolve(__dirname, '..')

const ME_T = { id: 2, nickname: '李老师', mobile: '13900000000', userType: 3, roles: ['TEACHER'], roleNames: ['老师'], teacherId: 1, realName: '李老师' }
const ME_S = { id: 3, nickname: '张三', mobile: '13700000000', userType: 1, roles: ['STUDENT'], roleNames: ['学生'], studentId: 1, realName: '张三' }
const LESSON = {
  id: 41, scheduleNo: 'S1', courseId: 1, courseName: '初一数学同步提高', teacherId: 1, teacherName: '李老师',
  startTime: '2026-10-23T10:30:00Z', endTime: '2026-10-23T12:00:00Z', location: '教室A', status: 1,
  studentCount: 1, signedCount: 0, students: [{ id: 1, realName: '张三' }]
}
const PAGED = (items) => ({ items, page: 1, pageSize: 20, total: items.length, totalPage: 1 })

const TD = { todayCourseCount: 3, pendingAttendanceCount: 2, pendingHomeworkCount: 5, pendingLeaveCount: 3, nextSchedule: LESSON, todaySchedules: [LESSON] }
const SD = { studentId: 1, studentName: '张三', remainingHours: 38, pendingHomeworkCount: 1, unreadCount: 46, nextSchedule: LESSON, recentSchedules: [LESSON] }
const MSG = { id: 191, type: 3, typeName: '作业', title: '作业已提交', content: '张三 提交了作业', isRead: false, createdTime: '2026-10-23T02:00:00Z' }

const UNREAD = 46
const DELAY_DASH = 120   // 重查询；unreadCount 走 0ms，保证先回

let fails = 0
const ok = (cond, msg) => {
  if (cond) console.log('[OK] ' + msg)
  else { console.log('[FAIL] ' + msg); fails++ }
}

/* ─────────── 共享 stub ─────────── */
let role = 'teacher'
const store = {}

global.wx = {
  getStorageSync: (k) => (store[k] !== undefined ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v },
  removeStorageSync: (k) => { delete store[k] },
  clearStorageSync: () => {},
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
  getWindowInfo: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44 }),
  getSystemInfoSync: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44, platform: 'devtools' }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, height: 32, left: 297, right: 384, width: 87 }),
  request: (opt) => {
    const url = String(opt.url || '')
    const isDash = /\/api\/(teacher|student|parent)\/dashboard/.test(url)
    let data = null
    if (/\/api\/auth\/me/.test(url)) data = role === 'teacher' ? ME_T : ME_S
    else if (/\/api\/teacher\/dashboard/.test(url)) data = TD
    else if (/\/(student|parent)\/dashboard/.test(url)) data = SD
    else if (/\/api\/schedules\/today/.test(url)) data = [LESSON]
    else if (/\/api\/messages\/unread-count/.test(url)) data = UNREAD
    else if (/\/api\/messages/.test(url)) data = PAGED([MSG])
    else if (/\/api\/notices/.test(url)) data = PAGED([])
    else if (/\/api\/homeworks\/todo/.test(url)) data = PAGED([
      { id: 1, title: '一元二次方程练习', courseName: '初一数学同步提高', myStatus: 1 },
      { id: 2, title: '分数应用题专项', courseName: '初一数学同步提高', myStatus: 1 },
      { id: 3, title: '几何证明作业', courseName: '初一数学同步提高', myStatus: 3 }
    ])
    else if (/\/api\/homeworks/.test(url)) data = PAGED([])
    else if (/\/api\/students/.test(url)) data = PAGED([])
    setTimeout(() => {
      opt.success({ statusCode: 200, data: { code: 0, message: 'success', data } })
    }, isDash ? DELAY_DASH : 0)
  },
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {},
  showModal: (o) => o && o.success && o.success({ confirm: false }),
  stopPullDownRefresh: () => {},
  navigateTo: () => {}, switchTab: () => {}, reLaunch: () => {}, navigateBack: () => {},
  setClipboardData: () => {}, vibrateShort: () => {}, previewImage: () => {},
  getRecorderManager: () => ({ onStop: () => {}, onError: () => {}, start: () => {}, stop: () => {} }),
  createInnerAudioContext: () => ({ play: () => {}, destroy: () => {}, onEnded: () => {}, onError: () => {} }),
  onAccelerometerChange: () => {}, offAccelerometerChange: () => {}, startAccelerometer: () => {}, stopAccelerometer: () => {}
}
global.getApp = () => global.__app

const pages = []
global.Page = (cfg) => pages.push(cfg)
global.Component = (cfg) => {}
global.Behavior = (cfg) => cfg

const HOME = path.join(ROOT, 'pages/home/home.js')
const badge = require(path.join(ROOT, 'utils/badge.js'))

/** 记录 tab-bar 实例收到的 badges，模拟真实组件 setBadge */
function makeTabBar() {
  const tb = {
    data: { selected: 0, badges: {} },
    setData(p) { Object.assign(this.data, p) },
    setBadge(i, n) {
      const cur = Object.assign({}, this.data.badges)
      if (n && Number(n) > 0) cur[i] = Number(n) > 99 ? 99 : Number(n)
      else delete cur[i]
      this.setData({ badges: cur })
      // 与真实组件一致：同步进共享态
      badge.set(i, n)
    }
  }
  return tb
}

/**
 * 冷启动一次首页。
 * @param {string} r 角色
 * @param {object} seed 预置 Storage 的角标（模拟上一轮会话留下的值），null = 全新安装
 */
function bootHome(r, seed) {
  role = r
  global.__app = { globalData: {} }        // 冷启动：globalData 为空
  Object.keys(store).forEach((k) => delete store[k])
  store.mochi_role = r
  if (seed) store['sk-tab-badges'] = seed

  delete require.cache[HOME]
  pages.length = 0
  require(HOME)
  const cfg = pages[0]
  const tb = makeTabBar()
  const inst = Object.assign({}, cfg, {
    // 实例字段（_hwBadge / _unreadReady）随 cfg 拷贝，等价于新建页面实例
    data: JSON.parse(JSON.stringify(cfg.data)),
    setData(p) { Object.assign(this.data, p) },
    getTabBar: () => tb,
    selectComponent: () => null
  })
  return { inst, tb }
}

const timers = (ms) => new Promise((res) => setTimeout(res, ms))

;(async () => {
  /* ═══ 1. 老师 · 全新安装（Storage 空） ═══ */
  console.log('── 老师 · 冷启动 · Storage 空 ──')
  {
    const { inst, tb } = bootHome('teacher', null)
    inst.onLoad && inst.onLoad({})
    inst.onShow()

    // dashboard 还在路上（120ms），此刻 unreadCount 已回（0ms）
    await timers(60)
    ok(inst._hwBadge === null,
      '数据未落定时 _hwBadge 保持 null（未用 0 冒充"没有待办"）')
    ok(tb.data.badges[2] === undefined,
      '数据未落定时不会写入作业角标（旧实现此处写入 0 并清掉 Storage）')

    await timers(220)
    ok(inst._hwBadge === 5, '_hwBadge 落定为 5（= dashboard.pendingHomeworkCount）')
    ok(tb.data.badges[2] === 5, '★ 数据落定后作业角标 = 5（首屏即出现，无需切页）')
    ok(badge.all()[2] === 5, '共享态已写入 5（切到其它 tab 也常驻）')
    ok(tb.data.badges[3] === UNREAD, '通知角标 = 未读数 46')
  }

  /* ═══ 2. 老师 · Storage 有上一轮的 8 ═══ */
  console.log('── 老师 · 冷启动 · Storage 残留 8 ──')
  {
    const { inst, tb } = bootHome('teacher', { 2: 8, 3: 2 })
    inst.onLoad && inst.onLoad({})
    inst.onShow()

    await timers(60)
    ok(tb.data.badges[2] === 8,
      '★ 数据未落定时保留旧值 8（不闪空、不被清零）')
    ok(badge.all()[2] === 8, '共享态仍是 8')

    await timers(220)
    ok(tb.data.badges[2] === 5, '数据回来后纠正为真实值 5')
  }

  /* ═══ 3. 学生 · 键名口径（旧实现恒 0 的那条） ═══ */
  console.log('── 学生 · 冷启动 · 键名口径 ──')
  {
    const { inst, tb } = bootHome('student', null)
    inst.onLoad && inst.onLoad({})
    inst.onShow()
    await timers(220)
    ok(inst._hwBadge === 1, '学生 _hwBadge = 1（= student dashboard.pendingHomeworkCount）')
    ok(tb.data.badges[2] === 1,
      '★ 学生作业角标 = 1（旧实现按"待完成作业"匹配 stats，键名实为"待做作业"→ 恒 0）')
  }

  /* ═══ 4. 加载失败不误清 ═══ */
  console.log('── 老师 · dashboard 失败 ──')
  {
    const { inst, tb } = bootHome('teacher', { 2: 8 })
    // 让 dashboard 走失败分支
    const origReq = wx.request
    wx.request = (opt) => {
      const url = String(opt.url || '')
      if (/\/api\/teacher\/dashboard/.test(url)) {
        setTimeout(() => opt.fail && opt.fail({ errMsg: 'request:fail timeout' }), DELAY_DASH)
        return
      }
      return origReq(opt)
    }
    inst.onLoad && inst.onLoad({})
    inst.onShow()
    await timers(220)
    wx.request = origReq
    ok(inst._hwBadge === null, '拉取失败时 _hwBadge 置 null（不写 0）')
    ok(tb.data.badges[2] === 8, '★ 拉取失败仍保留旧值 8（不因一次失败把角标抹掉）')
  }

  /* ═══ 5. 作业页：筛选不污染角标 ═══ */
  console.log('── 学生 · 作业页切到「已批改」筛选 ──')
  {
    role = 'student'
    global.__app = { globalData: {} }
    Object.keys(store).forEach((k) => delete store[k])
    store.mochi_role = 'student'
    const HW_PAGE = path.join(ROOT, 'pages/homework/homework.js')
    delete require.cache[HW_PAGE]
    pages.length = 0
    require(HW_PAGE)
    const cfg = pages[0]
    const tb = makeTabBar()
    const inst = Object.assign({}, cfg, {
      data: JSON.parse(JSON.stringify(cfg.data)),
      setData(p) { Object.assign(this.data, p) },
      getTabBar: () => tb,
      selectComponent: () => null
    })
    inst.onLoad({})
    // 切到「已批改」tab：渲染列表里只剩 1 条，但角标应仍按全量（2 条待完成）算
    inst.setData({ statusFilter: 3 })
    inst.onShow()
    await timers(260)
    ok(tb.data.badges[2] === 2,
      '★「已批改」筛选下角标仍为待完成 2（旧实现用过滤后的 items 算 → 被算成 0）')
  }

  console.log('')
  if (fails) { console.log('═══ 失败 ' + fails + ' 项 ═══'); process.exit(1) }
  console.log('═══ 首页冷启动角标：时序 + 口径 全部通过 ═══')
  // 页面 onShow 里有 setTimeout 兜底、页内的请求 stub 也用了 timer，
  // 事件循环不会自然清空 —— 显式退出，否则 CI 里会被当成挂住。
  process.exit(0)
})()
