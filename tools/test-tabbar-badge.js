/* 底部导航栏角标常驻 + 选中态指示器 回归测试
 * ────────────────────────────────────────────────────────────
 * 覆盖：
 *  ① 角标跨页常驻：在「今日」页写角标 → 切到「课表」页仍能读到（根因回归）
 *  ② 未选中项的角标淡化态类存在，选中项为强调态
 *  ③ 退出登录后角标清空
 *  ④ 选中态红色小横线指示器规则仍在（.tab.on::after）
 *  ⑤ 底部半透明毛玻璃保留
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const TABBAR = path.join(ROOT, 'custom-tab-bar')

let fails = 0
function ok(cond, msg) {
  if (cond) console.log('[OK] ' + msg)
  else { console.log('[FAIL] ' + msg); fails++ }
}

/* ═══════ 1. 角标共享状态逻辑（用 wx stub 跑真模块） ═══════ */
console.log('── 角标共享状态 ──')

const store = {}
global.wx = {
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = v },
  removeStorageSync: (k) => { delete store[k] }
}
global.getApp = () => global.__app
global.__app = { globalData: {} }

const badge = require(path.join(ROOT, 'utils/badge.js'))

ok(badge.SLOT.HOMEWORK === 2 && badge.SLOT.NOTICE === 3,
  'SLOT 常量正确（作业=2 通知=3）')

// 模拟「今日」页：写角标 → 推给自己的 tab-bar 实例
badge.set(badge.SLOT.HOMEWORK, 5)
badge.set(badge.SLOT.NOTICE, 12)
const mapToday = badge.all()
ok(mapToday[2] === 5 && mapToday[3] === 12, '角标写入共享态（作业 5 / 通知 12）')

// 模拟「课表」页：它是**另一个** tab-bar 实例，badges 初始为空
let scheduleTabBarData = { badges: {} }
const schedulePage = {
  getTabBar: () => ({ data: scheduleTabBarData, setData: (p) => { scheduleTabBarData = Object.assign({}, scheduleTabBarData, p) } })
}
badge.apply(schedulePage)
ok(scheduleTabBarData.badges[2] === 5 && scheduleTabBarData.badges[3] === 12,
  '★ 切到「课表」页后角标仍在（跨页常驻，原缺陷已修）')

// 模拟「我」页
let mineTabBarData = { badges: {} }
badge.apply({ getTabBar: () => ({ data: mineTabBarData, setData: (p) => { mineTabBarData = Object.assign({}, mineTabBarData, p) } }) })
ok(mineTabBarData.badges[2] === 5 && mineTabBarData.badges[3] === 12,
  '切到「我」页后角标仍在')

// >99 折叠
badge.set(badge.SLOT.NOTICE, 150)
ok(badge.all()[3] === 99, '角标 >99 折叠为 99')

// <=0 清除
badge.set(badge.SLOT.NOTICE, 0)
ok(badge.all()[3] === undefined, '角标 <=0 时清除')

// 退出登录清空
badge.set(badge.SLOT.HOMEWORK, 3)
badge.clear()
ok(Object.keys(badge.all()).length === 0, '退出登录后角标清空')

// Storage 兜底：模拟冷启动（globalData 空）
global.__app = { globalData: {} }
store['sk-tab-badges'] = { 2: 8, 3: 2 }
ok(badge.all()[2] === 8, '冷启动从 Storage 恢复角标（防闪空）')

/* ═══════ 2. WXML 结构 ═══════ */
console.log('── WXML 结构 ──')
const wxml = fs.readFileSync(path.join(TABBAR, 'index.wxml'), 'utf8')
ok(/tb-badge/.test(wxml), 'WXML 含角标节点 tb-badge')
ok(/badges\[index\]/.test(wxml), 'WXML 角标读取 badges[index]')
ok(/tb-badge--dim/.test(wxml), 'WXML 含「未选中淡化」状态类 tb-badge--dim')
ok(/tb-badge--on/.test(wxml), 'WXML 含「选中强调」状态类 tb-badge--on')

/* ═══════ 3. WXSS 规则 ═══════ */
console.log('── WXSS 规则 ──')
const wxss = fs.readFileSync(path.join(TABBAR, 'index.wxss'), 'utf8')
ok(/\.tab\.on::after/.test(wxss), '选中态红色小横线指示器 .tab.on::after 仍在')
ok(/backdrop-filter\s*:\s*blur\(/.test(wxss), '底部毛玻璃 backdrop-filter 保留')
ok(/--sk-x-veil-97/.test(wxss), '底部半透明底色令牌保留')
ok(/\.tb-badge/.test(wxss), 'WXSS 含角标样式')
ok(/opacity\s*:\s*0?\.?\d+/.test(wxss), 'WXSS 含透明度控制（未选中淡化）')

// 淡化态：角标在未选中时缩小 + 降不透明度
const dimRule = wxss.match(/\.tb-badge[^{]*dim[^{]*\{[^}]*\}/i)
ok(!!dimRule, 'WXSS 含角标淡化态规则')
if (dimRule) {
  const body = dimRule[0]
  ok(/opacity/.test(body), '淡化态降不透明度')
  ok(/transform\s*:\s*scale/.test(body), '淡化态缩小')
}

/* ═══════ 4. 各 tab 页 onShow 回填 ═══════ */
console.log('── 各 tab 页回填 ──')
const tabs = ['home', 'schedule', 'homework', 'notice', 'mine']
tabs.forEach((t) => {
  const src = fs.readFileSync(path.join(ROOT, 'pages', t, t + '.js'), 'utf8')
  const hasRequire = /require\(['"]\.\.\/\.\.\/utils\/badge['"]\)/.test(src)
  const hasApply = /badge\.apply\(this\)/.test(src)
  ok(hasRequire && hasApply, `pages/${t}/${t}.js 已 require badge 且 onShow 调用 badge.apply(this)`)
})

/* ═══════ 5. 退出登录清角标 ═══════ */
console.log('── 退出登录 ──')
const mineSrc = fs.readFileSync(path.join(ROOT, 'pages', 'mine', 'mine.js'), 'utf8')
ok(/badge\.clear\(\)/.test(mineSrc), 'mine.js 退出登录时调用 badge.clear()')

console.log('')
if (fails) { console.log('═══ 失败 ' + fails + ' 项 ═══'); process.exit(1) }
console.log('═══ 角标常驻 + 选中态指示器 全部通过 ═══')
