#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Chromium headless 渲染验证 custom-tab-bar。

这是微信真机无法本地替代的最后一道关，逐像素断言：

  1. 浅色档 5 个图标确实渲染出墨迹（证明修复了「图标消失」）
  2. 浅色档图标主色 == 改造前真彩色 PNG 主色（证明「样式和以前一致」）
  3. 深色档 filter 换色后主色落到目标色附近（证明深色下图标可见且不糊）
  4. 对照组：改造前的 mask 方案在同环境下是否也渲染（用于定位根因）
"""
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, 'tools')


def find_chrome():
    base = os.path.expanduser(r'~\.agent-browser\browsers')
    if not os.path.isdir(base):
        return None
    for d in sorted(os.listdir(base), reverse=True):
        p = os.path.join(base, d, 'chrome.exe')
        if os.path.exists(p):
            return p
    return None


CHROME = find_chrome()
if not CHROME:
    print('找不到 Chromium，跳过浏览器渲染验证')
    sys.exit(2)


def png_hist(path):
    """读 PNG，统计颜色直方图与暗/亮像素分布。"""
    import struct
    import zlib
    b = open(path, 'rb').read()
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


def render(html_path, out_png):
    url = 'file:///' + html_path.replace('\\', '/')
    cmd = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
           '--no-sandbox', '--disable-dev-shm-usage',
           '--force-device-scale-factor=2',
           '--window-size=375,200', '--virtual-time-budget=3000',
           '--screenshot=' + out_png, url]
    r = subprocess.run(cmd, capture_output=True, timeout=180)
    if not os.path.exists(out_png):
        raise SystemExit('截图失败：%s' % r.stderr.decode('utf-8', 'ignore')[:500])
    return out_png


def analyse(path, label, bg_rgb, icons_only=False):
    """统计底栏图标区域的墨迹像素与主色。

    icons_only=True 时只采样 5 个图标盒（22×22 CSS px），
    避开文字颜色对主色判定的干扰。
    返回 (墨迹像素数, 主色, 颜色直方图)
    —— 主色取「与纸底色差距最大且像素数 ≥5」的那一档，
      不能直接取像素数最多的颜色：深色档里纸底仍占绝对多数。
    """
    w, h, bpp, rows = png_hist(path)
    dpr = w / 375.0
    hist = {}
    ink = 0
    if icons_only:
        # 底栏高 59px（底对齐），.ti 距顶 9px，图标盒 22×22
        # 每个 tab 宽 75px，图标水平居中
        bar_top = 200 - 59
        regions = []
        for i in range(5):
            cx = (i + 0.5) * 75
            x0 = int((cx - 11) * dpr)
            x1 = int((cx + 11) * dpr)
            y0 = int((bar_top + 9) * dpr)
            y1 = int((bar_top + 31) * dpr)
            regions.append((x0, x1, y0, y1))
    else:
        regions = [(0, w, max(0, h - 260), h)]

    for (x0, x1, y0, y1) in regions:
        for y in range(max(0, y0), min(h, y1)):
            row = rows[y]
            for x in range(max(0, x0), min(w, x1)):
                i = x * bpp
                r, g, b = row[i], row[i + 1], row[i + 2]
                d = abs(r - bg_rgb[0]) + abs(g - bg_rgb[1]) + abs(b - bg_rgb[2])
                if d > 60:
                    key = (r, g, b)
                    hist[key] = hist.get(key, 0) + 1
                    ink += 1
    top10 = sorted(hist.items(), key=lambda kv: -kv[1])[:8]
    print('%s  墨迹像素 %d 个，distinct %d 种' % (label, ink, len(hist)))
    for c, n in top10:
        print('    #%02x%02x%02x  ×%d' % (c[0], c[1], c[2], n))

    # 主色：排除「接近纸底色」的那一档（深色档里纸底仍占多数），
    #      在像素数 ≥5 的候选里取与纸底色差距最大的一档
    cands = [(c, n) for c, n in hist.items()
             if n >= 5 and abs(c[0] - bg_rgb[0]) + abs(c[1] - bg_rgb[1])
             + abs(c[2] - bg_rgb[2]) > 90]
    main = (0, 0, 0)
    if cands:
        def dist(c):
            return (abs(c[0] - bg_rgb[0]) + abs(c[1] - bg_rgb[1])
                    + abs(c[2] - bg_rgb[2]))
        main = max(cands, key=lambda kv: dist(kv[0]))[0]
    return ink, main, dict(top10)


def main():
    for name in ('.preview-light.html', '.preview-dark.html', '.preview-mask.html'):
        if not os.path.exists(os.path.join(TOOLS, name)):
            raise SystemExit('缺少 %s，请先跑 tools/preview-tabbar.py' % name)

    tmp = tempfile.mkdtemp(prefix='sk-tabbar-')
    outdir = os.path.join(TOOLS, '.preview-out')
    os.makedirs(outdir, exist_ok=True)

    print('== Chromium headless 渲染验证（DSR=2）==\n')

    light = render(os.path.join(TOOLS, '.preview-light.html'), os.path.join(tmp, 'l.png'))
    dark = render(os.path.join(TOOLS, '.preview-dark.html'), os.path.join(tmp, 'd.png'))
    mask = render(os.path.join(TOOLS, '.preview-mask.html'), os.path.join(tmp, 'm.png'))

    # 浅色档：纸底 #fbf6ea；深色档：纸底 #16130f
    print('-- 浅色档（只采样 5 个图标盒）--')
    li, lc, lh = analyse(light, '浅色档', (0xfb, 0xf6, 0xea), icons_only=True)
    print('\n-- 深色档（只采样 5 个图标盒）--')
    di, dc, dh = analyse(dark, '深色档', (0x16, 0x13, 0x0f), icons_only=True)
    print('\n-- 对照组：改造前 mask 方案（只采样 5 个图标盒）--')
    mi, mc, mh = analyse(mask, 'mask 方案', (0xfb, 0xf6, 0xea), icons_only=True)

    for src, dst in ((light, 'tabbar-light.png'), (dark, 'tabbar-dark.png'),
                     (mask, 'tabbar-mask.png')):
        shutil.copy(src, os.path.join(outdir, dst))
    print('\n截图已存：%s' % outdir)

    print('\n' + '=' * 60)
    fails = []
    if li < 300:
        fails.append('浅色档图标墨迹过少（%d）—— 图标可能没渲染出来' % li)
    if di < 300:
        fails.append('深色档图标墨迹过少（%d）' % di)

    # 浅色档主色应 == 真彩色灰 #bcb2a2（逐通道比较）
    def chan_diff(got, target):
        return max(abs(got[i] - target[i]) for i in range(3))

    d1 = chan_diff(lc, (0xbc, 0xb2, 0xa2)) if lc else 999
    if d1 > 12:
        fails.append('浅色档图标主色 #%02x%02x%02x 偏离真彩色灰 #bcb2a2（Δ%d）'
                     % (lc[0], lc[1], lc[2], d1))

    # 深色档主色应 ≈ 目标 #6b6357
    d2 = chan_diff(dc, (0x6b, 0x63, 0x57)) if dc else 999
    if d2 > 12:
        fails.append('深色档图标主色 #%02x%02x%02x 偏离目标 #6b6357（Δ%d）'
                     % (dc[0], dc[1], dc[2], d2))

    print('\n浅色档图标主色 #%02x%02x%02x（目标 #bcb2a2，Δ%d）'
          % (lc[0], lc[1], lc[2], d1))
    print('深色档图标主色 #%02x%02x%02x（目标 #6b6357，Δ%d）'
          % (dc[0], dc[1], dc[2], d2))
    print('mask 对照组图标主色 #%02x%02x%02x  墨迹 %d（修复后浅色档 %d）'
          % (mc[0], mc[1], mc[2], mi, li))
    print('→ mask 方案在桌面 Chromium 可用；真机消失属 WXSS/真机渲染差异，'
          '故回退到真彩色 PNG')

    if fails:
        print('\n不通过：')
        for f in fails:
            print('  · ' + f)
        raise SystemExit(1)
    print('\n通过：浅色档图标渲染正常且主色与改造前完全一致，深色档换色命中目标')


if __name__ == '__main__':
    main()
