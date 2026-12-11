# -*- coding: utf-8 -*-
"""逐像素剖面：判定小揪揪边缘是 1-2px 硬边还是宽渐变。"""
import zlib, struct

PATH = r"C:\Users\Administrator\.workbuddy\clipboard-images\clipboard-2026-10-23T06-40-38-662Z-bb86765f.png"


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
    nch = 3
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
    return w, h, out


w, h, px = decode_png(PATH)


def get(x, y):
    i = (y * w + x) * 3
    return px[i], px[i + 1], px[i + 2]


def hx(c): return '#%02X%02X%02X' % c


def row(y, x0, x1):
    print('  行 y=%d （逐像素）' % y)
    for x in range(x0, x1 + 1):
        c = get(x, y)
        tag = ''
        if x > x0:
            p = get(x - 1, y)
            d = max(abs(c[i] - p[i]) for i in range(3))
            if d >= 5: tag = '  <<< Δ%d' % d
        print('    x=%-4d %s  G=%-3d%s' % (x, hx(c), c[1], tag))


print('===== A. 小揪揪左边缘剖面（y=186，下半个圆内）=====')
row(186, 108, 152)

print('\n===== B. 小揪揪右边缘剖面（y=186）=====')
row(186, 208, 248)

print('\n===== C. 身体顶边剖面（x=180，由上到下穿过衔接处）=====')
for y in range(160, 200):
    c = get(180, y)
    tag = ''
    if y > 160:
        p = get(180, y - 1)
        d = max(abs(c[i] - p[i]) for i in range(3))
        if d >= 5: tag = '  <<< Δ%d' % d
    print('    y=%-4d %s  G=%-3d%s' % (y, hx(c), c[1], tag))

print('\n===== D. 身体顶边剖面（x=300，远离小揪揪处做对照）=====')
for y in range(160, 200):
    c = get(300, y)
    tag = ''
    if y > 160:
        p = get(300, y - 1)
        d = max(abs(c[i] - p[i]) for i in range(3))
        if d >= 5: tag = '  <<< Δ%d' % d
    print('    y=%-4d %s  G=%-3d%s' % (y, hx(c), c[1], tag))
