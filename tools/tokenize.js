#!/usr/bin/env node
/**
 * Phase 2 · 令牌化替换器
 * ═══════════════════════════════════════════════════════════════════
 * 按 **属性角色** 把硬编码颜色替换为 sk-theme.wxss 的语义令牌。
 *
 * 为什么必须按角色而不是按字面量：
 *   同一个 rgba(58,52,44,.2) 用在 border 上要「翻亮」，
 *   用在 box-shadow 上要「保持暗」—— 一刀切必然做反。
 *
 * 用法：node tools/tokenize.js <wxss 路径...>
 * 原地改写；已存在 .bak.orig 备份时不覆盖。
 */
'use strict';
const fs = require('fs');
const path = require('path');

/* ── 1. 墨色族（rgba(58,52,44,α)）按 α 档 → 角色令牌 ──
   同一 α 档在不同角色下指向不同令牌，故映射表以「(α, 角色)」为键。*/
const INK_ALPHA = {
  '.026': '.026', '.034': '.034', '.05': '.05', '.08': '.08', '.1': '.1',
  '.11': '.11', '.12': '.12', '.13': '.13', '.14': '.14', '.15': '.15',
  '.16': '.16', '.18': '.18', '.2': '.2', '.22': '.22', '.24': '.24',
  '.25': '.25', '.26': '.26', '.28': '.28', '.3': '.3', '.32': '.32',
  '.34': '.34', '.35': '.35', '.4': '.4', '.45': '.45', '.78': '.78',
  '.8': '.8',
};

// 每种角色下，各 α 档归到哪一档令牌
const ROLE_BUCKET = {
  // 描边 / 分割线 / 虚线 → line 族（深色翻亮）
  line: {
    '.026': 'line-hair', '.034': 'line-hair', '.05': 'line-hair',
    '.08': 'line-hair', '.1': 'line-hair', '.11': 'line-hair', '.12': 'line-hair',
    '.13': 'line-weak', '.14': 'line-weak', '.15': 'line-weak', '.16': 'line-weak',
    '.18': 'line-weak', '.2': 'line', '.22': 'line', '.24': 'line', '.25': 'line',
    '.26': 'line', '.28': 'line', '.3': 'line', '.32': 'line-strong',
    '.34': 'line-strong', '.35': 'line-strong', '.4': 'line-strong',
    '.45': 'line-strong', '.78': 'line-strong', '.8': 'line-strong',
  },
  // 投影 → shadow 族（深色保持暗）
  shadow: {
    '.026': 'shadow-soft', '.034': 'shadow-soft', '.05': 'shadow-soft',
    '.08': 'shadow-soft', '.1': 'shadow-soft', '.11': 'shadow-weak',
    '.12': 'shadow-weak', '.13': 'shadow-weak', '.14': 'shadow-weak',
    '.15': 'shadow', '.16': 'shadow', '.18': 'shadow', '.2': 'shadow',
    '.22': 'shadow', '.24': 'shadow-strong', '.25': 'shadow-strong',
    '.26': 'shadow-strong', '.28': 'shadow-strong', '.3': 'shadow-strong',
    '.32': 'shadow-strong', '.34': 'shadow-strong', '.35': 'shadow-strong',
    '.4': 'shadow-strong', '.45': 'shadow-strong', '.78': 'shadow-strong',
    '.8': 'shadow-strong',
  },
  // 文字 → 墨色文字族（深色下翻亮）
  text: {
    '.78': 'ink-80', '.8': 'ink-80', '.6': 'ink-60', '.5': 'ink-60', '.4': 'ink-40',
  },
  // 背景填充 → fill 族
  fill: {
    '.026': 'fill-weak', '.034': 'fill-weak', '.05': 'fill-weak',
    '.08': 'fill-weak', '.1': 'fill-weak', '.11': 'fill-weak', '.12': 'fill-weak',
    '.13': 'fill-weak', '.14': 'fill-weak', '.15': 'fill', '.16': 'fill',
    '.18': 'fill', '.2': 'fill', '.22': 'fill', '.24': 'fill', '.25': 'fill',
    '.26': 'fill', '.28': 'fill', '.3': 'fill-strong', '.32': 'fill-strong',
    '.34': 'fill-strong', '.35': 'fill-strong', '.4': 'fill-strong',
    '.45': 'fill-strong', '.78': 'fill-strong', '.8': 'fill-strong',
  },
};

/* ── 2. 具体色值 → 令牌（品牌面 / 暖面 / 纸面）── */
const SOLID = {
  // 品牌色面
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
  // 暖面 / 便签
  '#fdf1e4': 'var(--sk-warm)',
  '#f8efdb': 'var(--sk-warm-2)',
  '#fdf6e8': 'var(--sk-warm-3)',
  '#fdf1d6': 'var(--sk-warm-4)',
  '#f6e6c4': 'var(--sk-warm-5)',
  '#f1e6cd': 'var(--sk-warm-6)',
  '#f3ddbe': 'var(--sk-warm-7)',
  '#fdf3e4': 'var(--sk-warm-8)',
  '#fbeadb': 'var(--sk-warm-9)',
  '#fffbe9': 'var(--sk-warm-10)',
  '#fdf4d6': 'var(--sk-warm-11)',
  '#fdf6e6': 'var(--sk-warm-12)',
  // 纸面 / 卡片
  '#fbf6ea': 'var(--paper)',
  '#fffdf8': 'var(--card)',
  '#fff': 'var(--sk-white)',
  // 墨 / 灰
  '#3a342c': 'var(--ink)',
  '#8a7f70': 'var(--ink2)',
  '#bcb2a2': 'var(--ink3)',
  // 品牌主色
  '#d9634a': 'var(--red)',
  '#5c8c6a': 'var(--green)',
  '#5f7fa8': 'var(--blue)',
  '#e8b64c': 'var(--yellow)',
  '#f3e3b8': 'var(--tape)',
  // 金
  '#f6c65a': 'var(--sk-gold)',
  '#e89b4a': 'var(--sk-gold-2)',
  '#e8a13c': 'var(--sk-gold-3)',
  '#f0c96a': 'var(--sk-gold-text)',
  // 深色面板
  '#23201c': 'var(--sk-panel)',
  '#cfc6b6': 'var(--sk-panel-text-2)',
  '#8fd18f': 'var(--sk-panel-text-3)',
  // 亮底白 / 米白（用于深底上的文字）
  '#fdf8ee': 'var(--sk-warm-13)',
  // 金属 / 天体（sk-lamp / sk-celestial）
  '#8a8072': 'var(--sk-ink-warm)',
  '#c6bcab': 'var(--sk-ink-warm-2)',
  '#6a6155': 'var(--sk-ink-warm-3)',
  '#948a7a': 'var(--sk-ink-warm-4)',
  '#3a332c': 'var(--sk-ink-warm-5)',
  '#5f5e84': 'var(--sk-orb-star)',
  // 状态条 / 时间轴（schedule-range · student-detail）
  '#e2a92e': 'var(--sk-status-ongoing)',
  '#b0781c': 'var(--sk-status-ongoing-text)',
  '#8a6512': 'var(--sk-status-ongoing-text)',
  '#c9c2b4': 'var(--sk-status-neutral)',
  '#6f8bb0': 'var(--sk-status-scheduled)',
  // 红字（浅底上的深红，chip 内）
  '#a34a32': 'var(--sk-red-text)',
};

/* ── 3. rgba(非墨) → 令牌 ── */
const RGBA = {
  'rgba(251, 246, 234, .985)': 'var(--sk-veil-top)',
  'rgba(251, 246, 234, .965)': 'var(--sk-veil-top-2)',
  'rgba(251, 246, 234, .98)': 'var(--sk-footbar)',
  'rgba(251, 246, 234, 0)': 'var(--sk-veil-clear)',
  'rgba(246, 198, 90, .24)': 'var(--sk-wash-warm)',
  'rgba(217, 99, 74, .17)': 'var(--sk-wash-red)',
  'rgba(95, 127, 168, .19)': 'var(--sk-wash-blue)',
  'rgba(92, 140, 106, .15)': 'var(--sk-wash-green)',
  'rgba(58, 52, 44, .034)': 'var(--sk-rule)',
  'rgba(58, 52, 44, .026)': 'var(--sk-rule-soft)',
  'rgba(232, 182, 76, .42)': 'var(--sk-underline)',
  'rgba(243, 227, 184, .9)': 'var(--sk-tape-face)',
  'rgba(252, 244, 222, .9)': 'var(--sk-tape-face-2)',
  'rgba(180, 160, 120, .4)': 'var(--sk-tape-line)',
  'rgba(120, 100, 70, .15)': 'var(--sk-tape-shadow)',
  'rgba(255, 253, 248, .9)': 'var(--sk-float)',
  'rgba(255, 253, 248, .72)': 'var(--sk-float-mid)',
  'rgba(255, 253, 248, .5)': 'var(--sk-float-soft)',
  'rgba(255, 253, 248, .16)': 'var(--sk-float-faint)',
  'rgba(217, 99, 74, .5)': 'var(--sk-red-line)',
  'rgba(217, 99, 74, .55)': 'var(--sk-red-line-strong)',
  'rgba(217, 99, 74, .08)': 'var(--sk-red-soft)',
  'rgba(217, 99, 74, .85)': 'var(--sk-red-fill)',
  'rgba(92, 140, 106, .5)': 'var(--sk-green-line)',
  'rgba(92, 140, 106, .55)': 'var(--sk-green-line-strong)',
  'rgba(92, 140, 106, .85)': 'var(--sk-green-fill)',
  'rgba(111, 139, 176, .55)': 'var(--sk-blue-line)',
  'rgba(111, 139, 176, .85)': 'var(--sk-blue-fill)',
  'rgba(246, 198, 90, .55)': 'var(--sk-yellow-fill)',
  'rgba(246, 198, 90, .12)': 'var(--sk-yellow-soft)',
  'rgba(246, 198, 90, .18)': 'var(--sk-yellow-soft-2)',
  'rgba(43, 38, 32, .36)': 'var(--sk-veil)',
  'rgba(43, 38, 32, .34)': 'var(--sk-veil)',
  'rgba(58, 52, 44, .34)': 'var(--sk-veil-strong)',
  'rgba(58, 52, 44, .36)': 'var(--sk-veil-strong)',
  // 半透明白纸的更多档位
  'rgba(255, 253, 248, .7)': 'var(--sk-float-mid)',
  'rgba(255, 253, 248, .85)': 'var(--sk-float)',
  // 暖墨投影（偏棕，与纯墨投影不同调）
  'rgba(60, 50, 30, .16)': 'var(--sk-shadow-soft)',
  'rgba(60, 50, 30, .26)': 'var(--sk-shadow-strong)',
  // 金色系半透明
  'rgba(246, 198, 90, .16)': 'var(--sk-yellow-soft)',
  'rgba(246, 198, 90, .1)': 'var(--sk-yellow-soft)',
  'rgba(246, 198, 90, .08)': 'var(--sk-yellow-soft)',
  // 红色系半透明
  'rgba(217, 99, 74, .45)': 'var(--sk-red-line)',
  'rgba(217, 99, 74, .12)': 'var(--sk-red-soft)',
  'rgba(217, 99, 74, 0)': 'var(--sk-red-line)',
  // 其余白纸 / 暖色半透明档
  'rgba(255, 253, 248, .25)': 'var(--sk-float-soft)',
  'rgba(255, 253, 248, .92)': 'var(--sk-float)',
  'rgba(255, 253, 248, .97)': 'var(--sk-float)',
  'rgba(251, 246, 234, .92)': 'var(--sk-veil-top-2)',
  'rgba(251, 246, 234, .97)': 'var(--sk-veil-top)',
  'rgba(246, 198, 90, .10)': 'var(--sk-yellow-soft)',
  'rgba(246, 198, 90, .6)': 'var(--sk-yellow-fill)',
  'rgba(217, 99, 74, .32)': 'var(--sk-red-line)',
  // 天体光晕（sk-celestial）
  'rgba(251, 191, 36, .32)': 'var(--sk-orb-day)',
  'rgba(251, 191, 36, .30)': 'var(--sk-orb-day)',
  'rgba(251, 191, 36, .13)': 'var(--sk-orb-day-2)',
  'rgba(251, 191, 36, .27)': 'var(--sk-orb-day-3)',
  'rgba(247, 140, 60, .38)': 'var(--sk-orb-rise)',
  'rgba(247, 140, 60, .14)': 'var(--sk-orb-rise-2)',
  'rgba(247, 140, 60, .34)': 'var(--sk-orb-rise-3)',
  'rgba(247, 140, 60, .28)': 'var(--sk-orb-rise-4)',
  'rgba(247, 140, 60, .10)': 'var(--sk-orb-rise-5)',
  'rgba(58, 72, 128, .40)': 'var(--sk-orb-night)',
  'rgba(58, 72, 128, .22)': 'var(--sk-orb-night-2)',
  'rgba(58, 72, 128, .07)': 'var(--sk-orb-night-3)',
  'rgba(58, 72, 128, 0)': 'var(--sk-orb-night-4)',
  'rgba(120, 120, 170, .95)': 'var(--sk-orb-shoot)',
  'rgba(232, 118, 58, .34)': 'var(--sk-orb-set)',
  'rgba(232, 118, 58, .15)': 'var(--sk-orb-set-2)',
  'rgba(226, 108, 52, .30)': 'var(--sk-orb-set-3)',
  'rgba(232, 118, 58, .46)': 'var(--sk-orb-set)',
  'rgba(96, 150, 200, .42)': 'var(--sk-orb-night)',
  // 品牌线的弱档
  'rgba(111, 139, 176, .4)': 'var(--sk-blue-line)',
  'rgba(217, 99, 74, .4)': 'var(--sk-red-line)',
  'rgba(92, 140, 106, .4)': 'var(--sk-green-line)',
  'rgba(226, 169, 46, .6)': 'var(--sk-yellow-line)',
  // 白纸弱档
  'rgba(255, 253, 248, .4)': 'var(--sk-float-soft)',
  'rgba(255, 253, 248, .6)': 'var(--sk-float-soft)',
  'rgba(255, 253, 248, .8)': 'var(--sk-float-mid)',
  'rgba(251, 246, 234, .9)': 'var(--sk-veil-top-2)',
};

/* ── 4. 判定属性角色 ── */
function roleOf(prop) {
  const p = prop.toLowerCase();
  if (/box-shadow|text-shadow/.test(p)) return 'shadow';
  if (/^border/.test(p) || /outline/.test(p)) return 'line';
  if (/^color$/.test(p)) return 'text';
  if (/background/.test(p)) return 'fill';
  return 'fill';
}

/* ── 5. 解析 CSS 声明块，返回 [{prop, value, start, end}] ── */
function decls(block) {
  const out = [];
  // 匹配 "prop: value;"（value 可含嵌套括号，但不能跨 ; { }）
  // 注意 value 的字符类必须排除 ';'，否则同行多声明会串味：
  //   "border: 1.5px solid #e8b4a4; border-radius: 6px;"
  // 会被当成一个 value 吞掉两个声明。
  const re = /([-a-zA-Z]+)\s*:\s*([^;{}]+)(;|(?=\}))/g;
  let m;
  while ((m = re.exec(block))) {
    out.push({ prop: m[1], value: m[2].trim(), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/* ── 6. 单个 value 的替换 ── */
function mapValue(value, role) {
  let v = value;
  // 统一 rgba 的空格：rgba(255,253,248,.72) → rgba(255, 253, 248, .72)
  v = v.replace(/rgba\(\s*([^)]*?)\s*\)/g, (mm, inner) => {
    const parts = inner.split(',').map(s => s.trim());
    if (parts.length !== 4) return mm;
    return `rgba(${parts.join(', ')})`;
  });
  // 非墨 rgba
  for (const [k, t] of Object.entries(RGBA)) {
    if (v.includes(k)) v = v.split(k).join(t);
  }
  // 墨色 rgba（按角色）
  v = v.replace(/rgba\(\s*58\s*,\s*52\s*,\s*44\s*,\s*([.\d]+)\s*\)/g, (mm, a) => {
    const norm = Number(a);
    // 归一化：0.12 → '.12'、0.3 → '.3'、0.08 → '.08'
    // （String(0.12) = '0.12'，去掉前导 0 即得 '.12'；切勿再补点，会得到 '..12'）
    const key = String(norm).replace(/^0/, '');
    const bucket = ROLE_BUCKET[role] || ROLE_BUCKET.fill;
    const hit = bucket[key];
    if (!hit) return mm;
    return `var(--sk-${hit})`;
  });
  // 纯色：整值相等直接换；作为子串时要求后面紧跟分隔符
  // （避免 '#fdf' 误配 '#fdf8ee' 之类前缀碰撞）
  for (const [k, t] of Object.entries(SOLID)) {
    if (v === k) return t;
    const re = new RegExp(k.replace('#', '\\#') + '(?![0-9a-fA-F])', 'g');
    if (re.test(v)) v = v.replace(re, t);
  }
  return v;
}

/**
 * 值里可能已含 var()（含 fallback 硬编码色）。
 * 规则：
 *   · var(--x) 本身不动
 *   · var(--x, #fff) 的 fallback 也不动 —— 改成 var(--x, var(--x)) 是自引用
 *   · var(--x) 之外的裸色照常替换
 * 实现：先把 var(...) 段挖成占位符，替换完再放回。
 */
function mapValueSafe(value, role) {
  if (!value.includes('var(')) return mapValue(value, role);
  const slots = [];
  let masked = value.replace(/var\([^()]*\)/g, (m) => {
    slots.push(m);
    return `\u0000VAR${slots.length - 1}\u0000`;
  });
  masked = mapValue(masked, role);
  return masked.replace(/\u0000VAR(\d+)\u0000/g, (_, i) => slots[Number(i)]);
}

/* ── 7. 主流程 ── */
function tokenizeFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const bak = file + '.bak.orig';
  if (!fs.existsSync(bak)) fs.writeFileSync(bak, src, 'utf8');

  let out = '';
  let last = 0;
  let changed = 0;
  const hits = new Map();

  // 找出所有 { } 块（简易栈式）
  const stack = [];
  let i = 0;
  while (i < src.length) {
    if (src[i] === '{') stack.push(i);
    else if (src[i] === '}') {
      const open = stack.pop();
      if (open === undefined) { i++; continue; }
      const blockStart = open + 1;
      const blockEnd = i;
      const block = src.slice(blockStart, blockEnd);
      // 只处理不含嵌套 {} 的块（声明块）
      if (!/[{}]/.test(block)) {
        const ds = decls(block);
        if (ds.length) {
          let newBlock = block;
          const edits = [];
          for (const d of ds) {
            const role = roleOf(d.prop);
            const nv = mapValueSafe(d.value, role);
            if (nv !== d.value) {
              edits.push({ start: d.start, end: d.end, text: `${d.prop}: ${nv};` });
              changed++;
              hits.set(d.prop + ' | ' + d.value + ' → ' + nv, true);
            }
          }
          // 从后往前替换
          for (let k = edits.length - 1; k >= 0; k--) {
            newBlock = newBlock.slice(0, edits[k].start) + edits[k].text + newBlock.slice(edits[k].end);
          }
          out += src.slice(last, blockStart) + newBlock;
          last = blockEnd;
        }
      }
    }
    i++;
  }
  out += src.slice(last);
  fs.writeFileSync(file, out, 'utf8');
  return { changed, hits: [...hits.keys()] };
}

/* ── main ── */
const files = process.argv.slice(2);
if (!files.length) {
  console.error('用法：node tools/tokenize.js <wxss...>');
  process.exit(1);
}
let total = 0;
const allHits = [];
for (const f of files) {
  const r = tokenizeFile(f);
  total += r.changed;
  console.log(`✓ ${path.relative(process.cwd(), f)}  ${r.changed} 处`);
  allHits.push(...r.hits);
}
console.log(`\n合计替换 ${total} 处`);
if (process.env.SHOW_HITS) {
  console.log('\n── 映射明细 ──');
  allHits.sort().forEach(h => console.log('  ' + h));
}
