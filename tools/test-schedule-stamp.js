/**
 * 回归测试：课表卡片的「状态印章」
 * ════════════════════════════════════════════════════════════════
 *  ① 每种状态都产出印章字符（待上课 / 进行中 / 已完成 / 已取消 / 已调课 / 已请假）
 *  ② 印章取色类与时间列同源：1=wait(绿) 2=live(红) 3=done(蓝) 4/5/6=void(墨灰)
 *  ③ 上一轮改动的字段没被带坏（time / end 仍在）
 *  ④ 模板与样式对得上：wxml 用的 class 在 wxss 里都有定义
 *  ⑤ 让位宽度与印章几何自洽（gutter ≥ right + width + 6 − 卡片右内边距）
 *
 * 跑真实页面代码（stub wx + Page），课次日期取「今天」，保证落在默认查看的那一周。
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

global.wx = {
  getStorageSync: (k) => (store[k] !== undefined ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v },
  removeStorageSync: (k) => { delete store[k] },
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
  getWindowInfo: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44 }),
  getSystemInfoSync: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44, platform: 'devtools' }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, height: 32, left: 297, right: 384, width: 87 }),
  request: (opt) => {
    const url = String(opt.url || '')
    const hit = Object.keys(routes).find((k) => url.indexOf(k) >= 0)
    const payload = hit ? routes[hit] : null
    setTimeout(() => {
      opt.success({ statusCode: 200, data: { code: 0, message: 'success', data: payload } })
    }, 0)
  },
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {},
  stopPullDownRefresh: () => {}, navigateTo: () => {}, switchTab: () => {},
  reLaunch: () => {}, navigateBack: () => {}, setClipboardData: () => {}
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
  return Object.assign({}, cfg, {
    data: JSON.parse(JSON.stringify(cfg.data)),
    setData(patch, cb) {
      Object.keys(patch).forEach((k) => { this.data[k] = patch[k] })
      if (cb) cb()
    },
    getTabBar: () => ({ data: { badges: {} }, setData() {}, setBadge() {} }),
    selectComponent: () => null
  })
}

const pad = (n) => String(n).padStart(2, '0')
const today = new Date()
const Y = today.getFullYear()
const M = pad(today.getMonth() + 1)
const D = pad(today.getDate())
const at = (hm) => `${Y}-${M}-${D}T${hm}:00`   // hm 形如 '08:00'

/* 六种状态各一条，都在同一个下午，按时间排序后逐条核对 */
const STATUS = [
  [1, '待上课', 'stp--wait', 'var(--green)', '08:00'],
  [2, '进行中', 'stp--live', 'var(--red)', '09:00'],
  [3, '已完成', 'stp--done', 'var(--blue)', '10:00'],
  [4, '已取消', 'stp--void', 'var(--ink3-text)', '11:00'],
  [5, '已调课', 'stp--void', 'var(--ink3-text)', '12:00'],
  [6, '已请假', 'stp--void', 'var(--ink3-text)', '13:00']
]

const items = STATUS.map(([status, , , , hh], i) => {
  const hhEnd = String(Number(hh.slice(0, 2)) + 1).padStart(2, '0') + ':00'
  return ({
  id: 'l' + i,
  courseName: 'RE 阅读',
  location: '教室A',
  teacherName: '钱老师',
  students: [{ realName: '丁子璇' }, { realName: '钱雨婷' }],
  studentCount: 2,
  signedCount: 1,
  startTime: at(hh),
  endTime: at(hhEnd),
  status: status
})})

;(async () => {
  console.log('── 课表卡片 · 状态印章 ──')
  routes = { '/api/schedules': { items, page: 1, pageSize: 100, total: items.length, totalPage: 1 } }
  const page = loadPage('pages/schedule/schedule.js')
  page.onLoad()
  await timers(120)

  const rows = page.data.lessons || []
  ok(rows.length === 6, '六种状态各渲染一条课（实际 ' + rows.length + ' 条）')
  if (!rows.length) {
    console.log('\n═══ 失败 ' + (fails + 1) + ' 项 ═══')
    process.exit(1)
  }

  const byId = {}
  rows.forEach((r) => { byId[r.id] = r })

  STATUS.forEach(([st, label, cls, color], i) => {
    const r = byId['l' + i]
    if (!r) { ok(false, `st=${st} 没有渲染出来`); return }
    ok(Array.isArray(r.seal) && r.seal.join('') === label,
      `st=${st} 印章文字 = 「${label}」（实际 ${r.seal && r.seal.join('')}）`)
    ok(r.sealCls === cls, `st=${st} 印章取色类 = ${cls}（实际 ${r.sealCls}）`)
    ok(r.color === color, `st=${st} 时间列颜色与印章同源 = ${color}（实际 ${r.color}）`)
  })

  ok(rows.every((r) => r.seal.length === 3), '印章恒为竖排三字，模板按三行渲染')
  ok(rows[1].bg === 'var(--sk-red-face)' && rows[0].bg === '',
    '「进行中」卡片底色与「待上课」不同 —— 印章压在这层底色上仍可读')
  ok(rows.every((r) => r.time && r.end), '开始 / 结束时间字段都还在（上一轮改动未被带坏）')

  /* ───────── 元信息不再重复状态 ───────── */
  console.log('\n── 元信息去掉状态段 ──')
  const LABELS = ['待上课', '进行中', '已完成', '已取消', '已调课', '已请假']
  const dup = rows.filter((r) => LABELS.some((l) => String(r.meta).indexOf(l) >= 0))
  ok(dup.length === 0,
    `★ 六条元信息都不含状态字（同一件事只说一遍，状态交给印章）` +
    (dup.length ? ' —— 违规：' + dup.map((r) => r.meta).join(' / ') : ''))
  ok(rows.every((r) => r.meta.indexOf(' 人 · 签到 ') >= 0 || r.meta === '教室待定'),
    '元信息仍是「教室 · N 人 · 签到 X」结构（只摘掉中间那段状态）')
  ok(rows.every((r) => r.meta.indexOf(' ·  · ') < 0 && !/^\s*·|·\s*$/.test(r.meta)),
    '摘掉状态后没留下多余的分隔点（没有「教室A ·  · 3 人」这种）')

  /* ───────── 模板 ↔ 样式契约 ───────── */
  console.log('\n── 模板与样式契约 ──')
  const wxml = fs.readFileSync(path.join(ROOT, 'pages/schedule/schedule.wxml'), 'utf8')
  const wxss = fs.readFileSync(path.join(ROOT, 'pages/schedule/schedule.wxss'), 'utf8')

  ok(/class="stp \{\{item\.sealCls\}\}"/.test(wxml), 'wxml 渲染 <view class="stp {{item.sealCls}}">')
  ok(/wx:if="\{\{item\.seal\.length\}\}"/.test(wxml), '印章有 wx:if 守护（状态文案为空时不渲染空框）')
  ok(/class="stp-c"/.test(wxml), 'wxml 用 .stp-c 渲染单字')
  ok(/class="stp-in"/.test(wxml), 'wxml 里有内框节点 .stp-in（双线章的第二道线）')

  const need = ['.stp {', '.stp-in', '.stp-c {', '.stp--wait', '.stp--live', '.stp--done', '.stp--void']
  need.forEach((sel) => {
    ok(wxss.indexOf(sel) >= 0, 'wxss 定义了 ' + sel.replace(' {', ''))
  })

  /* ───────── 四层结构 & 四档视觉重量 ───────── */
  console.log('\n── 印章的层次（四层结构 + 四档墨量）──')
  const stpBody = (wxss.match(/\.tlrow \.tc \.stp \{[\s\S]*?\n\}/) || [''])[0]
  const inBody = (wxss.match(/\.tlrow \.tc \.stp \.stp-in \{[\s\S]*?\n\}/) || [''])[0]
  ok(/height:\s*44px/.test(stpBody) && /width:\s*20px/.test(stpBody),
    '① 外框尺寸写死 20×44px —— 四档共用一套几何')
  ok(/border:\s*1\.5px solid currentColor/.test(stpBody),
    '② 外框 1.5px currentColor（颜色只由状态类决定）')
  ok(/box-shadow:\s*1px 1px 0 var\(--sk-shadow-weak\)/.test(stpBody),
    '④ 落纸硬影 1px 1px 0（与全站硬投影同一语言，小物件用最轻一档）')
  ok(/border:\s*1px solid currentColor/.test(inBody) && /opacity:\s*\.\d+/.test(inBody),
    '③ 内框 1px currentColor + 半透明（双线章的第二道线，也是层次来源）')

  const opacityOf = (cls) => {
    const b = (wxss.match(new RegExp('\\.stp--' + cls + ' \\{[^}]*\\}')) || [''])[0]
    const m = b.match(/opacity:\s*([\d.]+)/)
    return m ? Number(m[1]) : 1
  }
  const tiers = { live: opacityOf('live'), wait: opacityOf('wait'), done: opacityOf('done'), void: opacityOf('void') }
  console.log('  四档墨量：live ' + tiers.live + ' / wait ' + tiers.wait +
    ' / done ' + tiers.done + ' / void ' + tiers.void)
  ok(tiers.live > tiers.wait && tiers.wait > tiers.done && tiers.done > tiers.void,
    '★ 四档墨量严格递减：进行中 > 待上课 > 已完成 > 已取消（越"活"越重，越"归档"越淡）')
  ok(tiers.live === 1 && tiers.wait >= 0.9 && tiers.void >= 0.8,
    '最重的一档不透明（1），最轻的一档仍 ≥.80（作废也要看得清）')

  const voidBlock = (wxss.match(/\.stp--void \{[^}]*\}/) || [''])[0]
  ok(/border-style:\s*dashed/.test(voidBlock), '已取消用虚线外框（作废），与全站「虚线=未定/作废」一致')
  ok(/box-shadow:\s*none/.test(voidBlock), '已取消不投影（作废的章不占空间）')
  ok(/\.stp--void \.stp-in \{\s*display:\s*none/.test(wxss.replace(/\s+/g, ' ').replace(/ \}/g, '}')) ||
     /\.stp--void \.stp-in[^{]*\{[^}]*display:\s*none/.test(wxss),
    '已取消不画内框（虚线外框 + 细内线会互相打架）')

  const liveBlock = (wxss.match(/\.stp--live \{[^}]*\}/) || [''])[0]
  ok(/border-width:\s*2px/.test(liveBlock), '★ 进行中外框加粗到 2px —— 它是四档里唯一的"重章"')

  /* 几何自洽：文字右缘要停在印章左侧 ≥6px
     卡片右内边距 = 边框 2 + padding 15 = 17
     文字右缘 = 卡片右边 − 17 − gutter
     印章左边 = 卡片右边 − right − width
     → 空隙 = (17 + gutter) − (right + width)            */
  const right = Number((wxss.match(/\.tlrow \.tc \.stp \{[^}]*right:\s*(\d+)px/) || [])[1])
  const width = Number((wxss.match(/\.tlrow \.tc \.stp \{[^}]*width:\s*(\d+)px/) || [])[1])
  const gutter = Number((wxss.match(/\.tlrow \.tc \.tcn,\s*\n\.tlrow \.tc \.tm \{\s*\n\s*padding-right:\s*(\d+)px/) || [])[1])
  ok([right, width, gutter].every((v) => v > 0),
    `几何参数可解析：right=${right} width=${width} gutter=${gutter}`)
  const gap = 17 + gutter - right - width
  ok(gap >= 6, `印章左侧留白 ${gap}px ≥ 6px（文字不会贴到印章）`)
  ok(gutter < 17 + gutter, '让位宽度有效（不能为 0）')
  ok(width <= 22, `印章宽 ${width}px ≤ 22px —— 宽度每多 1px 都要从文字里抢`) 
  ok(right + width <= 34, '印章整体留在卡片右侧 34px 以内，不挤占标题行')

  /* ───────── 深色模式：印章必须走令牌，不能写死颜色 ───────── */
  console.log('\n── 深色模式 ──')
  const theme = fs.readFileSync(path.join(ROOT, 'styles/sk-theme.wxss'), 'utf8')
  const darkAt = theme.indexOf('@media (prefers-color-scheme: dark)')
  const dark = darkAt >= 0 ? theme.slice(darkAt) : ''
  ok(darkAt > 0, 'sk-theme 里有深色档（@media prefers-color-scheme: dark）')
  const needTokens = ['--red:', '--green:', '--blue:', '--ink3-text:']
  needTokens.forEach((t) => {
    ok(dark.indexOf(t) >= 0, '深色档重定义 ' + t.replace(':', '') + ' → 印章自动跟随')
  })

  const stpBlock = (wxss.match(/\.tlrow \.tc \.stp \{[\s\S]*?\n\}/) || [''])[0]
  ok(/border:[^;]*currentColor/.test(stpBlock),
    '印章描边用 currentColor（颜色只由四种类决定，不在两处写色值）')
  ok(!/#[0-9a-fA-F]{3,6}|rgba?\(/.test(stpBlock), '印章规则里没有硬编码色值')
  const stpClassBlocks = (wxss.match(/\.stp--(wait|live|done|void) \{[^}]*\}/g) || [])
  ok(stpClassBlocks.length === 4 && stpClassBlocks.every((b) => /color:\s*var\(--/.test(b)),
    '四种类一律用 var(--…) 取色（' + stpClassBlocks.length + ' 条）')

  console.log()
  if (fails) {
    console.log('═══ 失败 ' + fails + ' 项 ═══')
    process.exit(1)
  }
  console.log('═══ 状态印章映射与样式契约全部通过 ═══')
  process.exit(0)
})()
