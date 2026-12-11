#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""调试：打印预览截图逐行的「非背景像素数」剖面，用于定位底栏与图标的真实位置。"""
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, 'tools')

sys.path.insert(0, TOOLS)
import importlib.util
spec = importlib.util.spec_from_file_location('vtr', os.path.join(TOOLS, 'verify-tabbar-render.py'))
vtr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vtr)

name = sys.argv[1] if len(sys.argv) > 1 else '.preview-light.html'
bg = tuple(int(sys.argv[2][i:i + 2], 16) for i in (0, 2, 4)) if len(sys.argv) > 2 else (0xfb, 0xf6, 0xea)

tmp = tempfile.mkdtemp(prefix='sk-dbg-')
png = vtr.render(os.path.join(TOOLS, name), os.path.join(tmp, 'x.png'))
w, h, bpp, rows = vtr.png_hist(png)
print('%s  %dx%d  dpr=%.2f' % (name, w, h, w / 375.0))
print('逐行非背景像素数（每 4 行采样一次）：')
for y in range(0, h, 4):
    cnt = 0
    for x in range(w):
        i = x * bpp
        d = (abs(rows[y][i] - bg[0]) + abs(rows[y][i + 1] - bg[1])
             + abs(rows[y][i + 2] - bg[2]))
        if d > 60:
            cnt += 1
    if cnt:
        bar = '#' * min(60, cnt // 4)
        print('  y=%4d (%6.1f CSS px)  n=%-5d %s' % (y, y / (w / 375.0), cnt, bar))
