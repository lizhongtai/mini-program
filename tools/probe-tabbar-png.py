#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""解码 tab-bar 图标 PNG，输出主色与「反色 + 色相回旋 180°」的预测值。

用途：为深色档的图标着色方案提供数学依据（不改资产、只改渲染）。
"""
import base64
import colorsys
import io
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAK = os.path.join(ROOT, '..', '.workbuddy', 'artifacts', 'phase2-backup',
                   'custom-tab-bar', 'index.wxss.bak.orig')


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


def dominant(b):
    w, h, bpp, rows = decode_png(b)
    hist = {}
    for row in rows:
        for x in range(w):
            i = x * bpp
            if bpp == 4:
                if row[i + 3] < 200:
                    continue
            key = (row[i], row[i + 1], row[i + 2])
            hist[key] = hist.get(key, 0) + 1
    top = sorted(hist.items(), key=lambda kv: -kv[1])[:3]
    return w, h, top, sum(hist.values())


def invert_hue180(rgb):
    """CSS filter: invert(1) hue-rotate(180deg) 的等效数学。"""
    r, g, b = [255 - v for v in rgb]
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    h = (h + 0.5) % 1.0
    r2, g2, b2 = colorsys.hls_to_rgb(h, l, s)
    return (round(r2 * 255), round(g2 * 255), round(b2 * 255))


def main():
    bak = io.open(BAK, encoding='utf-8', newline='\n').read()
    pat = re.compile(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{\s*"
        r"background-image:\s*url\('data:image/png;base64,([^']+)'\)")
    hits = pat.findall(bak)
    print('改造前 background-image 图标数：%d' % len(hits))
    for idx, cls, b64 in hits:
        b = base64.b64decode(b64)
        w, h, top, opaque = dominant(b)
        dom = top[0][0]
        inv = invert_hue180(dom)
        print('  ti-%s %-6s %dx%d  主色=#%02x%02x%02x  不透明像素=%d  '
              'invert+hue180 -> #%02x%02x%02x'
              % (idx, cls, w, h, dom[0], dom[1], dom[2], opaque,
                 inv[0], inv[1], inv[2]))


if __name__ == '__main__':
    main()
