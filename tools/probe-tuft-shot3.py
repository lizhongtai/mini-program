# -*- coding: utf-8 -*-
"""分析第三张截图：顶部 GLTTT 与头部（含小揪揪）在收尾阶段的衔接。"""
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


reds = [(x, y) for y in range(0, h, 2) for x in range(0, w, 2)
        if get(x, y)[0] > 180 and get(x, y)[1] < 110 and get(x, y)[2] < 110
        and get(x, y)[0] - get(x, y)[1] > 90]
xs = [p[0] for p in reds]; ys = [p[1] for p in reds]
BX0, BX1, BY0, BY1 = min(xs), max(xs), min(ys), max(ys)
print('红框 bbox x:%d..%d y:%d..%d' % (BX0, BX1, BY0, BY1))


def is_purple(c):
    r, g, b = c
    return b > 110 and b - g > 45 and b - r > 30


print('\n-- 逐行紫色跨度（找头部顶边 / 小揪揪轮廓）--')
for y in range(max(0, BY0 - 10), min(BY1 + 90, h), 4):
    seq = [x for x in range(0, min(w, BX1 + 120)) if is_purple(get(x, y))]
    if seq:
        print('  y=%-4d 紫 x:%d..%d 宽=%d  中点色=%s'
              % (y, seq[0], seq[-1], len(seq), hx(get((seq[0] + seq[-1]) // 2, y))))
    else:
        print('  y=%-4d 无紫' % y)

print('\n-- 竖直扫描（x=红框中点）--')
cx = (BX0 + BX1) // 2
for y in range(BY0 - 6, min(BY1 + 80, h), 4):
    c = get(cx, y)
    print('  y=%-4d %s  %s' % (y, hx(c), '紫' if is_purple(c) else ''))

print('\n-- 框内网格 --')
step = 12
print('      ' + ''.join('%-9d' % x for x in range(BX0, BX1 + 1, step * 2)))
for y in range(BY0, BY1 + 1, step):
    row = 'y=%-4d ' % y
    for x in range(BX0, BX1 + 1, step * 2):
        row += '%-9s' % hx(get(x, y))
    print(row)
