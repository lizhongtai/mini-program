# -*- coding: utf-8 -*-
"""定位用户手绘红框，并在框内输出降采样色值网格 + 相邻色差热点。"""
import zlib, struct, sys

PATH = r"C:\Users\Administrator\.workbuddy\clipboard-images\clipboard-2026-10-23T06-40-38-662Z-bb86765f.png"


def decode_png(path):
    data = open(path, 'rb').read()
    pos = 8; idat = b''
    w = h = bit = ct = None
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
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        f = raw[p]; p += 1
        line = bytearray(raw[p:p + stride]); p += stride
        if f == 1:
            for i in range(nch, stride):
                line[i] = (line[i] + line[i - nch]) & 0xFF
        elif f == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif f == 3:
            for i in range(stride):
                a = line[i - nch] if i >= nch else 0
                line[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif f == 4:
            for i in range(stride):
                a = line[i - nch] if i >= nch else 0
                b = prev[i]
                c = prev[i - nch] if i >= nch else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 0xFF
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, nch, out


w, h, nch, px = decode_png(PATH)
print('size %dx%d nch=%d' % (w, h, nch))


def get(x, y):
    i = (y * w + x) * nch
    return px[i], px[i + 1], px[i + 2]


def hx(c):
    return '#%02X%02X%02X' % c


# ---- 找手绘红框：红色描边像素（R 高、G/B 低）----
reds = []
for y in range(0, h, 1):
    for x in range(0, w, 1):
        r, g, b = get(x, y)
        if r > 150 and g < 90 and b < 90 and r - g > 90:
            reds.append((x, y))
xs = [p[0] for p in reds]; ys = [p[1] for p in reds]
print('红框像素数=%d  bbox x:%d..%d  y:%d..%d' % (len(reds), min(xs), max(xs), min(ys), max(ys)))
BX0, BX1, BY0, BY1 = min(xs), max(xs), min(ys), max(ys)

# ---- 框内降采样网格 ----
step = 12
print('\n---- 框内色值网格 (每 %dpx 采样, 行=y 列=x) ----' % step)
hdr = '      ' + ''.join('%-9d' % x for x in range(BX0, BX1 + 1, step * 2))
print(hdr)
for y in range(BY0, BY1 + 1, step):
    row = 'y=%-4d ' % y
    for x in range(BX0, BX1 + 1, step * 2):
        row += '%-9s' % hx(get(x, y))
    print(row)

# ---- 蓝色域内：找「水平方向的色值突变」= 小揪揪与身体的接缝 ----
def is_purple(c):
    r, g, b = c
    return b > 120 and b - g > 60 and b - r > 40

print('\n---- 蓝紫色域内 水平扫描：列内色值跨度 (x, y范围, 首色, 末色, Δ) ----')
for x in range(BX0 + 10, BX1 - 5, 16):
    seq = [(y, get(x, y)) for y in range(BY0, min(BY1, 260))]
    seq = [(y, c) for y, c in seq if is_purple(c)]
    if len(seq) < 6:
        continue
    c0, c1 = seq[len(seq) // 6][1], seq[-len(seq) // 6][1]
    d = max(abs(c0[i] - c1[i]) for i in range(3))
    print('  x=%-4d y:%d..%d  %s -> %s   maxΔ=%d' % (x, seq[0][0], seq[-1][0], hx(c0), hx(c1), d))

# ---- 找单行内的突变点（垂直边缘）：x 方向相邻像素 Δ 大 ----
print('\n---- 垂直突变点（沿 x 扫描，Δ>18 视为轮廓）----')
for y in range(BY0 + 4, min(BY1, 200), 8):
    hits = []
    for x in range(BX0 + 2, BX1 - 2):
        a = get(x - 1, y); b = get(x + 1, y)
        if is_purple(a) and is_purple(b):
            d = max(abs(a[i] - b[i]) for i in range(3))
            if d > 18:
                hits.append((x, d))
    if hits:
        print('  y=%-4d %s' % (y, ', '.join('x%d Δ%d' % t for t in hits[:8])))
