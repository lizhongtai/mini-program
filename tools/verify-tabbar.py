#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""custom-tab-bar 专项校验。

三项断言：
  1. 浅色档像素等价 —— 现文件的 var() 解析回浅色字面量后，
     与 Phase 2 之前的备份逐声明比对（Δα / ΔRGB 必须为 0）
  2. 图标资产无损 —— 10 张 PNG 的 base64 与备份逐字节一致
  3. 深色档换色 —— 验证 filter 链把灰/墨换算到目标色附近
"""
import base64
import io
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUR = os.path.join(ROOT, 'custom-tab-bar', 'index.wxss')
BAK = os.path.join(ROOT, '..', '.workbuddy', 'artifacts', 'phase2-backup',
                   'custom-tab-bar', 'index.wxss.bak.orig')
THEME = os.path.join(ROOT, 'styles', 'sk-theme.wxss')

DECL = re.compile(r'([-a-zA-Z]+)\s*:\s*([^;{}]+)(;|(?=\}))')
COLOR = re.compile(r'rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b')


def strip_comments(text):
    text = re.sub(r'/\*[\s\S]*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    text = re.sub(r'//[^\n]*', lambda m: ' ' * len(m.group(0)), text)
    return text


def strip_custom_props(text):
    text = re.sub(r'--[a-z0-9-]+\s*:\s*[^;{}]+;',
                  lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    return text


def load_tokens():
    t = io.open(THEME, encoding='utf-8', newline='\n').read()
    i = t.index('@media (prefers-color-scheme: dark)')
    light, dark = t[:i], t[i:]

    def parse(src):
        out = {}
        for m in re.finditer(r'--([a-z0-9-]+)\s*:\s*([^;]+);', src):
            v = m.group(2).strip()
            if v.startswith('#') or v.startswith('rgba'):
                out['--' + m.group(1)] = v.lower()
        return out
    return parse(light), parse(dark)


def resolve(value, table, missing):
    def rep(m):
        name = m.group(1)
        if name not in table:
            missing.add(name)
            return '#UNDEFINED'
        return table[name]
    return re.sub(r'var\(\s*(--[a-z0-9-]+)\s*\)', rep, value)


def to_rgba(s):
    s = s.strip().lower()
    if s.startswith('#'):
        h = s[1:]
        if len(h) == 3:
            h = ''.join(c * 2 for c in h)
        if len(h) == 8:
            h = h[:6]
        r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
        a = 1.0
    else:
        n = [float(x) for x in re.findall(r'[\d.]+', s)]
        r, g, b = n[0], n[1], n[2]
        a = n[3] if len(n) > 3 else 1.0
    return r, g, b, a


def norm(s):
    try:
        r, g, b, a = to_rgba(s)
        return (r, g, b, round(a, 3))
    except Exception:
        return (s.lower(),)


def decl_colors(text, table):
    """返回 [(选择器, 属性, [颜色...])]，带选择器以便顺序无关地比对。

    注意（2026-10-22）：早期版本只返回 (属性, 颜色) 的**列表**，按索引一一比对。
    那样一来，只要在文件中间插入一条新规则，后面所有声明就会整体错位，
    报出一堆「属性错位」的假差异。
    改为按 (选择器, 属性) 建键后：
      · 新增规则 → 只报「新增键」（可登记为预期增量）
      · 修改某条声明 → 只报那一条的差异
    """
    text = strip_comments(text)
    text = strip_custom_props(text)
    out = []
    # 逐个规则块解析，拿到选择器
    for rm in re.finditer(r'([^{}]+)\{([^{}]*)\}', text):
        sel = ' '.join(rm.group(1).split())
        body = rm.group(2)
        for m in DECL.finditer(body):
            prop, val = m.group(1).lower(), m.group(2)
            if 'data:image' in val or 'base64' in val:
                continue
            r = resolve(val, table, set())
            cols = [c.lower() for c in COLOR.findall(r)]
            if cols:
                out.append((sel, prop, cols))
    return out


def png_pixels(b):
    pos = 8
    idat = b''
    w = h = ct = 0
    while pos < len(b):
        ln = struct.unpack('>I', b[pos:pos + 4])[0]
        typ = b[pos + 4:pos + 8]
        data = b[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, depth, ct = struct.unpack('>IIBB', data[:10])
        elif typ == b'IDAT':
            idat += data
        pos += 12 + ln
    raw = zlib.decompress(idat)
    bpp = 4 if ct == 6 else 3
    stride = w * bpp + 1
    prev = bytearray(w * bpp)
    hist = {}
    for y in range(h):
        f = raw[y * stride]
        line = bytearray(raw[y * stride + 1:(y + 1) * stride])
        for x in range(len(line)):
            a = line[x - bpp] if x >= bpp else 0
            bb = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + bb) & 255
            elif f == 3:
                line[x] = (line[x] + (a + bb) // 2) & 255
            elif f == 4:
                p = a + bb - c
                pa = abs(p - a); pb = abs(p - bb); pc = abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (bb if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        prev = line
        for x in range(w):
            i = x * bpp
            if bpp == 4 and line[i + 3] > 200:
                key = (line[i], line[i + 1], line[i + 2])
                hist[key] = hist.get(key, 0) + 1
    if not hist:
        return None
    return max(hist.items(), key=lambda kv: kv[1])[0]


def main():
    cur = io.open(CUR, encoding='utf-8', newline='\n').read()
    bak = io.open(BAK, encoding='utf-8', newline='\n').read()
    light, dark = load_tokens()

    fails = []

    # ── 断言 1：浅色档像素等价 ──
    # 按 (选择器, 属性) 建键比对，与声明顺序无关。
    # 预期增量（2026-10-22 · 角标两态需求）：角标拆成 --on / --dim 两态，
    # 「未选中时淡化」需要新的 background / color 声明 → 登记为预期新增键。
    EXPECTED_NEW_KEYS = {
        ('.tb-badge--on', 'background'),
        ('.tb-badge--dim', 'background'),
        ('.tb-badge--dim', 'color'),
    }
    # 预期迁移：角标底色从基类 `.tb-badge` 移到选中态 `.tb-badge--on`
    # （基类的 background 被删掉，改由两态各自指定）
    EXPECTED_MOVED_KEYS = {
        (('.tb-badge', 'background'), ('.tb-badge--on', 'background')),
    }
    print('== 断言 1 · 浅色档像素等价 ==')
    ca = decl_colors(cur, light)
    cb = decl_colors(bak, light)
    print('  现声明数 %d / 原声明数 %d' % (len(ca), len(cb)))
    ma = {(s, p): c for (s, p, c) in ca}
    mb = {(s, p): c for (s, p, c) in cb}
    diff = 0
    for k in sorted(set(ma) | set(mb)):
        A = ma.get(k)      # 当前文件
        B = mb.get(k)      # 基线文件
        if B is None:
            # 基线里没有 → 当前是新增声明
            if k in EXPECTED_NEW_KEYS:
                print('  ✓ 预期新增键 %s %s = %s' % (k[0], k[1], A))
            else:
                print('  ! 未登记的新增键 %s %s = %s' % (k[0], k[1], A))
                diff += 1
            continue
        if A is None:
            # 基线里有、当前没了 → 声明被删除（除非是登记过的「迁移」）
            moved_to = None
            for (src, dst) in EXPECTED_MOVED_KEYS:
                if src == k and dst in ma:
                    moved_to = dst
                    break
            if moved_to:
                print('  ✓ 预期迁移 %s %s → %s %s' % (k[0], k[1], moved_to[0], moved_to[1]))
            else:
                print('  ★ 声明被删除 %s %s（原 %s）' % (k[0], k[1], B))
                diff += 1
            continue
        for x, y in zip(A, B):
            if norm(x) != norm(y):
                print('  ★ 差异 %s %s: 现 %s ≠ 原 %s' % (k[0], k[1], x, y))
                diff += 1
    if diff:
        fails.append('浅色档不等价 %d 处' % diff)
        print('  结果：不通过')
    else:
        print('  结果：全部一致（不等价 0 处，预期新增键 %d 条已登记）'
              % len(EXPECTED_NEW_KEYS))

    # ── 断言 2：图标资产无损 ──
    print('\n== 断言 2 · 图标资产无损 ==')
    pat = re.compile(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{\s*"
        r"background-image:\s*url\('data:image/png;base64,([^']+)'\)")
    cimgs = {(m.group(1), m.group(2)): m.group(3) for m in pat.finditer(cur)}
    bimgs = {(m.group(1), m.group(2)): m.group(3) for m in pat.finditer(bak)}
    print('  现 %d 张 / 原 %d 张' % (len(cimgs), len(bimgs)))
    if len(cimgs) != 10:
        fails.append('图标数 %d（期望 10）' % len(cimgs))
    for k in sorted(bimgs):
        same = cimgs.get(k) == bimgs[k]
        if not same:
            fails.append('图标 %s/%s 资产不一致' % k)
    print('  逐字节一致：%d/%d' % (sum(1 for k in bimgs if cimgs.get(k) == bimgs[k]),
                                  len(bimgs)))

    # ── 断言 3：深色档换色 ──
    print('\n== 断言 3 · 深色档换色 ==')
    for cls, target_name in (('ic-off', '--sk-tab-ic-off'), ('ic-on', '--sk-tab-ic-on')):
        key = ('0', cls)
        if key not in cimgs:
            continue
        dom = png_pixels(base64.b64decode(cimgs[key]))
        m = re.search(r"\.tab \.%s\s*\{\s*filter:\s*([^;]+);" % cls, cur)
        if not m:
            fails.append('%s 缺深色档 filter' % cls)
            continue
        chain = m.group(1).strip()
        # 复算滤镜结果
        import colorsys
        parts = chain.split()
        r, g, b = dom
        for p in parts:
            fn, arg = p.split('(')
            arg = arg.rstrip(')')
            if fn == 'invert':
                r, g, b = 255 - r, 255 - g, 255 - b
            elif fn == 'hue-rotate':
                deg = float(arg.replace('deg', ''))
                h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
                h = (h + deg / 360.0) % 1.0
                r, g, b = [v * 255 for v in colorsys.hls_to_rgb(h, l, s)]
            elif fn == 'brightness':
                r, g, b = r * float(arg), g * float(arg), b * float(arg)
            elif fn == 'saturate':
                h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
                r, g, b = [v * 255 for v in colorsys.hls_to_rgb(h, l, min(1, s * float(arg)))]
        got = (round(r), round(g), round(b))
        tgt = to_rgba(dark[target_name])[:3]
        d = max(abs(a - b) for a, b in zip(got, tgt))
        ok = d <= 6
        print('  %-6s %s → #%02x%02x%02x  目标 %s #%02x%02x%02x  Δ=%d %s'
              % (cls, chain, got[0], got[1], got[2], target_name,
                 tgt[0], tgt[1], tgt[2], d, 'OK' if ok else '★偏差过大'))
        if not ok:
            fails.append('%s 深色换色偏差 %d' % (cls, d))

    # ── 汇总 ──
    print('\n' + '=' * 56)
    if fails:
        print('不通过：')
        for f in fails:
            print('  · ' + f)
        raise SystemExit(1)
    print('全部通过：浅色档像素级等价 + 资产无损 + 深色换色命中')


if __name__ == '__main__':
    main()
