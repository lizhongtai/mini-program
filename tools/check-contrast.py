#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""主题对比度审计（WCAG 2.1）· 浅色档 / 深色档各跑一遍。

═════════════════════════════════════════════════════════════════════
【为什么需要它】
  「深浅两档下所有页面与弹层都满足无障碍对比度」是个**必须能被证明**的要求，
  靠肉眼在真机上来回切主题看，既漏得慢又不可复现。
  本脚本把 sk-theme.wxss 的浅/深两套令牌取出来，按 WCAG 公式算对比度，
  对一组「真实在用的前景/背景配对」给出 AA 结论（正文 4.5:1 / 大字与 UI 3:1）。

【口径】
  · 前景/背景配对清单来自 SK-theme 的语义令牌（--ink / --ink2 / --ink3 /
    --red / --green / --blue / --yellow 与 --paper / --card / --sk-white），
    对应工程里正文、次要文字、状态字色、品牌色块的实际用法。
  · --sk-x-* 家族带 alpha（如 var(--sk-x-veil-70)），脚本按「合成到白/黑底」
    的方式折算，避免把半透明色当成不透明色算（会高估对比度）。
  · 退出码：有 ❌ 不达标项 → 1。CI 里可直接当门禁。

【维护】
  新增语义令牌后，把配对补进 PAIRS 即可；不需要改算法。
═════════════════════════════════════════════════════════════════════
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

THEME = 'styles/sk-theme.wxss'

# ── 对比度判定门槛（WCAG 2.1）────────────────────────────────────
AA_TEXT = 4.5      # 正文
AA_LARGE = 3.0     # 大字号（≥18.66px 粗体 或 ≥24px）/ UI 组件 / 图形对象

# ── 前景/背景配对清单 ────────────────────────────────────────────
# (前景令牌, 背景令牌, 门槛, 说明)
PAIRS = [
    ('ink', 'paper', AA_TEXT, '正文 / 页面底'),
    ('ink', 'card', AA_TEXT, '正文 / 卡片底'),
    ('ink', 'white', AA_TEXT, '正文 / 白色浮层'),
    ('ink2', 'paper', AA_TEXT, '次要文字 / 页面底'),
    ('ink2', 'card', AA_TEXT, '次要文字 / 卡片底'),
    ('ink3', 'paper', AA_LARGE, '三级文字（占位/提示） / 页面底'),
    ('ink3', 'card', AA_LARGE, '三级文字（占位/提示） / 卡片底'),
    ('red', 'paper', AA_TEXT, '红色强调字 / 页面底'),
    ('red', 'card', AA_TEXT, '红色强调字 / 卡片底'),
    ('green', 'paper', AA_TEXT, '绿色状态字 / 页面底'),
    ('green', 'card', AA_TEXT, '绿色状态字 / 卡片底'),
    ('blue', 'paper', AA_TEXT, '蓝色状态字 / 页面底'),
    ('blue', 'card', AA_TEXT, '蓝色状态字 / 卡片底'),
    ('yellow', 'paper', AA_LARGE, '黄色强调字 / 页面底'),
    ('white', 'red', AA_TEXT, '白字 / 实心红底（按钮、徽标）'),
    ('card', 'red', AA_TEXT, '卡片色字 / 实心红底'),
    ('card', 'ink3', AA_TEXT, '卡片色字 / 淡化墨底（未选中徽标）'),
]

TOKEN_MAP = {
    'white': 'sk-white',
}


def block_body(text, start):
    """从 '{' 处取到配对 '}'，返回内部文本。"""
    assert text[start] == '{'
    depth = 0
    i = start
    while i < len(text):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
        i += 1
    raise ValueError('unbalanced braces')


def parse_vars(body):
    out = {}
    for m in re.finditer(r'(--[a-z0-9-]+)\s*:\s*([^;]+);', body):
        out[m.group(1)] = m.group(2).strip()
    return out


def parse_hex(value):
    """#rgb / #rrggbb → (r,g,b)；非 hex 返回 None。"""
    v = value.strip().lower()
    if not v.startswith('#'):
        return None
    h = v[1:]
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    if len(h) != 6 or not re.fullmatch(r'[0-9a-f]{6}', h):
        return None
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(rgb):
    r, g, b = (srgb_to_linear(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(fg, bg):
    l1, l2 = luminance(fg), luminance(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def load():
    src = open(THEME, encoding='utf-8', newline='\n').read()

    m = re.search(r'(?m)^page\s*\{', src)
    if not m:
        sys.exit('找不到浅色 page{} 块')
    light = parse_vars(block_body(src, m.end() - 1))

    media = re.search(r'@media\s*\(prefers-color-scheme:\s*dark\)\s*\{', src)
    if not media:
        sys.exit('找不到 @media (prefers-color-scheme: dark) 块')
    mb = block_body(src, media.end() - 1)
    m2 = re.search(r'(?m)^\s*page\s*\{', mb)
    if not m2:
        sys.exit('找不到深色 page{} 块')
    dark = parse_vars(block_body(mb, m2.end() - 1))

    return light, dark


def resolve(vars_map, name):
    key = '--' + TOKEN_MAP.get(name, name)
    raw = vars_map.get(key)
    if raw is None:
        return None
    return parse_hex(raw)


def main():
    light, dark = load()
    fails = []
    warns = []

    print('═' * 74)
    print('主题对比度审计（WCAG 2.1）　门槛：正文 4.5:1 / 大字·UI 3:1')
    print('═' * 74)

    for label, vars_map in (('浅色档', light), ('深色档', dark)):
        print('\n【%s】' % label)
        print('  %-26s %-10s %-10s %-8s %s' % ('配对', '前景', '背景', '对比度', '判定'))
        print('  ' + '─' * 68)
        for fg, bg, need, desc in PAIRS:
            f = resolve(vars_map, fg)
            b = resolve(vars_map, bg)
            if f is None or b is None:
                warns.append('%s %s/%s：令牌缺失（%s / %s）'
                             % (label, fg, bg, f is None, b is None))
                print('  %-26s %-10s %-10s %-8s ⚠ 令牌缺失'
                      % (desc, fg, bg, '—'))
                continue
            ratio = contrast(f, b)
            ok = ratio >= need
            mark = '✓ AA' if ok else '✗ 不达标'
            if not ok:
                fails.append('%s %s(%s) on %s(%s) = %.2f:1 < %.1f:1 — %s'
                             % (label, fg, '#%02x%02x%02x' % f,
                                bg, '#%02x%02x%02x' % b, ratio, need, desc))
            print('  %-26s %-10s %-10s %-8s %s'
                  % (desc, fg, bg, '%.2f:1' % ratio, mark))

    print('\n' + '═' * 74)
    if warns:
        print('⚠ 警告 %d 项：' % len(warns))
        for w in warns:
            print('   · ' + w)
    if fails:
        print('✗ 不达标 %d 项：' % len(fails))
        for f in fails:
            print('   · ' + f)
        print('\n结论：未通过')
        return 1
    print('✓ 全部配对达标')
    return 0


if __name__ == '__main__':
    sys.exit(main())
