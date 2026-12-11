#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
mood-buddy 蓝色 → 蓝紫色相搬移（保持 S/L，只动 H）。

背景：登录页角色「小人」原为纯蓝 #0066FF（hue 216°），
需求改为蓝紫色（hue 250°）。按项目铁律：
  · 保持 S/L 不变，只沿色相轴搬移，避免明暗关系漂移
  · 所有蓝色域色值（含 rgba 阴影、渐变停点）一并搬移，
    否则身体是紫的、阴影还是蓝的 → 脸上泛脏色边
  · 近黑（l<0.03）/ 近白（l>0.95）/ 低饱和（s<0.15）跳过

幂等：重跑不会二次搬移（已是目标色相的跳过）。
"""
import io
import re
import colorsys

TARGET_H = 250.0 / 360.0   # 蓝紫
HUE_LO, HUE_HI = 195.0, 245.0  # 只搬这个色相区间（蓝域）
MIN_SAT = 0.15
MIN_L, MAX_L = 0.03, 0.95

FILES = [
    'components/mood-buddy/mood-buddy.wxss',
]


def hls_of_rgb(r, g, b):
    return colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)


def hex_from_hls(h, l, s):
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return '#%02X%02X%02X' % (round(r * 255), round(g * 255), round(b * 255))


def remap_hex(m):
    v = m.group(0)
    h = v.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    hh, ll, ss = hls_of_rgb(r, g, b)
    if not (MIN_SAT <= ss and MIN_L <= ll <= MAX_L and HUE_LO / 360 <= hh <= HUE_HI / 360):
        return v
    # 已经很接近目标色相就跳过（幂等）
    if abs(hh - TARGET_H) < 0.01:
        return v
    return hex_from_hls(TARGET_H, ll, ss)


def remap_rgba(m):
    nums = re.findall(r'[\d.]+', m.group(1))
    if len(nums) < 3:
        return m.group(0)
    r, g, b = float(nums[0]), float(nums[1]), float(nums[2])
    alpha = nums[3] if len(nums) > 3 else '1'
    hh, ll, ss = hls_of_rgb(r, g, b)
    if not (MIN_SAT <= ss and MIN_L <= ll <= MAX_L and HUE_LO / 360 <= hh <= HUE_HI / 360):
        return m.group(0)
    if abs(hh - TARGET_H) < 0.01:
        return m.group(0)
    nr, ng, nb = colorsys.hls_to_rgb(TARGET_H, ll, ss)
    return '%s(%d,%d,%d,%s)' % (
        m.group(0)[:m.group(0).index('(')],
        round(nr * 255), round(ng * 255), round(nb * 255), alpha)


def main():
    total = 0
    for p in FILES:
        s = io.open(p, encoding='utf-8', newline='\n').read()
        orig = s
        # hex
        s = re.sub(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b', remap_hex, s)
        # rgba / rgb（跳过 base64 内部）
        def _rgba_sub(m):
            return remap_rgba(m)
        s = re.sub(r'(rgba?\([^)]*\))', _rgba_sub, s)
        if s != orig:
            # 配平自检
            t = re.sub(r'/\*[\s\S]*?\*/', '', s)
            if t.count('{') != t.count('}'):
                print('★ %s 花括号不配平，跳过写入' % p)
                continue
            io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
            n = sum(1 for a, b in zip(orig.split('\n'), s.split('\n')) if a != b)
            print('✓ %s  改了 %d 行' % (p, n))
            total += n
        else:
            print('  %s 无变化' % p)
    print('共 %d 行' % total)


if __name__ == '__main__':
    main()
