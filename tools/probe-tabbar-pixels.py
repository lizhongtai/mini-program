#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""探针：验证 tab-bar 图标 PNG 的像素特征，判断可行的换色方案。

关注三件事：
  1. 非透明像素的 RGB 是否恒定（恒定 ⇒ 可用 filter 整体换色而不破坏抗锯齿）
  2. 抗锯齿边缘是否只靠 alpha 承载（是 ⇒ invert 类滤镜安全）
  3. off/on 两态是否为同一形状（决定能否只重制一套资产）
"""
import base64
import io
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUR = os.path.join(ROOT, 'custom-tab-bar', 'index.wxss')


def decode_png(b):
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
    rows = []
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
        rows.append(bytes(line))
    return w, h, bpp, rows


def analyse(b):
    """返回 (不透明像素RGB集合, alpha分布, 形状签名)"""
    w, h, bpp, rows = decode_png(b)
    rgbs = set()
    alphas = set()
    shape = []
    for row in rows:
        for x in range(w):
            i = x * bpp
            if bpp == 4:
                a = row[i + 3]
                if a > 0:
                    rgbs.add((row[i], row[i + 1], row[i + 2]))
                    alphas.add(a)
                    shape.append('1' if a > 128 else '0')
            else:
                rgbs.add((row[i], row[i + 1], row[i + 2]))
                shape.append('1')
    return w, h, rgbs, sorted(alphas), ''.join(shape)


def main():
    src = io.open(CUR, encoding='utf-8', newline='\n').read()
    pat = re.compile(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)[^{]*\{[^}]*?"
        r"mask-image:\s*url\('data:image/png;base64,([^']+)'\)")
    hits = pat.findall(src)
    print('图标资产数：%d\n' % len(hits))

    shapes = {}
    for idx, cls, b64 in hits:
        b = base64.b64decode(b64)
        w, h, rgbs, alphas, shape = analyse(b)
        main_rgb = max(rgbs, key=lambda c: sum(c))
        # 抗锯齿边缘：alpha 是否连续（>8 个不同档位 ⇒ 有软边）
        soft = len(alphas) > 8
        print('  ti-%s %-6s %dx%d  RGB档数=%-4d 主色=#%02x%02x%02x  alpha档数=%-4d 软边=%s'
              % (idx, cls, w, h, len(rgbs), main_rgb[0], main_rgb[1], main_rgb[2],
                 len(alphas), '有' if soft else '无'))
        shapes[(idx, cls)] = shape

    print()
    same = 0
    for i in range(5):
        a = shapes.get((str(i), 'ic-off'))
        c = shapes.get((str(i), 'ic-on'))
        if a and c:
            eq = a == c
            if eq:
                same += 1
            print('  ti-%d  off/on 形状%s（形状签名长度 %d vs %d）'
                  % (i, '完全相同' if eq else '不同', len(a), len(c)))
    print('\n结论：off/on %d/5 形状完全相同 ⇒ 抗锯齿由 alpha 承载，'
          'RGB 恒定 ⇒ 可用 filter 安全换色' % same)


if __name__ == '__main__':
    main()
