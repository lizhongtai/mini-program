/**
 * 富文本：一份 HTML，三处渲染。
 * ═══════════════════════════════════════════════════════════════════
 *
 *   管理端 wangEditor  →  存在 Notice.Content  →  { 小程序阅读端, 小程序编辑端预览 }
 *
 * 为什么要抽成模块：以前 RICH_STYLE 只长在 pages/notice/notice.js 里，
 * 编辑端要预览就得复制一份，两边一改就漂 —— 而「编辑时看到的样子」
 * 和「发出去的样子」必须是同一份定义，否则就是上一版那种
 * 「我明明排成列表了，家长那边是一坨」。
 *
 * rich-text 不吃页面 WXSS，格式只能靠**内联样式**带进去，所以这张表
 * 就是小程序端的排版真值；管理端改 contentStyle 时也要回到这张表对齐。
 */

/** 危险标签整段丢掉（含内容），以及无内容的自闭合写法 */
const RICH_DROP = /<\s*(script|style|iframe|object|embed|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|style|iframe|object|embed|link|meta)[^>]*\/?\s*>/gi

/**
 * 标签 → 内联样式。
 *
 * 不写颜色：`border-left:3px solid` 这类不带色值的写法会取 currentColor，
 * 深浅两档自动跟着文字走；写死 rgba(58,52,44,…) 在深色纸上会消失。
 */
const RICH_STYLE = {
  p: 'margin:0 0 10px;line-height:1.85',
  div: 'margin:0 0 10px;line-height:1.85',
  h1: 'font-size:19px;font-weight:700;line-height:1.4;margin:14px 0 8px',
  h2: 'font-size:17px;font-weight:700;line-height:1.4;margin:13px 0 7px',
  h3: 'font-size:15px;font-weight:700;line-height:1.4;margin:12px 0 6px',
  h4: 'font-size:14px;font-weight:700;line-height:1.4;margin:11px 0 5px',
  h5: 'font-size:13px;font-weight:700;line-height:1.4;margin:10px 0 5px',
  h6: 'font-size:13px;font-weight:700;line-height:1.4;margin:10px 0 5px',
  blockquote: 'margin:0 0 10px;padding:2px 0 2px 10px;border-left:3px solid',
  ul: 'margin:0 0 10px;padding-left:20px',
  ol: 'margin:0 0 10px;padding-left:20px',
  li: 'margin:3px 0;line-height:1.75',
  a: 'color:inherit;text-decoration:underline',
  img: 'max-width:100%;width:100%;display:block;margin:10px 0;border-radius:6px',
  /* 分隔线：不带色值取 currentColor，opacity 压到刚好看得见 */
  hr: 'border:none;border-top:1.5px solid;margin:14px 0;opacity:.4',
  /* 行内格式：editor 会产出 strong/em/u/s，rich-text 原生也能认，
     但补一层内联样式，防止某些机型上默认样式被重置 */
  strong: 'font-weight:700',
  b: 'font-weight:700',
  em: 'font-style:italic',
  i: 'font-style:italic',
  u: 'text-decoration:underline',
  s: 'text-decoration:line-through',
  del: 'text-decoration:line-through',
  ins: 'text-decoration:underline',
  sub: 'font-size:smaller;vertical-align:sub',
  sup: 'font-size:smaller;vertical-align:super'
}

/**
 * 去掉标签上已有的 style（编辑器会留空串），再挂上我们的内联样式。
 *
 * 唯一的例外是 text-align：它是「作者意图」，不能被排版规范顶掉 ——
 * 管理端居中的一段话，在小程序里也应当居中。以前整条 style 被替换，
 * 居中对齐就这么消失了。
 */
function withStyle(tag, attrs, style) {
  const raw = String(attrs || '')
  const align = (raw.match(/text-align\s*:\s*(left|center|right|justify)/i) || [])[1]
  // 编辑器存的是 <img src="x"/>：自闭合斜杠必须摘掉，留在 style 之后 rich-text 就解析不出样式了
  const clean = raw
    .replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(["'])\s*\/\s*$/, '$1')
    .replace(/\s+\/\s*$/, '')
  const merged = align ? style + ';text-align:' + align.toLowerCase() : style
  return '<' + tag + clean + ' style="' + merged + '">'
}

/** 任意来源的 HTML → rich-text 能吃的 HTML（危险标签/事件/伪协议全部摘掉，再挂内联样式） */
function toRichText(html) {
  let s = String(html || '')
  if (!s) return ''
  s = s.replace(RICH_DROP, '')
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  s = s.replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"')
  s = s.replace(/<(img)([^>]*)>/gi, (m, tag, attrs) => withStyle(tag, attrs, RICH_STYLE.img))
  s = s.replace(/<\/img>/gi, '')
  Object.keys(RICH_STYLE).forEach((tag) => {
    if (tag === 'img') return
    const re = new RegExp('<(' + tag + ')((?:\\s+[^>]*)?)>', 'gi')
    s = s.replace(re, (m, t, attrs) => withStyle(t, attrs, RICH_STYLE[tag]))
  })
  return s
}

/**
 * 入库前的清洗：去危险标签、去事件属性、去 javascript: 伪协议。
 * 只清洗不排版 —— 存进库里的是「作者写的 HTML」，不该夹带我们的内联样式，
 * 否则以后调排版还得改历史数据。
 */
function sanitizeHtml(html) {
  let s = String(html || '')
  s = s.replace(RICH_DROP, '')
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  s = s.replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"')
  // 编辑器会给空段落留下 <p><br></p>，尾巴上那一截发出去只是一段空白
  s = s.replace(/(<p><br><\/p>)+$/gi, '')
  return s.trim()
}

/** HTML → 纯文本（算字数、生成摘要都靠它） */
function toText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

module.exports = { RICH_STYLE, toRichText, sanitizeHtml, toText }
