# -*- coding: utf-8 -*-
"""测量对照渲染中小揪揪与本体在「特写态」的色差台阶。"""
import zlib, struct

PATH = r"D:\Program Files\code\课外教师排课与教学管理系统\miniapp\sketchbook-native\tools\_tuft-seam.png"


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
print('渲染尺寸 %dx%d nch=%d （375x640 @dpr3 预期 1125x1920）' % (w, h, nch))


def get(x, y):
    i = (y * w + x) * nch
    return px[i], px[i + 1], px[i + 2]


def hx(c): return '#%02X%02X%02X' % c


def avg(x0, x1, y0, y1):
    s = [0, 0, 0]; n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            c = get(x, y); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; n += 1
    return tuple(v / n for v in s)


def report(name, body_top_px):
    """body_top_px: 身体上边缘在截图中的 y（设备像素）"""
    cy = body_top_px                      # 圆心 = 身体上边缘
    row = cy + 30                         # 圆心下方 30 设备像素处取样（圆内）
    print('\n===== %s（圆心 y=%d，取样行 y=%d）=====' % (name, cy, row))
    # 小揪揪在该行的横向范围：圆心 x=315，半径 90
    import math
    half = math.sqrt(90 ** 2 - 30 ** 2)
    print('  小揪揪在该行 x 范围 ≈ %.1f .. %.1f' % (315 - half, 315 + half))
    prof = []
    for x in range(190, 450, 6):
        c = get(x, row)
        prof.append((x, c))
    print('  剖面: ' + ' '.join('%d:%s' % (x, hx(c)) for x, c in prof))
    body = avg(200, 236, row - 1, row + 2)      # 圆左外侧的本体
    tuft = avg(300, 340, row - 1, row + 2)      # 圆心正上/下的圆内
    d = [tuft[i] - body[i] for i in range(3)]
    print('  本体(圆外)  %s' % hx(tuple(int(v) for v in body)))
    print('  小揪揪(圆内) %s' % hx(tuple(int(v) for v in tuft)))
    print('  ★ 色差 ΔR=%+.1f ΔG=%+.1f ΔB=%+.1f   |ΔG|=%d' % (d[0], d[1], d[2], abs(round(d[1]))))
    return abs(round(d[1]))


# 页面里三块 stage 的 top 分别是 40px / 300px / 560px，dpr=3
old_d = report('A 旧写法（::before 无 shadow）', 40 * 3)
new_d = report('B 等比缩放光照（已否决）', 300 * 3)
ov_d = report('C 光照层覆盖（小揪揪排在光照层之下）', 560 * 3)
print('\n===== 结论 =====')
print('  A 旧写法        |ΔG| = %d' % old_d)
print('  B 等比缩放      |ΔG| = %d  （比 A 更差，否决）' % new_d)
print('  C 覆盖层        |ΔG| = %d  （相对 A 降幅 %.0f%%）' % (ov_d, (1 - ov_d / max(old_d, 1)) * 100))
