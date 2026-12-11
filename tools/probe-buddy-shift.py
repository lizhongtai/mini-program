"""临时诊断：把 mood-buddy 里配合旧蓝底的色，全部换算到新紫底 #6A0DAD 的色系。

关键修正：colorsys.rgb_to_hls 返回顺序是 (h, l, s)，必须显式重排，
否则 l/s 互换 → 阴影色被算成浅灰紫。

换算原则（保持「明暗层次不变、只换色相归属」）：
  · 主体底色：直接用目标值 #6A0DAD
  · closeup 底色：同色相(H 不变)、按旧设计的 S/L 比例关系取更深的同族紫
  · 深色阴影/高光：色相向新底色方向插值（不是强制转到 275），
    S/L 保持不变 —— 阴影的作用是"制造暗部"，明暗关系不能被破坏
"""
import colorsys


def to_hsl(c):
    r = int(c[1:3], 16) / 255
    g = int(c[3:5], 16) / 255
    b = int(c[5:7], 16) / 255
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return h, s, l          # 显式重排为 (h, s, l)


def to_hex(h, s, l):
    r, g, b = colorsys.hls_to_rgb(h / 360.0, l, s)
    return '#%02X%02X%02X' % (round(r * 255), round(g * 255), round(b * 255))


OLD = '#6c5ce7'
NEW = '#6A0DAD'
ho, so, lo = to_hsl(OLD)
hn, sn, ln = to_hsl(NEW)
print('旧底色 %s  H=%.1f S=%.3f L=%.3f' % (OLD, ho * 360, so, lo))
print('新底色 %s  H=%.1f S=%.3f L=%.3f' % (NEW, hn * 360, sn, ln))
print()

# ---- closeup 底色：保持"比主色更深、更浓"的同族关系 ----
hc, sc, lc = to_hsl('#5a48d6')
# 旧设计中 closeup 相对主色的 S/L 比例
ds_ratio = sc / so
dl_ratio = lc / lo
new_closeup = to_hex(hn * 360, min(1.0, sn * ds_ratio), max(0.0, ln * dl_ratio))
print('closeup 底色：旧 #5a48d6 (H=%.1f S=%.3f L=%.3f)' % (hc * 360, sc, lc))
print('  旧 S/L 比例 S×%.3f L×%.3f → 新 %s' % (ds_ratio, dl_ratio, new_closeup))
print()

# ---- 阴影/高光：色相向新底色方向按 0.72 插值，S/L 保持 ----
BLEND = 0.72


def shift(c):
    h, s, l = to_hsl(c)
    nh = ho + (hn - ho) * BLEND
    return to_hex(nh * 360, s, l), (h * 360, nh * 360)


ITEMS = [
    ('#f2f3ff', 'closeup 眼白中间色'),
    ('#dbe0f5', 'closeup 眼白边缘色'),
    ('#5a5a62', 'closeup 瞳孔外圈色'),
    ('#232329', 'closeup 瞳孔中段色'),
    ('#0c0c10', 'closeup 瞳孔内芯色'),
    ('#1a1a20', 'closeup 瞳孔外圈暗色'),
    ('#3a3a42', 'closeup 眉高光色'),
    ('#141418', 'closeup 眉中段色'),
    ('#050508', 'closeup 眉内芯色'),
]

print('=== 实体色（阴影/渐变停点）===')
for c, name in ITEMS:
    nh, (oh, th) = shift(c)
    print('  %-22s %-8s → %s   H %.0f→%.0f' % (name, c, nh, oh, th))

print()
RGBA = [
    ('061246', .40, 'closeup 身体右下内阴影'),
    ('0a1e5a', .28, 'closeup 纹理内阴影'),
    ('244696', .50, 'closeup 眼下内阴影'),
    ('244696', .18, 'closeup 眼左内阴影'),
    ('081658', .40, 'closeup 眼投影'),
    ('081450', .42, 'closeup 眉投影'),
    ('788cc8', .18, 'closeup 瞳孔内反光'),
]
print('=== rgba 阴影 ===')
for c, a, name in RGBA:
    nh, _ = shift('#' + c)
    print('  %-22s rgba(%s,%.2f) → rgba(%s,%.2f)' % (name, c, a, nh[1:], a))
