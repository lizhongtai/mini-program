#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""登录页配色调整（第二轮）。

需求：黄色区域 → #FFD300，蓝色区域 → #0066FF。

  · 黄色区域 = `pages/auth/login/login.wxss` 里 page / .page / .topbar 的底色
    （原 #fff300，上一轮由 #fdf6e8 改来）
  · 蓝色区域 = `components/mood-buddy/mood-buddy.wxss` 里角色身体的实底色
    （原 #6A0DAD，上一轮由蓝紫 #6c5ce7 改来 —— 这次改回**纯正的蓝**）

为什么要连带改「派生色」而不只是那两个实底：
  mood-buddy 是一张扁平矢量脸，除身体底色外还有
    · closeup 变体底（身体被「放大」时的更深一层）
    · 6 处带紫调的 rgba 内阴影 / 瞳孔反光
    · 2 个眼部渐变的浅色停点
  这些颜色都是「同族不同明度」。若只换身体底色，阴影仍是紫的 →
  整张脸会泛出脏紫边。所以按「保持 S/L、只把色相搬到新蓝」统一换算。

换算方式：对色相落在紫区 [240°, 310°] 且饱和度 ≥ 0.20 的颜色，
保持 HSL 的 S 与 L 不变、把 H 映射到 220°（= #0066FF 的色相）。
近中性色（眼睛/眉毛的炭黑灰）饱和度低，自动跳过，不受影响。

用法：python tools/apply-login-palette-2.py
"""
import colorsys
import io
import re

LOGIN = 'pages/auth/login/login.wxss'
MOOD = 'components/mood-buddy/mood-buddy.wxss'

# 实底：直接指定（这两个是需求的字面值，不能用色相换算得出）
BODY_OLD, BODY_NEW = '#6A0DAD', '#0066FF'
CLOSEUP_OLD, CLOSEUP_NEW = '#5C168F', '#0052CC'

TARGET_H = 220.0 / 360.0   # #0066FF 的色相
PURPLE_LO, PURPLE_HI = 240.0, 310.0
MIN_SAT = 0.20


def hx(r, g, b):
    return '#%02X%02X%02X' % (
        max(0, min(255, round(r))), max(0, min(255, round(g))),
        max(0, min(255, round(b))))


def remap_hex(tok):
    r, g, b = (int(tok[i:i + 2], 16) for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    if not (PURPLE_LO <= h * 360 <= PURPLE_HI) or s < MIN_SAT:
        return None
    nr, ng, nb = colorsys.hls_to_rgb(TARGET_H, l, s)
    return hx(nr * 255, ng * 255, nb * 255)


def remap_rgba(m):
    r, g, b = (int(m.group(i)) for i in (1, 2, 3))
    alpha = m.group(4)
    h, l, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    if not (PURPLE_LO <= h * 360 <= PURPLE_HI) or s < MIN_SAT:
        return m.group(0)
    nr, ng, nb = colorsys.hls_to_rgb(TARGET_H, l, s)
    return 'rgba(%d,%d,%d,%s)' % (
        round(nr * 255), round(ng * 255), round(nb * 255), alpha)


def main():
    # ── 1. 登录页：黄色区域 ──────────────────────────────
    s = io.open(LOGIN, encoding='utf-8', newline='\n').read()
    n = len(re.findall(r'#fff300', s, re.I))
    if n:
        s = re.sub(r'#fff300', '#FFD300', s, flags=re.I)
    io.open(LOGIN, 'w', encoding='utf-8', newline='\n').write(s)
    print('✓ %s：黄色 #fff300 → #FFD300（%d 处）' % (LOGIN, n))

    # ── 2. 角色脸：蓝色区域 + 派生色 ──────────────────────
    s = io.open(MOOD, encoding='utf-8', newline='\n').read()

    n_body = len(re.findall(re.escape(BODY_OLD), s, re.I))
    s = re.sub(re.escape(BODY_OLD), BODY_NEW, s, flags=re.I)
    n_close = len(re.findall(re.escape(CLOSEUP_OLD), s, re.I))
    s = re.sub(re.escape(CLOSEUP_OLD), CLOSEUP_NEW, s, flags=re.I)

    # 派生色：hex（排除刚落地的两个实底）
    changed = []

    def hex_sub(m):
        tok = m.group(0)
        if tok.upper() in (BODY_NEW.upper(), CLOSEUP_NEW.upper()):
            return tok
        new = remap_hex(tok.upper())
        if new and new.upper() != tok.upper():
            changed.append('%-9s → %-9s' % (tok, new))
            return new
        return tok

    s = re.sub(r'#[0-9a-fA-F]{6}\b', hex_sub, s)

    def rgba_sub(m):
        old = m.group(0)
        new = remap_rgba(m)
        if new != old:
            changed.append('%-26s → %s' % (old, new))
        return new

    s = re.sub(r'rgba\((\d+),(\d+),(\d+),([^)]+)\)', rgba_sub, s)

    io.open(MOOD, 'w', encoding='utf-8', newline='\n').write(s)
    print('✓ %s：身体 %s → %s（%d 处）' % (MOOD, BODY_OLD, BODY_NEW, n_body))
    print('          closeup %s → %s（%d 处）' % (CLOSEUP_OLD, CLOSEUP_NEW, n_close))
    for c in changed:
        print('          派生色 %s' % c)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
