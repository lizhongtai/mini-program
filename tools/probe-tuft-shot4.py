# -*- coding: utf-8 -*-
"""第4张截图：把红框区域画成 ASCII 色块图，看清「小揪揪」与「顶部黄栏」的几何关系。"""
import zlib, struct

PATH = r"C:\Users\Administrator\.workbuddy\clipboard-images\clipboard-2026-10-23T13-18-24-567Z-c119ae26.png"


def decode_png(path):
    data = open(path, 'rb').read()
    pos = 8; idat = b''
    w = h = ct = None
    while pos < len(data):
        ln = struct.unpack('>I', data[pos:pos + 4])[0]
        typ = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + ln]
        if typ == b'IHDR':
            w, h, bit, ct = struct.unpack('>IIBB', body[:10])
        elif typ == b'IDAT':
            idat += body
        elif typ == b'IEND':
            break
        pos += 12 + ln
    raw = zlib.decompress(idat)
    nch = {0: 1, 2: 3, 4: 2, 6: 4}[ct]
    stride = w * nch
    out = bytearray(h * stride); prev = bytearray(stride); p = 0
    for y in range(h):
        f = raw[p]; p += 1
        line = bytearray(raw[p:p + stride]); p += stride
        if f == 1:
            for i in range(nch, stride): line[i] = (line[i] + line[i - nch]) & 0xFF
        elif f == 2:
            for i in range(stride): line[i] = (line[i] + prev[i]) & 0xFF
        elif f == 3:
            for i in range(stride):
                a = line[i - nch] if i >= nch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif f == 4:
            for i in range(stride):
                a = line[i - nch] if i >= nch else 0
                b = prev[i]; c = prev[i - nch] if i >= nch else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, nch, out


w, h, nch, px = decode_png(PATH)
print('截图 %dx%d nch=%d' % (w, h, nch))


def get(x, y):
    x = max(0, min(w - 1, x)); y = max(0, min(h - 1, y))
    i = (y * w + x) * nch
    return px[i], px[i + 1], px[i + 2]


def hx(c): return '#%02X%02X%02X' % tuple(int(v) for v in c)


reds = [(x, y) for y in range(0, h) for x in range(0, w)
        if get(x, y)[0] > 180 and get(x, y)[1] < 110 and get(x, y)[2] < 110
        and get(x, y)[0] - get(x, y)[1] > 90]
xs = [p[0] for p in reds]; ys = [p[1] for p in reds]
BX0, BX1, BY0, BY1 = min(xs), max(xs), min(ys), max(ys)
print('红框 bbox x:%d..%d y:%d..%d  (宽%d 高%d)' % (BX0, BX1, BY0, BY1, BX1 - BX0, BY1 - BY0))


def cls(c):
    r, g, b = c
    if r > 180 and g < 110 and b < 110 and r - g > 90: return 'R'   # 红框线
    if r > 200 and g > 160 and b < 120: return 'y'                  # 顶部黄栏
    if b > 140 and b - g > 30 and b - r > 10: return 'P'            # 蓝紫主体
    if r > 120 and b > 120 and r - g > 40 and b - g > 40: return 'W'  # 粉紫（被白团冲淡）
    if r < 90 and g < 90 and b < 90: return '#'                      # 近黑（字标）
    if r > 230 and g > 230 and b > 230: return '.'                   # 白
    if r > 150 and g > 130 and b > 130: return '-'                   # 浅色过渡
    return '?'


# 区域：红框向上扩到状态栏底，向下扩到身体内部
X0, X1 = max(0, BX0 - 30), min(w, BX1 + 130)
Y0, Y1 = max(0, BY0 - 6), min(h, BY1 + 70)
STEP = 4
print('\n区域 x:%d..%d y:%d..%d  step=%d' % (X0, X1, Y0, Y1, STEP))
head = '      ' + ''.join(str((x // STEP) % 10) for x in range(X0, X1, STEP))
print(head)
for y in range(Y0, Y1, STEP):
    row = 'y=%-4d' % y
    for x in range(X0, X1, STEP):
        row += cls(get(x, y))
    print(row)

print('\n-- 关键竖直剖面 --')
for px_ in (BX0 + 60, BX0 + 120, BX1 - 10, BX1 + 30):
    print('x=%d:' % px_)
    prev = None
    for y in range(Y0, Y1):
        c = get(px_, y); k = cls(c)
        if k != prev:
            print('    y=%-4d -> %s  %s' % (y, k, hx(c)))
            prev = k
