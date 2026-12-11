/**
 * 回归测试：三处签到 / 时间范围改动
 * ════════════════════════════════════════════════════════════════
 *  ① 课次详情：已完成(st=3)/已取消(st=4) 不出现「签到码」按钮，makeQr 也不再生成
 *  ② 扫码签到页：只列「进行中」(st=2) 的课
 *  ③ 全部课程页：近一周/近一月/近三月 = 今天**往前**回看（旧实现是往后看未来）
 *  ④ 筛选面板：摘要文案 + 重置按钮显隐
 *
 * 跑真实页面代码（stub wx + Page），日期用本地时区算，与 utils/adapter 的 iso 同口径。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')

let fails = 0
const ok = (cond, msg) => {
  if (cond) console.log('[OK] ' + msg)
  else { console.log('[FAIL] ' + msg); fails++ }
}

/* ───────── wx / Page stub ───────── */
const store = {}
let routes = {}
global.__reqs = []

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
    global.__reqs.push(url)
    const hit = Object.keys(routes).find((k) => url.indexOf(k) >= 0)
    let payload = hit ? routes[hit] : null
    let delay = 0
    if (typeof payload === 'function') {
      const out = payload(url)
      payload = out.data
      delay = out.delay || 0
    }
    setTimeout(() => {
      opt.success({ statusCode: 200, data: { code: 0, message: 'success', data: payload } })
    }, delay)
  },
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {},
  showModal: (o) => o && o.success && o.success({ confirm: false }),
  stopPullDownRefresh: () => {}, navigateTo: () => {}, switchTab: () => {},
  reLaunch: () => {}, navigateBack: () => {}, setClipboardData: () => {},
  previewImage: () => {}, scanCode: () => {},
  createInnerAudioContext: () => ({ play: () => {}, destroy: () => {}, onEnded: () => {}, onError: () => {} })
}
global.getApp = () => ({ globalData: {} })

const pages = []
global.Page = (cfg) => pages.push(cfg)
global.Component = () => {}
global.Behavior = (c) => c

const timers = (ms) => new Promise((r) => setTimeout(r, ms))

function loadPage(rel) {
  const p = path.join(ROOT, rel)
  delete require.cache[p]
  pages.length = 0
  require(p)
  const cfg = pages[0]
  const inst = Object.assign({}, cfg, {
    data: JSON.parse(JSON.stringify(cfg.data)),
    setData(patch) {
      Object.keys(patch).forEach((k) => {
        const m = k.match(/^(\w+)\[(\d+)\]\.(.+)$/)
        if (m) {
          const arr = this.data[m[1]]
          if (arr && arr[Number(m[2])]) arr[Number(m[2])][m[3]] = patch[k]
          return
        }
        this.data[k] = patch[k]
      })
    },
    getTabBar: () => ({ data: { badges: {} }, setData() {}, setBadge() {} }),
    selectComponent: () => null
  })
  return inst
}

/* ───────── 日期工具（与 adapter.iso 同口径：本地年月日） ───────── */
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const today = new Date()
const dayMinus = (n) => {
  const x = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  x.setDate(x.getDate() - n)
  return x
}
const TODAY = iso(today)

/* ═══════ ③ + ④ 全部课程页：时间范围 ═══════ */
;(async () => {
  console.log('── 全部课程 · 近X 范围 ──')
  routes = { '/api/schedules': { items: [], page: 1, pageSize: 200, total: 0, totalPage: 0 }, '/api/students/options': [] }
  const range = loadPage('pages/schedule-range/schedule-range.js')

  range.onLoad({})
  await timers(30)
  ok(range.data.from === iso(dayMinus(6)) && range.data.to === TODAY,
    '★ 近一周 = 今天−6 ~ 今天（' + range.data.from + ' ~ ' + range.data.to + '）')
  ok(range.data.from < range.data.to, '起点早于终点（往回看，不是往后看未来）')

  range.applyRange('month')
  await timers(30)
  ok(range.data.from === iso(dayMinus(29)) && range.data.to === TODAY,
    '★ 近一月 = 今天−29 ~ 今天（' + range.data.from + ' ~ ' + range.data.to + '）')

  range.applyRange('quarter')
  await timers(30)
  ok(range.data.from === iso(dayMinus(89)) && range.data.to === TODAY,
    '近三月 = 今天−89 ~ 今天（' + range.data.from + ' ~ ' + range.data.to + '）')

  range.applyRange('all')
  await timers(30)
  ok(range.data.from === '' && range.data.to === '',
    '全部 = 不限时间（from/to 都为空，不会误传日期参数）')

  // 天数校验：三个窗口分别覆盖 7 / 30 / 90 天
  const span = (k) => {
    range.applyRange(k)
    return Math.round((new Date(range.data.to.replace(/-/g, '/')) -
      new Date(range.data.from.replace(/-/g, '/'))) / 86400000) + 1
  }
  ok(span('week') === 7 && span('month') === 30 && span('quarter') === 90,
    '窗口跨度分别是 7 / 30 / 90 天（含今天）')

  console.log('\n── 全部课程 · 请求参数（后端 to 排他） ──')
  global.__reqs.length = 0
  range.applyRange('week')
  await timers(40)
  const req = global.__reqs.filter((u) => u.indexOf('/api/schedules') >= 0).pop() || ''
  const fromQ = (req.match(/[?&]from=([\d-]+)/) || [])[1]
  const toQ = (req.match(/[?&]to=([\d-]+)/) || [])[1]
  console.log('  实际请求：from=' + fromQ + ' to=' + toQ)
  ok(fromQ === iso(dayMinus(6)), 'from 原样传今天−6（后端是 >= ，含当天）')
  ok(toQ === iso(dayMinus(-1)),
    '★ to 推到次日 ' + iso(dayMinus(-1)) + '（后端是 `StartTime < to` 排他，'
    + '直接传今天会把今天整天漏掉）')

  console.log('\n── 全部课程 · 连点切换的竞态 ──')
  // 近一周的响应故意慢 120ms，近一月立刻回 —— 复现「先发的慢、后发的快」
  const LESSONS_N = (n) => {
    const out = []
    for (let i = 0; i < n; i++) {
      out.push({
        id: i + 1, courseName: '课' + (i + 1),
        startTime: iso(dayMinus(i % 20)) + 'T02:00:00Z',
        endTime: iso(dayMinus(i % 20)) + 'T03:00:00Z',
        status: i === 0 ? 2 : 3
      })
    }
    return { items: out, page: 1, pageSize: 200, total: out.length, totalPage: 1 }
  }
  routes = {
    '/api/students/options': [],
    '/api/schedules': (url) => {
      const fromQ = (url.match(/[?&]from=([\d-]+)/) || [])[1] || ''
      const slow = fromQ === iso(dayMinus(6))
      return { delay: slow ? 120 : 0, data: slow ? LESSONS_N(3) : LESSONS_N(14) }
    }
  }
  range.applyRange('week')          // 慢请求，先发
  await timers(10)
  range.applyRange('month')         // 快请求，后发
  await timers(260)
  ok(range.data.hero.count === 14,
    '★ 最终统计 = 近一月的 14 条（迟到的「近一周」响应被序号拦下，不再覆盖统计头）')
  ok(range.data.rangeLabel === '近一月', '范围标签同步为「近一月」，与统计口径一致')
  ok(range.data.total === 14, '列表条数也是近一月的 14 条')

  console.log('\n── 全部课程 · 筛选摘要与重置 ──')
  range.applyRange('week')
  await timers(30)
  ok(range.data.filtSummary === '近一周 · 全部状态', '默认摘要「近一周 · 全部状态」（实际：' + range.data.filtSummary + '）')
  ok(range.data.hasFilter === false, '默认态不显示「重置」')

  range.pickStatus({ currentTarget: { dataset: { v: '3' } } })
  await timers(20)
  ok(range.data.filtSummary === '近一周 · 已完成', '选了状态后摘要跟着变（' + range.data.filtSummary + '）')
  ok(range.data.hasFilter === true, '偏离默认后出现「重置」')

  range.resetFilter()
  await timers(30)
  ok(range.data.range === 'week' && range.data.status === '' && range.data.studentId === '',
    '重置回到「近一周 · 全部状态 · 全部学员」')
  ok(range.data.hasFilter === false, '重置后「重置」按钮再次隐藏')

  console.log('\n── 全部课程 · 统计头副标题（同年省年份） ──')
  // .hero-l 在 375pt 下只有约 103px（右侧三段统计各占 ≈60px），
  // 带年份的 2026.10.17 — 2026.10.23 约 110px → 必折两行、把统计头顶高 16px
  // 上一段故意给「近一周」加了 120ms 延迟，这里换回即时响应，避免读到上一轮的旧数据
  routes = {
    '/api/students/options': [],
    '/api/schedules': { items: [], page: 1, pageSize: 200, total: 0, totalPage: 0 }
  }
  const mmdd = (d) => pad(d.getMonth() + 1) + '.' + pad(d.getDate())
  range.applyRange('week')
  await timers(40)
  ok(range.data.rangeSub === mmdd(dayMinus(6)) + ' — ' + mmdd(today),
    '近一周副标题 = ' + mmdd(dayMinus(6)) + ' — ' + mmdd(today) + '（实际：' + range.data.rangeSub + '）')
  ok(range.data.rangeSub.indexOf(String(today.getFullYear())) < 0,
    '★ 同年副标题不再带年份')

  range.applyRange('all')
  await timers(40)
  ok(range.data.rangeSub === '不限时间', '「全部课程」副标题 = 不限时间（实际：' + range.data.rangeSub + '）')

  // 跨年区间必须保留年份，否则「12.28 — 01.03」看不出是哪两年
  range.data.range = 'custom'
  range.data.from = '2025-12-28'
  range.data.to = '2026-01-03'
  await range.load()
  ok(range.data.rangeSub === '2025.12.28 — 2026.01.03',
    '★ 跨年区间保留年份（实际：' + range.data.rangeSub + '）')

  /* ═══════ ② 扫码签到页：只列进行中的课 ═══════ */
  console.log('\n── 扫码签到 · 只列进行中 ──')
  const LESSONS = [
    { id: 1, courseName: '待上课的课', startTime: '2026-10-23T01:00:00Z', endTime: '2026-10-23T02:00:00Z', status: 1, studentCount: 2 },
    { id: 2, courseName: '进行中的课', startTime: '2026-10-23T02:00:00Z', endTime: '2026-10-23T03:30:00Z', status: 2, studentCount: 2 },
    { id: 3, courseName: '已完成的课', startTime: '2026-10-23T04:00:00Z', endTime: '2026-10-23T05:00:00Z', status: 3, studentCount: 2 },
    { id: 4, courseName: '已取消的课', startTime: '2026-10-23T06:00:00Z', endTime: '2026-10-23T07:00:00Z', status: 4, studentCount: 2 }
  ]
  routes = { '/api/schedules/today': LESSONS }
  store.mochi_role = 'teacher'
  const scan = loadPage('pages/scan/scan.js')
  scan.onLoad({})
  await timers(40)
  ok(scan.data.lessons.length === 1, '只保留 1 节课（4 节里筛出进行中的那 1 节）')
  ok(scan.data.lessons[0] && scan.data.lessons[0].st === 2,
    '★ 留下的正是 st=2「进行中」：' + (scan.data.lessons[0] || {}).n)
  ok(scan.data.lessons.every((l) => l.st === 2), '待上课 / 已完成 / 已取消 都不出现在签到页')

  /* ═══════ ① 课次详情：已完成不出现签到码 ═══════ */
  console.log('\n── 课次详情 · 签到码按钮 ──')
  const detailWxml = fs.readFileSync(path.join(ROOT, 'pages/lesson-detail/lesson-detail.wxml'), 'utf8')
  // 找出带 makeQr 的按钮块，看它们各自的 wx:if 条件
  const qrBlocks = []
  const re = /<view wx:if="\{\{([^}]*)\}\}"[^>]*class="ld-ops__row[^"]*"[\s\S]{0,260}?makeQr/g
  let m
  while ((m = re.exec(detailWxml))) qrBlocks.push(m[1])
  ok(qrBlocks.length >= 1, '找到 ' + qrBlocks.length + ' 个包含「签到码」按钮的操作行')
  ok(qrBlocks.every((c) => c.indexOf('st === 3') < 0 && c.indexOf('st === 4') < 0),
    '★ 没有任何签到码按钮把条件放宽到 st=3 / st=4（条件：' + qrBlocks.join(' | ') + '）')
  ok(!/lesson\.st === 3"[\s\S]{0,120}makeQr/.test(detailWxml),
    '已完成的课次不再单独挂一个「签到码」半行按钮')

  const detailJs = fs.readFileSync(path.join(ROOT, 'pages/lesson-detail/lesson-detail.js'), 'utf8')
  ok(/st === 3 \|\| st === 4/.test(detailJs) && /buildOpsNote/.test(detailJs),
    'makeQr 里也有状态守护（st=3/4 直接提示并 return，双保险）')
  ok(detailJs.indexOf('本节课已结束，签到已归档') > 0, '守护给的是明确文案，不是静默失败')

  console.log('')
  if (fails) { console.log('═══ 失败 ' + fails + ' 项 ═══'); process.exit(1) }
  console.log('═══ 签到范围 + 时间范围 + 筛选面板 全部通过 ═══')
  process.exit(0)
})()
