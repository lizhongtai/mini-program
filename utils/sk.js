/**
 * 手账版页面共用的度量与格式化工具。
 * 导航尺寸一律来自系统胶囊按钮，避免写死 top 值在异形屏上错位。
 */

let _m = null
let _resizeHooked = false

/** 导航度量（缓存）：胶囊上下沿、右侧让位、内容起点；窗口尺寸变化时自动失效 */
function metrics() {
  if (_m) return _m
  if (!_resizeHooked && typeof wx !== 'undefined' && typeof wx.onWindowResize === 'function') {
    _resizeHooked = true
    try { wx.onWindowResize(() => { _m = null }) } catch (e) {}
  }
  let info = {}
  try {
    info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  } catch (e) {
    info = { windowWidth: 375, statusBarHeight: 20 }
  }
  let menu = { top: (info.statusBarHeight || 20) + 4, height: 32, left: (info.windowWidth || 375) - 95 }
  try {
    const r = wx.getMenuButtonBoundingClientRect()
    if (r && r.height) menu = r
  } catch (e) {}
  const width = info.windowWidth || 375
  const screenH = info.screenHeight || info.windowHeight || 0
  const safeBottom = info.safeArea && screenH > 0 ? Math.max(0, screenH - info.safeArea.bottom) : 0
  _m = {
    width,
    statusBarHeight: info.statusBarHeight || 20,
    safeBottom,
    navTop: menu.top,
    navHeight: menu.height,
    // 胶囊左沿到屏幕右侧 + 8px 间隙：navbar 的右边界
    rightInset: width - menu.left + 8,
    // 内容起点：胶囊下沿 + 15px（对应原型 navbar 底 85 → 内容 100）
    topPad: menu.top + menu.height + 15,
    // 底部：底栏 52 + 安全区 + 呼吸留白（无安全区机型约 96px，刘海/灵动岛约 116px）
    bottomPad: Math.max(96, 78 + safeBottom + 16)
  }
  return _m
}

/** 读取当前主题对应的页面初始底色（用于 Page.data 首帧初始化，避免 <page-meta> 首帧为空） */
function initialBg() {
  try {
    return require('./theme').pageBg()
  } catch (e) {
    return ''
  }
}

/** 同步页面原生底色并自动订阅主题变化（解决真机后台 Tab 页未更新 _skBg 导致的切页闪白） */
function syncBg(page) {
  try {
    const theme = require('./theme')
    const apply = () => {
      const bg = theme.pageBg()
      if (page && typeof page.setData === 'function' && page.data && page.data._skBg !== bg) {
        page.setData({ _skBg: bg })
      }
    }
    apply()
    if (page && !page._skBgSub) {
      page._skBgSub = theme.subscribe(apply)
    }
    theme.syncWindowBackground()
  } catch (e) {}
}

/** 同步自定义 tabBar 选中项与页面原生底色（每个 tab 页 onShow 调用） */
function syncTab(page, index) {
  syncBg(page)
  if (typeof page.getTabBar === 'function' && page.getTabBar()) {
    const tb = page.getTabBar()
    if (typeof tb.syncActive === 'function') tb.syncActive(index)
    else tb.setData({ selected: index })
  }
}

/**
 * 天体时段：四态（rise 日出 / day 白天 / set 日落 / night 黑夜）
 *
 * 判断依据：按**本地月份**查该月日出、日落时刻（北半球中纬度，东八区基准）。
 *   · 冬令时（11–2 月）昼短：日出约 7:00、日落约 17:00
 *   · 夏令时（5–8 月）昼长：日出约 5:00、日落约 19:20
 *   · 过渡月（3/4/9/10）逐月插值，避免冬夏之间硬跳
 *   之所以按月份而非固定钟点：原实现写死「5–7 日出、7–18 白天、其余黑夜」，
 *   冬令时 17:00 天已黑却仍显示太阳，夏令时 19:00 天还亮却已切月亮。
 *
 * 边界（小时，含分钟小数；四段首尾相接、无空档）：
 *   rise  ：[日出 − 0.5h, 日出 + 1h)
 *   day   ：[日出 + 1h, 日落 − 0.75h)
 *   set   ：[日落 − 0.75h, 日落)
 *   night ：[日落, 24) ∪ [0, 日出 − 0.5h)
 *
 * 若部署到真正实行夏令时的地区，在 SUN_TABLE 上整体加 dstOffset 即可（默认 0）。
 */
const SUN_TABLE = [
  [7.10, 17.00], // 1 月  冬令时
  [6.95, 17.40], // 2 月  冬令时
  [6.40, 18.10], // 3 月  过渡
  [5.60, 18.50], // 4 月  过渡
  [5.10, 19.10], // 5 月  夏令时
  [4.80, 19.30], // 6 月  夏令时
  [4.90, 19.25], // 7 月  夏令时
  [5.30, 18.95], // 8 月  夏令时
  [5.75, 18.35], // 9 月  过渡
  [6.15, 17.55], // 10 月 过渡
  [6.55, 17.05], // 11 月 冬令时
  [7.05, 16.90]  // 12 月 冬令时
]

function celestialMode(date) {
  const d = date || new Date()
  const h = d.getHours() + d.getMinutes() / 60
  const row = SUN_TABLE[d.getMonth()] || [6, 18]
  const rise = row[0]
  const set = row[1]
  if (h >= rise - 0.5 && h < rise + 1) return 'rise'
  if (h >= rise + 1 && h < set - 0.75) return 'day'
  if (h >= set - 0.75 && h < set) return 'set'
  return 'night'
}

/** 问候语 */
function greeting(date) {
  const h = (date || new Date()).getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

const WEEK_CN = ['日', '一', '二', '三', '四', '五', '六']

function pad(n) { return n < 10 ? '0' + n : '' + n }

/** 「10月27日」/「周二」两段，首页问候行拼成「10月27日 周二」盖一枚日期戳。
    拆两段留着给别处按需取用；戳里用 sans 真粗（--sk-sans），
    与手写体的「今天」「几节课」分开 —— 一整行小字楷体在 12px 下必然糊。 */
function dateParts(date) {
  const d = date || new Date()
  return { main: (d.getMonth() + 1) + '月' + d.getDate() + '日', week: '周' + WEEK_CN[d.getDay()] }
}

/** 本周一 00:00 */
function weekStart(date) {
  const d = date || new Date()
  const day = d.getDay() === 0 ? 7 : d.getDay()
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (day - 1))
  return monday
}

/** 一周日期数组 [{ d, w, isToday, n }] */
function weekDays(offsetWeeks) {
  const base = weekStart()
  base.setDate(base.getDate() + (offsetWeeks || 0) * 7)
  const today = new Date()
  const out = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)
    out.push({
      d: d.getDate(),
      w: '一二三四五六日'[i],
      isToday: d.toDateString() === today.toDateString(),
      key: (d.getMonth() + 1) + '/' + d.getDate()
    })
  }
  return out
}

/**
 * 导航栏用的周日期短文本：一律「12日 — 18日」。
 *
 * 旧写法同月只给日号、跨月才带月份（12 — 18 / 10.26 — 11.1），
 * 于是本周与前后周长得不一样 —— 日期是同一件事，不该因为跨没跨月换一张脸。
 * 现在两头都带「日」，不带月份：月份已由上一行的「2026年10月」给出，
 * 跨月那一周读作「26日 — 1日」，末日的月份由周次本身决定，用户翻周时先看到的就是年月的切换。
 *
 * 宽度仍是短式：导航左槽 = 胶囊左沿 − 20 − 右侧按钮组，375pt 上只有百来 px。
 * 「12日 — 18日」约 84px、「26日 — 1日」约 73px，够用；
 * 写成「10月26日 — 11月1日」会被截成省略号。需要完整年月日的场合走 weekRangeText。
 */
function weekRangeShort(offsetWeeks) {
  const base = weekStart()
  base.setDate(base.getDate() + (offsetWeeks || 0) * 7)
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 6)
  return base.getDate() + '日 — ' + end.getDate() + '日'
}

function weekRangeText(offsetWeeks) {
  const base = weekStart()
  base.setDate(base.getDate() + (offsetWeeks || 0) * 7)
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 6)
  return (base.getMonth() + 1) + '月' + base.getDate() + '日 — ' + (end.getMonth() + 1) + '月' + end.getDate() + '日'
}

/** 时间戳 → HH:mm */
function hhmm(v) {
  if (!v) return ''
  const d = v instanceof Date ? v : new Date(v)
  if (isNaN(d.getTime())) return ''
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}

module.exports = {
  metrics,
  initialBg,
  syncBg,
  syncTab,
  celestialMode,
  greeting,
  dateParts,
  weekDays,
  weekRangeText,
  weekRangeShort,
  hhmm,
  WEEK_CN
}
