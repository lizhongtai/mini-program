#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""重建 custom-tab-bar/index.wxss：恢复真彩色 PNG 图标（mask 方案在 WXSS 下失效）。

背景
----
Phase 2 把 10 张真彩色 PNG 从 `background-image` 改成了
「PNG 只当 alpha 遮罩 + background-color 走令牌」的 mask 方案，
意图是让图标色随深色模式翻转。但 WXSS 对 `mask-image` 的支持不可靠，
真机上表现为 **5 个图标全部消失**（遮罩未生效 → PNG 不渲染）。

实测数据（tools/probe-tabbar-pixels.py）：
  · 10 张 PNG 与改造前 **逐字节相同**（MD5 一致），资产本身无损
  · off/on 两态 **形状完全相同**（5/5），差异仅在 RGB
  · 抗锯齿由 **alpha 承载**，RGB 档数 12~18（边缘混色）

修复方案
--------
1. 浅色档：恢复 `background-image` + 原始真彩色 PNG
   → 与 Phase 2 之前 **像素级一致**（用户要求「样式和以前保持一致」）
2. 深色档：PNG 颜色写死在位图里，改不了 —— 用 CSS `filter` 整体换色
   → `invert(1) hue-rotate(180deg)` 把暖墨/暖灰反成暖白/暖褐，
     再用 brightness/saturate 校到 `--sk-tab-ic-off` / `--sk-tab-ic-on` 附近
   → 底栏的半透明毛玻璃背景（backdrop-filter + .97 alpha）原样保留
"""
import colorsys
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUR = os.path.join(ROOT, 'custom-tab-bar', 'index.wxss')
BAK = os.path.join(ROOT, '..', '.workbuddy', 'artifacts', 'phase2-backup',
                   'custom-tab-bar', 'index.wxss.bak.orig')

# 改造前的真彩色（浅色档）图标主色
OFF_RGB = (0xbc, 0xb2, 0xa2)   # 灰
ON_RGB = (0x3a, 0x34, 0x2c)    # 墨
# 深色档目标色（对应 sk-theme.wxss 里的 --sk-tab-ic-off / --sk-tab-ic-on）
OFF_TARGET = (0x6b, 0x63, 0x57)
ON_TARGET = (0xe8, 0xe0, 0xd2)


def css_filter(rgb):
    """求一条 CSS filter 链，使 rgb 经滤镜后尽量贴近 target。

    链型固定为 invert(1) hue-rotate(180deg) [brightness(b)] [saturate(s)]。
    invert 把暖墨翻成冷亮、hue-rotate(180deg) 把色相转回暖调，
    再用 brightness/saturate 补齐明度与彩度。
    """
    inv = tuple(255 - v for v in rgb)
    h, l, s = colorsys.rgb_to_hls(*[v / 255 for v in inv])
    h = (h + 0.5) % 1.0
    base = colorsys.hls_to_rgb(h, l, s)
    base = tuple(round(v * 255) for v in base)

    # brightness 是乘法，直接在 0~255 上求解 b
    br = 1.0
    if base[0]:
        br = target_ratio(base, OFF_TARGET if rgb == OFF_RGB else ON_TARGET)[0]
    br = max(0.6, min(1.8, br))

    # saturate 是彩度缩放，线性
    sat = 1.0
    ratio = target_ratio(base, OFF_TARGET if rgb == OFF_RGB else ON_TARGET)
    if ratio[1]:
        sat = max(0.5, min(1.6, ratio[1]))

    chain = 'invert(1) hue-rotate(180deg)'
    if abs(br - 1.0) > 0.01:
        chain += ' brightness(%.3f)' % br
    if abs(sat - 1.0) > 0.01:
        chain += ' saturate(%.3f)' % sat
    return chain, br, sat


def target_ratio(base, target):
    """返回 (明度倍率, 彩度倍率)，使 base 尽量贴近 target。"""
    bh, bl, bs = colorsys.rgb_to_hls(*[v / 255 for v in base])
    th, tl, ts = colorsys.rgb_to_hls(*[v / 255 for v in target])
    br = (tl / bl) if bl else 1.0
    sat = (ts / bs) if bs else 1.0
    return br, sat


def apply_filter(rgb, br, sat):
    inv = tuple(255 - v for v in rgb)
    h, l, s = colorsys.rgb_to_hls(*[v / 255 for v in inv])
    h = (h + 0.5) % 1.0
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    # brightness: 乘法（sRGB 近似）
    r, g, b = r * br, g * br, b * br
    # saturate: 按彩度线性缩放
    h2, l2, s2 = colorsys.rgb_to_hls(r, g, b)
    s2 = min(1.0, s2 * sat)
    r, g, b = colorsys.hls_to_rgb(h2, l2, s2)
    return tuple(round(max(0, min(255, v * 255))) for v in (r, g, b))


def main():
    src = io.open(CUR, encoding='utf-8', newline='\n').read()
    bak = io.open(BAK, encoding='utf-8', newline='\n').read()

    # ── 1. 从备份取出 10 条真彩色 background-image（与当前 mask 的资产逐字节一致）──
    pat = re.compile(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{\s*"
        r"background-image:\s*url\('data:image/png;base64,([^']+)'\);\s*\}")
    imgs = {}
    for m in pat.finditer(bak):
        imgs[(m.group(1), m.group(2))] = m.group(3)
    if len(imgs) != 10:
        raise SystemExit('备份里的图标资产数不对：%d（期望 10）' % len(imgs))

    # ── 2. 去掉 mask 方案引入的声明 ──
    out = src

    # 2a. 图标基座：移除 background-color（透明 PNG 区域会漏出色块）与全部 mask 属性
    out = out.replace(
        """.tab .ic-off,
.tab .ic-on {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  transition: opacity .22s ease;
}

.tab .ic-off {
  background-color: var(--sk-tab-ic-off);
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
}

.tab .ic-on {
  opacity: 0;
  background-color: var(--sk-tab-ic-on);
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
}""",
        """.tab .ic-off,
.tab .ic-on {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  transition: opacity .22s ease;
}

.tab .ic-on {
  opacity: 0;
}""")

    # 2b. 把 10 条 mask 规则换成 background-image（资产与备份一致）
    def swap(m):
        key = (m.group(1), m.group(2))
        b64 = imgs[key]
        return (".tab .ti-%s .%s { background-image: url('data:image/png;base64,%s'); }"
                % (key[0], key[1], b64))

    out = re.sub(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{[^}]*?mask-image:\s*url\('data:image/png;base64,[^']+'\);\s*\}",
        swap, out)

    if 'mask-image' in out:
        raise SystemExit('仍有 mask-image 残留')

    # ── 3. 更新文件头注释 ──
    old_head = """/* 图标着色方式（Phase 2 令牌化）：
   原本是两张真彩色 PNG（灰 #bcb2a2 / 墨 #3a342c）直接铺 background-image，
   深色模式下墨色图标会糊在暗底里、灰色图标又会过亮 —— 位图没法跟随主题。
   现改为：PNG 只当 **alpha 遮罩**（mask），实际颜色由 background-color
   走令牌决定。这样图标色随 --sk-tab-ic-* 自动翻转，且保留了 PNG 的
   抗锯齿边缘（1.7 描边的柔边是手绘线稿的关键质感，重绘会丢）。
   注：mask 用的是 alpha 通道，PNG 里的 RGB 值被忽略，故 off/on 各一份 PNG。 */"""
    new_head = """/* 图标着色方式（Phase 2 修正 · 2026-10-22）：
   两张真彩色 PNG（灰 #bcb2a2 / 墨 #3a342c）直接铺 background-image。
   曾在令牌化时改成「PNG 只当 alpha 遮罩 + background-color 走令牌」，
   但 WXSS 对 mask-image 的支持不可靠 → 真机上 5 个图标全部消失，
   已回退到本方案（浅色档与 Phase 2 之前像素级一致）。
   深色档的翻转改由 filter 整体换色完成（见文件末尾 @media 块）——
   PNG 的 RGB 写死在位图里，filter 可无损保留 alpha 抗锯齿柔边。 */"""
    if old_head not in out:
        raise SystemExit('文件头注释未匹配')
    out = out.replace(old_head, new_head)

    # ── 4. 追加深色档 filter 换色 ──
    off_chain, off_br, off_sat = css_filter(OFF_RGB)
    on_chain, on_br, on_sat = css_filter(ON_RGB)
    off_res = apply_filter(OFF_RGB, off_br, off_sat)
    on_res = apply_filter(ON_RGB, on_br, on_sat)

    dark_block = """
/* ═══ 深色档：图标整体换色 ═══
   PNG 的 RGB 写死在位图里，无法用令牌直接改；用 CSS filter 整体换色，
   抗锯齿柔边（alpha 承载）完全保留。
     灰 #bcb2a2 → invert+hue180 → %s
     墨 #3a342c → invert+hue180 → %s
   两档色相仍为暖调（hue-rotate(180deg) 把 invert 带来的冷偏转回）。 */
@media (prefers-color-scheme: dark) {
  .tab .ic-off {
    filter: %s;
  }

  .tab .ic-on {
    filter: %s;
  }
}
""" % ('#%02x%02x%02x' % off_res, '#%02x%02x%02x' % on_res, off_chain, on_chain)

    out = out.rstrip('\n') + '\n' + dark_block

    io.open(CUR, 'w', encoding='utf-8', newline='\n').write(out)

    print('已重建 custom-tab-bar/index.wxss')
    print('  图标：10 条 background-image（资产与 Phase 2 之前逐字节一致）')
    print('  浅色档：像素级与改造前一致')
    print('  深色档 off：%s  → #%02x%02x%02x（目标 #%02x%02x%02x）'
          % (off_chain, off_res[0], off_res[1], off_res[2], *OFF_TARGET))
    print('  深色档 on ：%s  → #%02x%02x%02x（目标 #%02x%02x%02x）'
          % (on_chain, on_res[0], on_res[1], on_res[2], *ON_TARGET))
    print('  底栏半透明毛玻璃背景：原样保留（--sk-x-veil-97 + backdrop-filter blur）')


if __name__ == '__main__':
    main()
