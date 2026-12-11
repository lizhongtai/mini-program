# -*- coding: utf-8 -*-
"""验收真实组件渲染：小揪揪存在性 / 静止态无接缝 / 特写态接缝是否消除 / 五官未被遮挡。"""
import zlib, struct, math

PATH = r"D:\Program Files\code\课外教师排课与教学管理系统\miniapp\sketchbook-native\tools\_tuft-real.png"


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
print('渲染 %dx%d' % (w, h))


def get(x, y):
    i = (y * w + x) * nch
    return px[i], px[i + 1], px[i + 2]


def hx(c): return '#%02X%02X%02X' % tuple(int(v) for v in c)


def avg(x0, x1, y0, y1):
    s = [0, 0, 0]; n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            c = get(x, y)
            s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n += 1
    return tuple(v / n for v in s)


def seam(name, body_top):
    row = body_top + 30
    body = avg(200, 236, row - 1, row + 2)
    tuft = avg(300, 340, row - 1, row + 2)
    d = [tuft[i] - body[i] for i in range(3)]
    print('\n[%s] 取样行 y=%d' % (name, row))
    print('  本体(圆外) %s   小揪揪(圆内) %s' % (hx(body), hx(tuft)))
    print('  ★ ΔR=%+.1f ΔG=%+.1f ΔB=%+.1f   台阶=%d' % (d[0], d[1], d[2], abs(round(max(d, key=abs)))))
    return abs(round(max(d, key=abs)))


# 1) 小揪揪存在性：身体顶边上方 20 设备像素、圆心 x=315 处应为紫色而非黄底
print('\n--- 小揪揪存在性 ---')
for label, body_top in [('静止态', 120), ('特写态', 1200)]:
    above = get(315, body_top - 20)
    outside = get(120, body_top - 20)
    ok = (above[2] > above[1] + 30) and (outside[1] > 150)
    print('  %s: 圆心上方=%s  同高度左侧(黄底)=%s  → %s'
          % (label, hx(above), hx(outside), '小揪揪已渲染' if ok else '★ 异常'))

# 2) 接缝
rest = seam('静止态（应无缝，两者同为纯色）', 120)
clos = seam('特写态（本次修复目标）', 1200)

# 3) 五官未被光照层遮挡：眼睛白球
print('\n--- 五官可见性（眼睛白球中心）---')
for label, body_top in [('静止态', 120), ('特写态', 1200)]:
    # .mood__eye: top 44rpx=22px, 宽高 56px, left calc(50% - 65px)=122.5px
    ex = int((122.5 + 28) * 3)
    ey = body_top + int((22 + 28) * 3)
    c = get(ex, ey)
    print('  %s: (%d,%d) = %s  → %s' % (label, ex, ey, hx(c),
          '白球可见' if min(c) > 180 else '★ 被遮挡'))

print('\n===== 结论 =====')
print('  静止态接缝 %d、特写态接缝 %d（修复前对照渲染为 23）' % (rest, clos))
