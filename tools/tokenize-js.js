#!/usr/bin/env node
/**
 * Phase 2 · JS 侧内联 style 颜色令牌化
 * ═══════════════════════════════════════════════════════════════════
 * 小程序的 inline style 字符串（如 style="background:#fdece5"）走的是
 * 与 WXSS 相同的 CSS 引擎，因此 **可以** 使用 var(--token)，
 * 且 var() 会跟随 @media (prefers-color-scheme: dark) 自动翻转。
 *
 * 但有两类必须手工处理，不能自动化：
 *   ① wx.showModal / showActionSheet 的 confirmColor 等原生 API 参数
 *      —— 原生弹层不吃 CSS 变量，必须给字面量色。
 *   ② canvas 2d 的 fillStyle/strokeStyle —— 同上，canvas 不解析 var()。
 *      需由 JS 主动读取当前主题下的实际色值。
 *
 * 用法：node tools/tokenize-js.js <js 路径...>
 */
'use strict';
const fs = require('fs');

/* 内联 style 可安全替换的色值 → 令牌 */
const INLINE = {
  '#fdece5': 'var(--sk-red-face)',
  '#e8b4a4': 'var(--sk-red-line-light)',
  '#b04a2e': 'var(--sk-red-text)',
  '#eef4ec': 'var(--sk-green-face)',
  '#eef5ee': 'var(--sk-green-face)',
  '#a8c4a8': 'var(--sk-green-line-light)',
  '#3e6b4a': 'var(--sk-green-text)',
  '#4a7a58': 'var(--sk-green-text)',
  '#eaf0f7': 'var(--sk-blue-face)',
  '#a8bcd6': 'var(--sk-blue-line-light)',
  '#3e5a80': 'var(--sk-blue-text)',
  '#46618a': 'var(--sk-blue-text-2)',
  '#fdf6dd': 'var(--sk-yellow-face)',
  '#e2cc8a': 'var(--sk-yellow-line)',
  '#9a7a1e': 'var(--sk-yellow-text)',
  '#b98a1e': 'var(--sk-yellow-text-2)',
  '#fdf1e4': 'var(--sk-warm)',
  '#fdf1d6': 'var(--sk-warm-4)',
  '#fdf6e8': 'var(--sk-warm-3)',
  '#f8efdb': 'var(--sk-warm-2)',
  '#fdf3e4': 'var(--sk-warm-8)',
  '#fbeadb': 'var(--sk-warm-9)',
  '#fffbe9': 'var(--sk-warm-10)',
  '#fdf4d6': 'var(--sk-warm-11)',
  '#fbf6ea': 'var(--paper)',
  '#fffdf8': 'var(--card)',
  '#fff': 'var(--sk-white)',
  '#3a342c': 'var(--ink)',
  '#8a7f70': 'var(--ink2)',
  '#bcb2a2': 'var(--ink3)',
  '#d9634a': 'var(--red)',
  '#5c8c6a': 'var(--green)',
  '#5f7fa8': 'var(--blue)',
  '#e8b64c': 'var(--yellow)',
  '#f3e3b8': 'var(--tape)',
  '#f6c65a': 'var(--sk-gold)',
  '#e89b4a': 'var(--sk-gold-2)',
  '#e8a13c': 'var(--sk-gold-3)',
  '#f0c96a': 'var(--sk-gold-text)',
  '#23201c': 'var(--sk-panel)',
  '#cfc6b6': 'var(--sk-panel-text-2)',
  '#8fd18f': 'var(--sk-panel-text-3)',
  '#fdf8ee': 'var(--sk-warm-13)',
  '#fff4ee': 'var(--sk-red-face)',
  '#fff6f1': 'var(--sk-red-face)',
};

/* 明确不动的（原生 API / canvas / 已是令牌） */
const KEEP = [
  'confirmColor',          // wx.showModal 原生参数
  'fillStyle',             // canvas
  'strokeStyle',           // canvas
  'backgroundColor',       // canvas
  'foregroundColor',       // canvas
];

/* canvas 绘制上下文的判定：drawQrcode({ ... }) 块内的 background/foreground
   是画到 2d canvas 的像素，不能用 var()（canvas 不解析 CSS 变量）。 */
function inCanvasContext(lines, lineIdx) {
  // 向上回溯 12 行找 drawQrcode(
  for (let i = Math.max(0, lineIdx - 12); i < lineIdx; i++) {
    if (/drawQrcode\s*\(/.test(lines[i])) return true;
  }
  return false;
}

function tokenizeJs(file) {
  const src = fs.readFileSync(file, 'utf8');
  const bak = file + '.bak.orig';
  if (!fs.existsSync(bak)) fs.writeFileSync(bak, src, 'utf8');

  const lines = src.split('\n');
  let changed = 0;

  const out = lines.map((line, i) => {
    // 该行含原生 API / canvas 参数 → 整行跳过
    if (KEEP.some(k => line.includes(k)) || inCanvasContext(lines, i)) return line;
    let nl = line;
    for (const [hex, token] of Object.entries(INLINE)) {
      const re = new RegExp(hex.replace('#', '\\#') + '(?![0-9a-fA-F])', 'g');
      if (re.test(nl)) {
        nl = nl.replace(re, token);
        changed++;
      }
    }
    return nl;
  });

  fs.writeFileSync(file, out.join('\n'), 'utf8');
  return changed;
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('用法：node tools/tokenize-js.js <js...>');
  process.exit(1);
}
let total = 0;
for (const f of files) {
  const n = tokenizeJs(f);
  total += n;
  console.log(`✓ ${f}  ${n} 处`);
}
console.log(`\n合计 ${total} 处`);
