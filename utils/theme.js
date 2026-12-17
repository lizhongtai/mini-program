/**
 * 主题状态管理（三档：跟随系统 / 深色 / 浅色）
 * ═══════════════════════════════════════════════════════════════════
 *
 * 【为什么需要它】
 *   CSS 变量（var(--token)）只在 **CSS 渲染管线** 里生效。
 *   以下两处拿不到 var()，必须由 JS 主动取到「当前主题下的真实色值」：
 *     ① canvas 2d 的 fillStyle / strokeStyle
 *        —— drawQrcode 的 background / foreground（课次详情签到码、扫码页）
 *     ② wx.showModal / showActionSheet 的 confirmColor
 *        —— 原生弹层不吃 CSS 变量
 *
 * 【档位模型】（本轮扩展为三档）
 *   用户可在「我 → 设置」里选 **跟随系统 / 深色 / 浅色**，选择持久化到 Storage。
 *   存储键 sk_theme_mode，值 'system' | 'dark' | 'light'。
 *     · 未存储过 / 值非法 → 'system'（跟随系统）
 *     · 'system' → 视觉由 **WXSS 媒体查询** 承担（见下）
 *     · 'dark' / 'light' → 视觉由 **class 载体** 承担
 *
 * 【视觉如何被档位接管 —— 两条互不干扰的通道】
 *
 *   ① 「跟随系统」通道 = CSS 媒体查询（零 JS、零闪烁、系统级实时）
 *      styles/sk-theme.wxss 里有
 *          @media (prefers-color-scheme: dark) { page { … } }
 *      官方明确：WXSS 媒体查询 **不受 app.json 的 darkmode 开关影响**。
 *      所以本工程 **刻意不开 darkmode**：
 *        · 开 darkmode 在 Android 上会让系统切主题时 **整个小程序重载**（丢状态）
 *        · 开 darkmode 还会让原生 input/button 跟随系统主题 → 污染登录页
 *      「跟随系统」档 **不挂任何主题 class**，让媒体查询自然生效。
 *
 *   ② 「手动深/浅色」通道 = class 载体
 *      styles/sk-theme-carriers.wxss 里由 tools/_gen-theme-carriers.py 从真值派生：
 *          .sk-theme-light  → 强制浅色
 *          .sk-theme-dark   → 强制深色
 *      它们挂在 components/sk-theme 的根节点上（整页内容的共同祖先）。
 *      CSS 变量的求值规则是「**最近的声明优先**」——
 *      后代节点上重新声明的变量会盖过从 page 继承来的值 → 载体永远压得住 page{}。
 *      同时媒体查询仍在 page{} 上生效，二者不冲突：
 *        · 手动深色 + 系统浅色 → page{} 是浅的，载体把它压成深色 ✔
 *        · 手动浅色 + 系统深色 → page{} 是深的，载体把它压成浅色 ✔
 *
 * 【JS 侧如何知道系统是深是浅】
 *   不开 darkmode ⇒ wx.getSystemInfoSync().theme 恒为 undefined，拿不到。
 *   改用 **CSS 探针**：components/sk-theme 内置一个 0×0 的隐藏元素，
 *   其高度由媒体查询决定（浅色 0px / 深色 1px），JS 用最基础的
 *   SelectorQuery.boundingClientRect() 读出来即可（不依赖 computedStyle）。
 *   探针另加 height 过渡 + bindtransitionend → 系统主题一变就能实时感知。
 *
 * 【维护铁律】
 *   改 sk-theme.wxss 的深色档取值时，**必须同步改这里的 DARK 表**，
 *   否则 canvas 二维码在深色下会是白底黑码糊在暗色弹层里（反之亦然）。
 *   check.js 里有断言守住这条一致性。
 */

const STORAGE_KEY = 'sk_theme_mode'

/** 三个合法档位 */
const MODES = ['system', 'dark', 'light']

/**
 * 浅色档（与 sk-theme.wxss 的 page{} 完全一致）
 * ⚠️ ink2 / ink3 在 2026-10-23 的无障碍整改里重解过：
 *    按**最暗承载面**求解，改动后必须同步这里（check.js 有断言）。
 *    ink3-text 只有 4 个字符的差别，不单列 —— canvas 只用到 ink / ink2 级。
 */
const LIGHT = {
  paper: '#fbf6ea',
  card: '#fffdf8',
  ink: '#3a342c',
  ink2: '#70675b',
  ink3: '#9c8d76',
  red: '#c7452a',
  green: '#517a5d',
  blue: '#55739c',
  yellow: '#e8b64c',
  white: '#fff'
}

/** 深色档（与 sk-theme.wxss 的 @media (prefers-color-scheme: dark) 完全一致） */
const DARK = {
  paper: '#16130f',
  card: '#221f1a',
  ink: '#e8e0d2',
  ink2: '#9a8d7e',
  ink3: '#676156',
  red: '#e07a5f',
  green: '#7fb08d',
  blue: '#8aa9d1',
  yellow: '#e8bd62',
  white: '#e8e0d2'
}

/* ── 订阅者（档位变化时广播，让各载体组件立即刷新）───────────── */
let _listeners = []

/* ── 系统主题缓存（由 sk-theme 组件的 CSS 探针写入）───────────────
 * 不开 darkmode ⇒ 没有 wx.getSystemInfoSync().theme，
 * 只能靠「CSS 媒体查询的副作用」把系统深浅传回 JS。
 * 初始按浅色兜底；探针探测到深色后会立刻纠正并广播。            */
let _sysDark = false
let _sysKnown = false

/** 系统是否为深色（用户未手动指定时的依据） */
function systemIsDark() {
  return !!_sysDark
}

/** 探针是否已探测到过系统主题 */
function systemThemeKnown() {
  return _sysKnown
}

/**
 * 由 CSS 探针回报系统主题。
 * @param {boolean} dark 系统是否为深色
 */
function setSystemTheme(dark) {
  const d = !!dark
  const changed = !_sysKnown || _sysDark !== d
  _sysDark = d
  _sysKnown = true

  // 「跟随系统」已从外观里下线（只留深/浅两档）。
  // 老用户存储里可能还是 'system'：一旦探到系统深浅，就把它落成**当前这一档**并写回，
  // 从此固定不再跟着手机变。
  // 为什么在这里落而不是启动就落：探针回报之前 JS 并不知道系统是深是浅，
  // 那时写死一个值会让深色手机的用户首屏被强行翻成浅色。
  // 落库这一刻 CSS 媒体查询本来就已经把页面画成了同一档，所以看不到跳变。
  if (mode() === 'system') {
    setMode(d ? 'dark' : 'light')   // setMode 内部会 notify，这里不再重复广播
    return
  }

  if (changed) notify()
}

/**
 * 用户选择的档位：'dark' | 'light'
 * 未存储 / 存了非法值 → 'system'（**仅作迁移用的历史值**，见 setSystemTheme 的落库逻辑；
 * 外观面板只提供深/浅两档，探针一回报系统深浅就会把 'system' 落成其中一档）
 */
function mode() {
  try {
    const v = wx.getStorageSync(STORAGE_KEY)
    return MODES.indexOf(v) >= 0 ? v : 'system'
  } catch (e) {
    return 'system'
  }
}

/**
 * 当前实际生效的是否为深色。
 * 优先级：用户手动选择 > 系统偏好。
 */
function isDark() {
  const m = mode()
  if (m === 'dark') return true
  if (m === 'light') return false
  return systemIsDark()
}

/**
 * 当前档位对应的 CSS 载体类名。
 * 挂到「整页内容的共同祖先」上即可让整棵树换档。
 *   · 手动深色 → 'sk-theme-dark'
 *   · 手动浅色 → 'sk-theme-light'
 *   · 跟随系统 → **空串**（不挂任何 class）
 *
 * ⚠️ 为什么跟随系统时不给显式 class：
 *   「跟随系统」的视觉完全交给 styles/sk-theme.wxss 里的
 *   @media (prefers-color-scheme: dark) 承担 —— 那是 CSS 渲染管线原生能力，
 *   **实时、零闪烁、零 JS**，比任何 JS 事件都跟手。
 *   若此时再挂一个 class，反而会用手动值压掉系统媒体查询，
 *   变成「看起来跟随、实际锁死」。
 *
 * ⚠️ custom-tab-bar 的图标换色是另一套机制：
 *   底栏是**独立于 page 节点**的组件实例 → app.wxss 的 `page { --xxx }`
 *   到不了底栏 → 底栏自带一份变量表（custom-tab-bar/tokens.wxss，
 *   由 tools/_gen-theme-carriers.py 生成），其载体 class 名也刻意与
 *   页面载体区分（sk-tb-* vs sk-theme-*），避免与底栏自己的规则撞特异性。
 *   PNG 的 RGB 写死在位图里，只能用 invert/hue-rotate 换色（位图换色铁律：
 *   真机禁 mask-image）。它由 **CSS 媒体查询 + class 压制项** 双轨承担：
 *     · 跟随系统 → @media 生效（图标随系统翻转）
 *     · 手动深色 → .tabs.sk-tb-dark 强制翻转（压过 @media）
 *     · 手动浅色 → .tabs.sk-tb-light 强制 filter:none（压掉 @media 的翻转）
 *   见 custom-tab-bar/index.wxss 末尾三段规则。
 */
function themeClass() {
  const m = mode()
  if (m === 'dark') return 'sk-theme-dark'
  if (m === 'light') return 'sk-theme-light'
  return ''
}

/**
 * custom-tab-bar 专用的载体类名。
 *
 * ⚠️ 为什么不复用 themeClass()：
 *   底栏不在 page 节点内，拿不到 app.wxss 里那 330 个页面令牌；
 *   它用的是 custom-tab-bar/tokens.wxss 里**自己那 10 个**令牌。
 *   若挂 .sk-theme-dark（定义在 app.wxss 全局），会与底栏自己的
 *   .tabs 规则撞特异性，把底栏不需要的 320 个令牌也拖进来。
 *   所以底栏用独立命名空间：sk-tb-light / sk-tb-dark。
 *
 *   跟随系统 → 空串（交给 @media 媒体查询，与页面载体同一策略）。
 */
function tabClass() {
  const m = mode()
  if (m === 'dark') return 'sk-tb-dark'
  if (m === 'light') return 'sk-tb-light'
  return ''
}

/**
 * 设置档位并广播。
 * @param {'system'|'dark'|'light'} m
 */
function setMode(m) {
  if (MODES.indexOf(m) < 0) return
  try {
    wx.setStorageSync(STORAGE_KEY, m)
  } catch (e) {}
  notify()
}

/**
 * 在「深色 ↔ 浅色」之间取反。
 * 注意：这是给「只要一个开关」的场景用的快捷方法；
 *       本工程设置页用的是三段式控件，直接调 setMode 即可。
 */
function toggle() {
  setMode(isDark() ? 'light' : 'dark')
}

/**
 * 订阅档位变化。
 * @param {Function} fn 回调，参数为 { mode, dark, system }
 * @returns {Function} 退订函数
 */
function subscribe(fn) {
  if (typeof fn !== 'function') return function () {}
  _listeners.push(fn)
  return function () {
    const i = _listeners.indexOf(fn)
    if (i >= 0) _listeners.splice(i, 1)
  }
}

/** 页面应使用的底色：手动深/浅档给精确色；仍是「跟随系统」时返回空串，交给 theme.json + 系统深色去画（避免探针未就绪时误刷浅色） */
function pageBg() {
  const m = mode()
  if (m === 'dark') return DARK.paper
  if (m === 'light') return LIGHT.paper
  return ''
}

let _lastNativeSyncKey = ''

/** 同步原生窗口背景色（按页面路由+色值去重，防止切 Tab 瞬间重复触发原生重绘） */
function syncWindowBackground(force) {
  try {
    const dark = isDark()
    const bg = pageBg()
    let route = ''
    let pages = []
    if (typeof getCurrentPages === 'function') {
      pages = getCurrentPages() || []
      const top = pages[pages.length - 1]
      if (top && top.route) route = top.route
    }
    const syncKey = route + '|' + bg + '|' + (dark ? '1' : '0')
    if (bg && (force || syncKey !== _lastNativeSyncKey)) {
      _lastNativeSyncKey = syncKey
      if (typeof wx !== 'undefined' && typeof wx.setBackgroundColor === 'function') {
        wx.setBackgroundColor({
          backgroundColor: bg,
          backgroundColorTop: bg,
          backgroundColorBottom: bg
        })
      }
      if (typeof wx !== 'undefined' && typeof wx.setBackgroundTextStyle === 'function') {
        wx.setBackgroundTextStyle({
          textStyle: dark ? 'light' : 'dark'
        })
      }
    }
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]
      if (p && typeof p.setData === 'function' && p.data && p.data._skBg !== bg) {
        p.setData({ _skBg: bg })
      }
    }
  } catch (e) {}
}

/** 广播档位变化（内部） */
function notify() {
  _lastNativeSyncKey = ''
  syncWindowBackground(true)
  const payload = { mode: mode(), dark: isDark(), system: systemIsDark() }
  _listeners.slice().forEach(function (fn) {
    try {
      fn(payload)
    } catch (e) {}
  })
}

/**
 * 取当前主题下的令牌实际色值
 * @param {string} name 令牌名（paper/card/ink/ink2/ink3/red/green/blue/yellow/white）
 * @returns {string} 十六进制色值（不带 # 也能用，但统一带 #）
 */
function token(name) {
  const table = isDark() ? DARK : LIGHT
  return table[name] || LIGHT[name] || '#3a342c'
}

/** 二维码绘制用的底色 / 墨色（canvas 专用） */
function qrColors() {
  return {
    background: token('card'),
    foreground: token('ink')
  }
}

/**
 * 学员档案「分享卡」的固定配色（canvas 专用）。
 *
 * 为什么是固定值而不是随档位翻转：这张卡是「印出来的一张纸」，
 * 深色档下也保持米色 —— 与封头在深色档仍保持暖亮面同一处理（见 sk-theme.wxss）。
 * 令牌对应关系（改 sk-theme.wxss 时同步这里，同 LIGHT/DARK 的维护铁律）：
 *   paper    ← --sk-warm-13 亮档   card ← --card 亮档
 *   ink/ink2 ← --ink / --ink2     ink3 ← --ink3-text
 *   onPaper  ← --sk-on-warm13     tape ← --tape
 *   red/green/blue ← --red / --green / --blue
 *   amber    ← 状态「迟到」的琥珀（--sk-yellow-text 系）
 *   lineNN   ← --sk-x-line-ink-NN
 */
const SHARE_CARD = {
  paper: '#fdf8ee',
  card: '#fffdf8',
  ink: '#3a342c',
  ink2: '#70675b',
  ink3: '#796d58',
  inkSoft: '#857a66',
  onPaper: '#2a211c',
  red: '#c7452a',
  tape: '#f3e3b8',
  green: '#517a5d',
  amber: '#b98a1f',
  blue: '#55739c',
  fallback: '#9c8d76',
  line22: 'rgba(58, 52, 44, .22)',
  line25: 'rgba(58, 52, 44, .25)',
  line28: 'rgba(58, 52, 44, .28)',
  line35: 'rgba(58, 52, 44, .35)'
}

module.exports = {
  isDark,
  systemIsDark,
  systemThemeKnown,
  setSystemTheme,
  mode,
  setMode,
  toggle,
  themeClass,
  tabClass,
  subscribe,
  syncWindowBackground,
  pageBg,
  token,
  qrColors,
  SHARE_CARD,
  LIGHT,
  DARK,
  MODES,
  STORAGE_KEY
}
