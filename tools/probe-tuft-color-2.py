# -*- coding: utf-8 -*-
import zlib, struct, sys
sys.path.insert(0, r'D:\Program Files\code\课外教师排课与教学管理系统\miniapp\sketchbook-native\tools')
from importlib import import_module
probe = import_module('probe-tuft-color') if False else None

# 复制解码逻辑（避免 import 触发脚本主体）
PATH = r"C:\Users\Administrator\.workbuddy\clipboard-images\clipboard-2026-10-23T06-38-10-248Z-bb86765f.png"

exec(open(r'D:\Program Files\code\课外教师排课与教学管理系统\miniapp\sketchbook-native\tools\probe-tuft-color.py',
          encoding='utf-8').read().split('# ---------- 1.')[0].replace("sys.argv[1] if len(sys.argv) > 1 else", "''or "))

print('\n================ 竖向扫描 x=181（小揪揪中心 → 身体内部）================')
for y in range(128, 268, 4):
    c = get(181, y)
    print('  y=%4d  %s  rgb=%s' % (y, hx(c), c))

print('\n================ 横向扫描 y=155（穿过小揪揪）================')
for x in range(110, 260, 8):
    c = get(x, 155)
    print('  x=%4d  %s' % (x, hx(c)))

print('\n================ 横向扫描 y=200（身体，小揪揪正下方）================')
for x in range(20, 300, 16):
    c = get(x, 200)
    print('  x=%4d  %s' % (x, hx(c)))

print('\n================ 横向扫描 y=240（身体更下方）================')
for x in range(20, 300, 16):
    c = get(x, 240)
    print('  x=%4d  %s' % (x, hx(c)))

print('\n================ 区域均值 ================')
def avg(x0, x1, y0, y1):
    n = 0; s = [0, 0, 0]
    for y in range(y0, y1):
        for x in range(x0, x1):
            c = get(x, y)
            s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n += 1
    return tuple(v // n for v in s)

regions = {
    '小揪揪 中心块':        (155, 210, 140, 168),
    '小揪揪 左半':          (135, 165, 148, 170),
    '小揪揪 右半':          (200, 230, 148, 170),
    '身体 紧贴衔接处下方':  (155, 210, 178, 196),
    '身体 左侧(远)':        (40, 90, 200, 240),
    '身体 中部':            (300, 380, 200, 240),
    '身体 下部':            (300, 380, 700, 740),
    '黄底':                 (300, 380, 60, 90),
}
for k, v in regions.items():
    c = avg(*v)
    print('  %-22s %s  rgb=%s' % (k, hx(c), c))

a = avg(155, 210, 140, 168)
b = avg(155, 210, 178, 196)
print('\n  ★ 小揪揪 vs 紧邻身体  Δ = (%+d, %+d, %+d)' % (a[0]-b[0], a[1]-b[1], a[2]-b[2]))
