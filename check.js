/**
 * sketchbook-native 静态自检：
 *   1. JS 语法（node --check）
 *   2. JSON 可解析
 *   3. WXML 标签配平
 *   4. WXML 里 bind/catch 的事件在同名 JS 或组件里必须有实现（防空转按钮）
 *   5. navigateTo/switchTab/reLaunch 路由必须已注册
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const ROOT = __dirname
let errors = 0
const warn = (m) => { console.log('  [WARN] ' + m) }
const fail = (m) => { console.log('  [FAIL] ' + m); errors++ }

function walk(dir, out) {
  fs.readdirSync(dir).forEach((f) => {
    const p = path.join(dir, f)
    const st = fs.statSync(p)
    if (st.isDirectory()) {
      if (f === 'node_modules' || f === 'dist') return
      walk(p, out)
    } else out.push(p)
  })
  return out
}

const files = walk(ROOT, [])

/* ---------- 1. JS / JSON ---------- */
console.log('== JS / JSON 语法 ==')
files.filter((f) => f.endsWith('.js')).forEach((f) => {
  try {
    execSync(`node --check "${f}"`, { stdio: 'pipe' })
  } catch (e) {
    fail('JS 语法: ' + path.relative(ROOT, f) + '\n' + String(e.stderr))
  }
})
files.filter((f) => f.endsWith('.json')).forEach((f) => {
  try { JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { fail('JSON: ' + path.relative(ROOT, f) + ' ' + e.message) }
})

/* ---------- 1b. require 相对路径必须解析到真实模块 ----------
   ⚠️ 这条断言是「底部导航栏整体消失」的回归门禁。
   教训：custom-tab-bar 在项目根下**一层**，把 require 写成
   两个点上跳 + utils/theme（即 ../../utils/theme）会跳出项目根
   （sketchbook-native/ → miniapp/，那里没有 utils/）→
   模块加载抛错 → Component() 不执行 → 微信框架拿不到自定义底栏 →
   整条导航栏不渲染（看起来就是「消失了」，而不是样式错）。
   pages/* 下的页面才用两个点上跳（它们在两层深）。 */
console.log('== require 相对路径可解析 ==')
{
  const reqRe = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g
  let reqOk = true
  files.filter((f) => f.endsWith('.js') && !path.basename(f).startsWith('.')).forEach((f) => {
    const src = fs.readFileSync(f, 'utf8')
    const dir = path.dirname(f)
    let m
    while ((m = reqRe.exec(src))) {
      const rel = m[1]
      const target = path.resolve(dir, rel)
      const hit = [target, target + '.js', target + '.json'].some((p) => fs.existsSync(p))
      if (!hit) {
        reqOk = false
        fail('require 断链: ' + path.relative(ROOT, f) + " → require('" + rel + "') 解析不到模块")
      }
    }
  })
  if (reqOk) console.log('  [OK] 全部 require 相对路径可解析')
}

/* ---------- app.json 页面与路由 ---------- */
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'))
const pages = new Set(appJson.pages)
const tabs = new Set((appJson.tabBar && appJson.tabBar.list || []).map((t) => t.pagePath))

/* ---------- 2/3/4. WXML ---------- */
console.log('== WXML 配平 / 事件 / 路由 ==')
const routeRe = /(?:navigateTo|redirectTo|reLaunch)\s*:\s*\{\s*url\s*:\s*['"`]([^'"`?]+)/g
const tabRe = /switchTab\s*:\s*\{\s*url\s*:\s*['"`]([^'"`?]+)/g

files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  // 先剥掉 WXML 注释（注释里的示例标签如 <input> 不参与配平）
  const src = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
  const rel = path.relative(ROOT, f)

  // 标签配平（自定义组件与 view/text 等统一按 <tag> 与 </tag> / 自闭合计数）
  const open = (src.match(/<[a-zA-Z][\w-]*(?=[\s>])/g) || []).length
  const close = (src.match(/<\/[a-zA-Z][\w-]*>/g) || []).length
  const selfClose = (src.match(/<[a-zA-Z][\w-]*[^<>]*\/>/g) || []).length
  // input/image 等常写自闭合；open 计数会把自闭合也算进去
  if (open - selfClose !== close) {
    fail(`标签配平 ${rel}: open(open-self) ${open - selfClose} vs close ${close}`)
  }

  // 事件实现检查
  const jsPath = f.replace(/\.wxml$/, '.js')
  const compJs = f.replace(/pages\/([^/]+)\/([^/]+)\.wxml$/, 'components/$1/$2.js')
  let js = ''
  if (fs.existsSync(jsPath)) js = fs.readFileSync(jsPath, 'utf8')
  else if (fs.existsSync(compJs)) js = fs.readFileSync(compJs, 'utf8')

  const evRe = /(?:bind|catch)(?:[a-z:]+)?=["'{]([^"'}]+)/g
  let m
  const missing = new Set()
  while ((m = evRe.exec(src))) {
    const names = m[1].split(/\s+/)
    names.forEach((raw) => {
      const name = raw.trim()
      if (!name || name.startsWith('{{')) return
      if (!js) { missing.add(name); return }
      const re = new RegExp('(?:^|[\\s,{])' + name.replace(/[$]/g, '\\$') + '\\s*[:(]')
      if (!re.test(js)) missing.add(name)
    })
  }
  if (missing.size) fail('事件未实现 ' + rel + ': ' + [...missing].join(', '))

  // 路由存在性（从对应 JS 检查）
  const jsSrc = js || ''
  let r1
  const rre = /(?:navigateTo|redirectTo|reLaunch)\s*\(\s*\{\s*url\s*:\s*([^)}]+)\}\s*\)/g
  while ((r1 = rre.exec(jsSrc))) {
    const expr = r1[1]
    const lit = expr.match(/['"`]([^'"`]+)['"`]/)
    if (!lit) continue // 拼接的 url 跳过（openSearchRow 等）
    const p = lit[1].split('?')[0].replace(/^\//, '')
    if (!pages.has(p)) fail('路由未注册 ' + rel + ' → ' + p)
  }
  let r2
  while ((r2 = tabRe.exec(jsSrc))) {
    const lit = r2[1].match(/['"`]([^'"`]+)['"`]/)
    if (!lit) continue
    const p = lit[1].split('?')[0].replace(/^\//, '')
    if (!tabs.has(p)) fail('switchTab 非 tab 页 ' + rel + ' → ' + p)
  }
})

/* ---------- 6. Phase 2 令牌一致性 ---------- */
console.log('== 令牌一致性（Phase 2）==')

const THEME_WXSS = path.join(ROOT, 'styles', 'sk-theme.wxss')
const THEME_JS = path.join(ROOT, 'utils', 'theme.js')

// 6.1 utils/theme.js 的 LIGHT / DARK 镜像必须与 sk-theme.wxss 完全一致
//     —— canvas 与原生弹层拿不到 var()，全靠这份镜像，
//     两边不同步就会出现「深色下二维码白底黑码糊在暗色弹层里」。
if (fs.existsSync(THEME_WXSS) && fs.existsSync(THEME_JS)) {
  const wxss = fs.readFileSync(THEME_WXSS, 'utf8')
  const tjs = fs.readFileSync(THEME_JS, 'utf8')

  // 切出浅色 page{} 块与深色 @media 块
  const darkStart = wxss.indexOf('@media (prefers-color-scheme: dark)')
  const lightPart = darkStart > 0 ? wxss.slice(0, darkStart) : wxss
  const darkPart = darkStart > 0 ? wxss.slice(darkStart) : ''

  const readTokens = (src) => {
    const map = {}
    const re = /--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g
    let m
    while ((m = re.exec(src))) map[m[1]] = m[2].toLowerCase()
    return map
  }
  const lightTok = readTokens(lightPart)
  const darkTok = readTokens(darkPart)

  // utils/theme.js 里的 LIGHT / DARK 字面量
  const readJsTable = (name) => {
    const i = tjs.indexOf('const ' + name + ' = {')
    if (i < 0) return null
    const j = tjs.indexOf('}', i)
    const body = tjs.slice(i, j)
    const map = {}
    const re = /([a-z0-9]+)\s*:\s*'(#[0-9a-fA-F]{3,8})'/g
    let m
    while ((m = re.exec(body))) map[m[1]] = m[2].toLowerCase()
    return map
  }
  const jsLight = readJsTable('LIGHT')
  const jsDark = readJsTable('DARK')

  if (!jsLight || !jsDark) {
    fail('utils/theme.js 缺少 LIGHT / DARK 主题镜像')
  } else {
    // JS 名 → WXSS 令牌名
    const PAIR = {
      paper: 'paper', card: 'card', ink: 'ink', ink2: 'ink2', ink3: 'ink3',
      red: 'red', green: 'green', blue: 'blue', yellow: 'yellow', white: 'sk-white'
    }
    Object.keys(PAIR).forEach((k) => {
      const tk = PAIR[k]
      const lw = lightTok[tk]
      const dw = darkTok[tk]
      if (!lw) return fail('sk-theme.wxss 缺少浅色令牌 --' + tk)
      if (!dw) return fail('sk-theme.wxss 缺少深色令牌 --' + tk)
      if (jsLight[k] !== lw) fail('theme.js LIGHT.' + k + ' = ' + jsLight[k] + ' ≠ wxss ' + lw)
      if (jsDark[k] !== dw) fail('theme.js DARK.' + k + ' = ' + jsDark[k] + ' ≠ wxss ' + dw)
    })
  }
}

// 6.2 非登录区不得残留硬编码颜色（data-URI / mask 的 #000 除外）
// sk-theme-carriers.wxss 是「令牌真值的副本」（由 _gen-theme-carriers.py 生成），
// 里面 300+ 条声明**本身就是颜色字面量**，扫它只会产出假阳性。
const LOGIN_EXCLUDE = /auth[\\/]login|mood-buddy|sk-theme(-carriers)?\.wxss|tokens\.wxss/
// 合法例外：
//   · utils/theme.js      —— 它本身就是「令牌 → 字面量」的镜像，天然含字面量
//   · weapp.qrcode.min.js —— 第三方压缩库，不改
//   · .tmp-qrfit.js        —— 临时脚本
//   · utils/qrfit.js       —— 同上（若含示例色）
const COLOR_EXCLUDE = /utils[\\/]theme\.js|weapp\.qrcode\.min\.js|\.tmp-|utils[\\/]qrfit\.js/
const COLOR_RE = /rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+\s*)?\)|#[0-9a-fA-F]{3,8}\b/g
files
  .filter((f) => f.endsWith('.wxss') || f.endsWith('.js'))
  .filter((f) => !LOGIN_EXCLUDE.test(f))
  .filter((f) => !COLOR_EXCLUDE.test(f))
  .filter((f) => !/\.bak\.orig$/.test(f))
  .filter((f) => !/[\\/]tools[\\/]/.test(f))
  .forEach((f) => {
    const src = fs.readFileSync(f, 'utf8')
    const lines = src.split('\n')
    // 逐行跟踪是否处于 /* */ 块注释内（块注释的续行也要跳过）
    let inBlock = false
    lines.forEach((l, i) => {
      let code = l
      if (inBlock) {
        const end = code.indexOf('*/')
        if (end >= 0) {
          code = code.slice(end + 2)
          inBlock = false
        } else {
          code = ''
        }
      }
      if (!inBlock) {
        // 整行注释
        if (/^\s*(\/\/|\*)/.test(code)) { code = '' }
        else {
          // 行内块注释：从 /* 到 */（可能跨行）
          const open = code.indexOf('/*')
          if (open >= 0) {
            const close = code.indexOf('*/', open + 2)
            if (close >= 0) {
              code = code.slice(0, open) + ' ' + code.slice(close + 2)
            } else {
              code = code.slice(0, open)
              inBlock = true
            }
          }
        }
      }
      code = code.replace(/\/\/.*$/, '')
      if (code.includes('data:image')) return
      if (!code.trim()) return
      // var(--x, #fallback) 的 fallback 是兜底值，不算残留
      const noFallback = code.replace(/var\([^()]*\)/g, 'var()')
      const hits = noFallback.match(COLOR_RE)
      if (!hits) return
      // 允许：mask 的 #000（alpha 遮罩的实心标记）
      const bad = hits.filter((h) => h.toLowerCase() !== '#000')
      if (bad.length) {
        fail('硬编码颜色未令牌化 ' + path.relative(ROOT, f) + ':' + (i + 1) + ' → ' + bad.join(' '))
      }
    })
  })

// 6.3 禁止用「位图 data-URI」作 mask（2026-10-22 回归）
//     起因：Phase 2 曾把 custom-tab-bar 的图标改成「PNG 只当 alpha 遮罩 +
//     background-color 走令牌」，意图是让图标色随深色模式翻转。
//     但 WXSS 对「base64 位图作 mask-image」的支持不可靠 —— 真机上遮罩
//     未生效，PNG 不渲染 → **5 个图标全部消失**。
//     图标换色改用 CSS filter（invert/hue-rotate/brightness/saturate），
//     它在 WXSS 中可靠，且能完整保留 PNG 的 alpha 抗锯齿柔边。
//
//     注意：mask-image 用 **CSS 渐变** 做遮罩是安全的
//     （如 sk-celestial 的 radial-gradient 渐晕），只禁位图 data-URI。
const MASK_BITMAP_USERS = files.filter((f) => {
  if (!f.endsWith('.wxss')) return false
  if (/sk-theme\.wxss|tokens\.wxss/.test(f)) return false
  const src = fs.readFileSync(f, 'utf8')
  // mask-image / -webkit-mask-image 的值里含 data:image → 位图遮罩
  return /mask-image\s*:[^;}]*data:image/.test(src)
})
MASK_BITMAP_USERS.forEach((f) => {
  fail('禁止用位图 data-URI 作 mask（真机不渲染 → 图标消失）'
    + path.relative(ROOT, f) + ' → 请改用 CSS filter')
})

// 6.4 custom-tab-bar 必须「自持变量」（2026-10-23 回归）
//     起因：底栏是**独立于 page 节点**的组件实例，app.wxss 里 `page{--x}`
//     声明的令牌到不了它（自定义属性只沿自己的后代树继承）。
//     于是 index.wxss 里的 var(--sk-x-veil-97) 解析失败 → background 这一条
//     被整条丢弃 → **整条毛玻璃底栏变透明**，看起来就是「底部导航消失了」。
//     同理 .tab 的 color 会退化成浏览器的默认黑，
//     .tb-badge 的 border / color 也一起失效。
//
//     约束（两条一起才有意义）：
//       ① index.wxss 必须 @import "tokens.wxss";
//       ② 组件里出现的每个 var(--x) 都要在 tokens.wxss 里有声明
//          （tokens.wxss 由 tools/_gen-theme-carriers.py 从真值派生）
{
  const TAB_WXSS = path.join(ROOT, 'custom-tab-bar', 'index.wxss')
  const TAB_TOKENS = path.join(ROOT, 'custom-tab-bar', 'tokens.wxss')
  if (!fs.existsSync(TAB_WXSS) || !fs.existsSync(TAB_TOKENS)) {
    fail('custom-tab-bar 缺 index.wxss 或 tokens.wxss')
  } else {
    const tabSrc = fs.readFileSync(TAB_WXSS, 'utf8')
    if (!/@import\s+['"]tokens\.wxss['"]\s*;/.test(tabSrc)) {
      fail('custom-tab-bar/index.wxss 缺 @import "tokens.wxss"'
        + ' → 底栏 var() 全部失效 → 底栏变透明（导航栏消失）')
    }
    const tokSrc = fs.readFileSync(TAB_TOKENS, 'utf8')
    const declared = new Set()
    tokSrc.replace(/(--[a-z0-9-]+)\s*:/g, (_m, n) => { declared.add(n) })
    // 只扫规则体里的 var()，避开 @import 行与注释
    const body = tabSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]*;/g, '')
    const missing = new Set()
    body.replace(/var\(\s*(--[a-z0-9-]+)/g, (_m, n) => { if (!declared.has(n)) missing.add(n) })
    if (missing.size) {
      fail('custom-tab-bar 用到了 tokens.wxss 未声明的变量 → '
        + [...missing].join(', ') + '（重跑 tools/_gen-theme-carriers.py）')
    }
  }
}

// 6.5 按压态类不得写进常驻 class（2026-10-23 回归）
//     起因：「我的 → 设置」弹层里「订阅提醒」行把 hover-class 用的
//     st-row--h（黄底）**同时**写进了 class，于是这一行永远处于"高亮态"，
//     看上去像选中项、颜色与相邻行不一致（用户实际报障）。
//     hover 类只在按压瞬间出现；出现在常驻 class 里必然是笔误。
{
  const HOVER_ONLY = /\b[\w-]+--(?:h|hover|press|active)\b/
  files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
    // 剥注释但保留换行，行号才不会偏移
    const src = fs.readFileSync(f, 'utf8')
      .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''))
    // (?<!hover-) 只看普通 class 属性，hover-class 自己不算
    const re = /(?<!hover-)class="([^"]*)"/g
    let m
    while ((m = re.exec(src))) {
      if (HOVER_ONLY.test(m[1])) {
        const line = src.slice(0, m.index).split('\n').length
        fail('按压态类写进了常驻 class ' + path.relative(ROOT, f) + ':' + line
          + ' → "' + m[1].trim() + '"（应只写在 hover-class 里）')
      }
    }
  })
}

console.log(errors ? ('== ' + errors + ' 处问题 ==') : '== 全部通过 ==')
process.exit(errors ? 1 : 0)