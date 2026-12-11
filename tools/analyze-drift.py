#!/usr/bin/env python3
"""
Phase 2 · 偏差归类分析
═══════════════════════════════════════════════════════════════════
把 161 处浅色档偏差按「性质」分三类：
  A 类 = 功能性缺陷（透明态被映射成可见色 / 色相翻转）—— 必须修
  B 类 = 色相偏移（实色被映射到不同色相的令牌）—— 必须修
  C 类 = alpha 档位收敛（同一色相不同透明度档）—— 设计归一，可接受但要量化

输出：每类数量 + 精确到「原始值 → 当前令牌」的清单 + 建议的精确令牌清单
用法：python tools/analyze-drift.py
"""
import io, re, glob, os, sys, importlib.util, collections

_here = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    'verify_light', os.path.join(_here, 'verify-light.py'))
_vl = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_vl)

ROOT = _vl.ROOT
LIGHT = _vl.LIGHT
resolve = _vl.resolve
strip_comments = _vl.strip_comments
strip_custom_props = _vl.strip_custom_props
DECL = _vl.DECL
COLOR = _vl.COLOR
norm = _vl.norm
backup_of = _vl.backup_of

# 收集每个原始值的角色
ROLE_BY_PROP = {
    'border': 'line', 'border-top': 'line', 'border-bottom': 'line',
    'border-left': 'line', 'border-right': 'line', 'border-color': 'line',
    'outline': 'line',
    'box-shadow': 'shadow', 'text-shadow': 'shadow',
    'background': 'fill', 'background-color': 'fill',
    'color': 'text', 'fill': 'text', 'stroke': 'text',
    'filter': 'glow', 'text-decoration-color': 'line',
    'caret-color': 'text', 'accent-color': 'text',
}


def role_of(prop):
    return ROLE_BY_PROP.get(prop, 'other')


def parse_rgba(c):
    m = re.fullmatch(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)', c)
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)), float(m.group(4)))


def hue_family(c):
    """按 RGB 粗判色相族，用于识别「色相翻转」。"""
    p = parse_rgba(c)
    if not p:
        return None
    r, g, b = p[0], p[1], p[2]
    mx, mn = max(r, g, b), min(r, g, b)
    if mx - mn < 12:
        return 'neutral'
    if r == mx and g >= b:
        return 'warm-orange' if g > b else 'red'
    if g == mx:
        return 'green'
    if b == mx:
        return 'blue'
    return 'other'


def main():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    files = sorted(set(files))

    missing = set()
    A, B, C = [], [], []
    # 原始值 → 收集它当前被映射到哪个令牌（用于统计需要的精确令牌数）
    orig_to_token = collections.defaultdict(collections.Counter)
    role_values = collections.defaultdict(set)

    for cur in files:
        bak = backup_of(cur)
        if not os.path.exists(bak):
            continue
        rel = os.path.relpath(cur, ROOT)
        if 'auth/login' in rel or 'mood-buddy' in rel:
            continue
        a = io.open(cur, encoding='utf-8', newline='\n').read()
        b = io.open(bak, encoding='utf-8', newline='\n').read()

        def collect(text):
            """两侧统一：var() 一律解析为浅色档字面量后再抽色。"""
            text = strip_comments(text)
            text = strip_custom_props(text)
            out = []
            for m in DECL.finditer(text):
                prop, val = m.group(1), m.group(2)
                if 'data:image' in val or 'base64' in val:
                    continue
                r = resolve(val, LIGHT, missing)
                toks = re.findall(r'var\(\s*(--[a-z0-9-]+)', val)
                cols = [c.lower() for c in COLOR.findall(r)]
                if cols:
                    out.append((prop.lower(), cols, toks))
            return out

        ca = collect(a)
        cb = collect(b)
        if len(ca) != len(cb):
            print('※ %s 声明数变化 %d→%d' % (rel, len(cb), len(ca)))
            continue
        for (p1, cs1, tk1), (p2, cs2, tk2) in zip(ca, cb):
            if p1 != p2 or len(cs1) != len(cs2):
                continue
            for o, n, tk in zip(cs2, cs1, tk1):
                if norm(o) == norm(n):
                    continue
                po = parse_rgba(o)
                pn = parse_rgba(n)
                if not po or not pn:
                    continue
                # A：alpha=0 的透明态被映射成非零
                if po[3] == 0 and pn[3] != 0:
                    A.append((rel, p1, o, n, tk[0] if tk else '?'))
                    continue
                # B：色相族不同
                ho, hn = hue_family(o), hue_family(n)
                if ho and hn and ho != hn:
                    B.append((rel, p1, o, n, ho, hn,
                              tk[0] if tk else '?'))
                    continue
                # 角色族不同也算 B（中性色被映射到带色相的令牌）
                role = role_of(p1)
                C.append((rel, p1, o, n, role,
                          tk[0] if tk else '?'))
                role_values[role].add((norm(o), norm(n)))

    print('=' * 74)
    print('A 类（功能性缺陷 · 透明态被映射成可见色）：%d 处' % len(A))
    for r in A:
        print('   %-30s %-14s %s → %s   [令牌 %s]' % r)
    print('-' * 74)
    print('B 类（色相族翻转）：%d 处' % len(B))
    for r in B:
        print('   %-30s %-14s %s → %s  (%s→%s)  [令牌 %s]' % r)
    print('-' * 74)
    print('C 类（alpha 档位收敛 / 中性色归一）：%d 处' % len(C))

    print('\n【C 类按角色的「原始值 → 当前令牌值」映射表】')
    for role in sorted(role_values):
        vals = sorted(role_values[role])
        print('\n  ── %s（%d 个不同原始值）' % (role, len(vals)))
        for o, n in vals:
            print('      %-26s → %s' % (o, n))

    print('\n' + '=' * 74)
    print('A+B 必须修：%d 处' % (len(A) + len(B)))


if __name__ == '__main__':
    main()
