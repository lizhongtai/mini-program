# -*- coding: utf-8 -*-
"""
诊断截图里「小揪揪」与「身体」的实际色差。
纯 zlib 手写 PNG 解码（无 PIL 依赖），支持 filter 0-4。
"""
import zlib, struct, sys, os

PATH = sys.argv[1] if len(sys.argv) > 1 else \
    r"C:\Users\Administrator\.workbuddy\clipboard-images\clipboard-2026-10-23T06-38-10-248Z-bb86765f.png"


def decode_png(path):
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    pos = 8
    w = h = bit = ct = None
    idat = b''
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
    nch = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ct]
    assert bit == 8, 'only 8bit supported, got %s' % bit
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
print('size %d x %d  nch=%d' % (w, h, nch))


def get(x, y):
    x = max(0, min(w - 1, x)); y = max(0, min(h - 1, y))
    i = (y * w + x) * nch
    return px[i], px[i + 1], px[i + 2]


def hx(c):
    return '#%02X%02X%02X' % c


# ---------- 1. 先找「蓝色域」的边界：逐行统计蓝色像素数量 ----------
def is_blue(c):
    r, g, b = c
    return b > 120 and b - r > 40 and b - g > 40


print('\n-- 逐行蓝色像素跨度（y, 蓝色像素数, xmin, xmax）--')
prev_n = -1
for y in range(0, h, 6):
    xs = [x for x in range(0, w, 2) if is_blue(get(x, y))]
    n = len(xs)
    if n != prev_n or (n and y % 24 == 0):
        print('  y=%4d  n=%4d  x=%s..%s' % (y, n, xs[0] if xs else '-', xs[-1] if xs else '-'))
    prev_n = n
