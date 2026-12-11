/* 登录页 GLTTT 消失时机 回归测试（2026-10-22）
 * ────────────────────────────────────────────────────────────
 * 需求：底部大 GLTTT（.brand）应与「用户名/密码输入框弹出」同一时刻开始消失。
 * 原缺陷：settled 推迟到 finishIntro(2450ms) 才置位 → 输入框 2260ms 已弹出，
 *         底部 GLTTT 仍杵在屏幕最底部。
 *
 * 本测试：
 *  ① 静态扫描 login.js 的时间轴，确认 settled 与 fieldsOn 在同一 timer 内
 *  ② 实跑时间轴（stub wx + 虚拟时钟），断言两者的置位时刻一致
 *  ③ 断言动画参数未被改动（transition 时长/缓动与改造前逐字节一致）
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const LOGIN = path.join(ROOT, 'pages/auth/login/login.js')
const LOGIN_WXSS = path.join(ROOT, 'pages/auth/login/login.wxss')

let fails = 0
function ok(cond, msg) {
  if (cond) console.log('[OK] ' + msg)
  else { console.log('[FAIL] ' + msg); fails++ }
}

/* ═══════ 1. 静态扫描 ═══════ */
console.log('── 静态扫描 login.js ──')
const src = fs.readFileSync(LOGIN, 'utf8')

// 找所有 this.later(...) 的时刻与内容
const calls = []
const re = /this\.later\(\s*\(\)\s*=>\s*\{([\s\S]*?)\}\s*,\s*(\d+)\s*\)/g
let m
while ((m = re.exec(src)) !== null) {
  calls.push({ body: m[1], at: Number(m[2]) })
}
ok(calls.length >= 6, '识别到时间轴节点 ' + calls.length + ' 个')

const settledCall = calls.find((c) => /settled\s*:\s*true/.test(c.body))
const fieldsCall = calls.find((c) => /fieldsOn\s*:\s*true/.test(c.body))
ok(!!settledCall, '存在置位 settled 的时间轴节点')
ok(!!fieldsCall, '存在置位 fieldsOn 的时间轴节点')
if (settledCall && fieldsCall) {
  ok(settledCall.at === fieldsCall.at,
    '★ settled 与 fieldsOn 在同一时刻触发（' + settledCall.at + 'ms）')
  ok(settledCall.body.includes('fieldsOn'),
    '★ 两者在同一个 setData 回调内（同帧生效）')
}

/* ═══════ 2. 实跑时间轴 ═══════ */
console.log('── 实跑时间轴 ──')

// 虚拟时钟
let now = 0
const timers = []
global.setTimeout = (fn, ms) => { timers.push({ at: now + (ms || 0), fn }); return timers.length }
global.clearTimeout = () => {}

const store = {}
global.wx = {
  getSystemInfoSync: () => ({ statusBarHeight: 40, screenWidth: 375 }),
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = v },
  removeStorageSync: (k) => { delete store[k] },
  showToast: () => {},
  showModal: () => {},
  reLaunch: () => {},
  login: () => {}
}
global.getApp = () => ({ globalData: {} })

// 捕获 Page 定义
let pageDef = null
global.Page = (d) => { pageDef = d }
require(LOGIN)

ok(!!pageDef, 'login.js 成功注册 Page')

// 构造页面实例
const data = Object.assign({}, pageDef.data)
let lastSet = {}
const inst = {
  data,
  setData(patch) { Object.assign(this.data, patch); lastSet = patch },
  _timers: []
}
// 把 Page 定义里的所有方法挂到实例上（login.js 内部用 this.xxx 调用）
Object.keys(pageDef).forEach((k) => {
  if (typeof pageDef[k] === 'function') inst[k] = pageDef[k].bind(inst)
})
inst.later = function (fn, ms) {
  const id = setTimeout(fn, ms)
  this._timers.push(id)
  return id
}

inst.onLoad()
inst.onReady()

// 推进虚拟时钟，记录每个时刻的状态
const log = []
let guard = 0
while (timers.length && guard++ < 500) {
  timers.sort((a, b) => a.at - b.at)
  const t = timers.shift()
  now = t.at
  t.fn()
  log.push({ at: now, data: Object.assign({}, inst.data) })
}

const fieldsAt = log.find((l) => l.data.fieldsOn === true)
const settledAt = log.find((l) => l.data.settled === true)
ok(!!fieldsAt, '输入框（fieldsOn）在时间轴上被置位')
ok(!!settledAt, 'GLTTT 切换（settled）在时间轴上被置位')
if (fieldsAt && settledAt) {
  ok(fieldsAt.at === settledAt.at,
    '★ 运行时：输入框弹出与 GLTTT 消失同一帧（' + fieldsAt.at + 'ms）')
}

// 顺序校验：在 fieldsOn 之前 bottom GLTTT 不该已经 off
const before = log.find((l) => l.at < (fieldsAt ? fieldsAt.at : 1e9))
ok(before && before.data.settled !== true,
  '★ 输入框弹出之前 GLTTT 仍在（不是提前消失）')

// finishIntro 兜底：跳过动画直接 skipIntro 后 settled 也应为 true
const inst2 = {
  data: Object.assign({}, pageDef.data),
  setData(patch) { Object.assign(this.data, patch) },
  _timers: []
}
Object.keys(pageDef).forEach((k) => {
  if (typeof pageDef[k] === 'function') inst2[k] = pageDef[k].bind(inst2)
})
inst2.later = function (fn, ms) { const id = setTimeout(fn, ms); this._timers.push(id); return id }
inst2.onLoad()
pageDef.skipIntro.call(inst2)
ok(inst2.data.settled === true, '兜底路径 skipIntro 也会置位 settled（GLTTT 仍会消失）')
ok(inst2.data.fieldsOn === true, '兜底路径 skipIntro 会置位 fieldsOn')

/* ═══════ 3. 动画参数未被改动 ═══════ */
console.log('── 动画参数（不得改动）──')
const wxss = fs.readFileSync(LOGIN_WXSS, 'utf8')

function ruleBody(sel) {
  // 精确匹配选择器列表中的某一项（避免 .brand 误匹配 .brand--off）
  const re2 = /([^{}]*)\{([^{}]*)\}/g
  let mm
  while ((mm = re2.exec(wxss)) !== null) {
    const sels = mm[1].split(',').map((s) => s.trim())
    if (sels.indexOf(sel) >= 0) return mm[2]
  }
  return ''
}

// .brand：淡出动画参数
const brandBody = ruleBody('.brand')
ok(/transition:\s*opacity\s+\.4s\s+ease/.test(brandBody),
  '.brand 淡出 transition 仍为 opacity .4s ease（未改）')
ok(/opacity:0/.test(ruleBody('.brand--off')), '.brand--off 仍是 opacity:0')

// .topbar：浮现动画参数
const topBody = ruleBody('.topbar')
ok(/transition:opacity\s+\.48s\s+ease\s+\.12s,transform\s+\.48s\s+ease\s+\.12s/.test(topBody),
  '.topbar 浮现 transition 仍为 .48s ease .12s（未改）')

// .buddy：缩放动画参数
const buddyBody = ruleBody('.buddy')
ok(/transition:transform\s+\.48s\s+cubic-bezier\(\.22,1,\.36,1\)/.test(buddyBody),
  '.buddy 缩放 transition 仍为 .48s cubic-bezier(.22,1,.36,1)（未改）')

console.log('')
if (fails) { console.log('═══ 失败 ' + fails + ' 项 ═══'); process.exit(1) }
console.log('═══ GLTTT 消失时机 全部通过 ═══')
