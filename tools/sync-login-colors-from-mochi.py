#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从 mochi-native 提取精确色值，同步到 sketchbook-native 的登录页。

覆盖两组元素：
  A. 小人（components/mood-buddy/mood-buddy.wxss）
  B. 黄色背景（pages/auth/login/login.wxss）

前提：两份 mood-buddy.wxss 已核实为 **255 token 同构**，
      差异仅在 20 处色值（见 diff 输出），故用精确字符串替换即可，
      替换后应与参考文件**逐字节一致**（作为自校验）。
"""
import io
import re
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(os.path.dirname(ROOT), 'mochi-native')

# ── A. 小人：当前值 → 参考值 ──────────────────────────────
BUDDY_MAP = [
    ('#2A00FF', '#6c5ce7'),                    # .mood / .mood::before 主体
    ('#2200CC', '#5a48d6'),                    # .mood--closeup
    ('rgba(13,6,46,0)', 'rgba(6,18,70,0)'),    # .mood 初始内阴影
    ('rgba(13,6,46,.40)', 'rgba(6,18,70,.40)'),# closeup 右下暗角
    ('rgba(23,10,90,.28)', 'rgba(10,30,90,.28)'),  # texture 内阴影
    ('#F4F2FF', '#f2f3ff'),                    # 眼白高光
    ('#DFDBF5', '#dbe0f5'),                    # 眼白暗部
    ('rgba(55,36,150,.5)', 'rgba(36,70,150,.5)'),   # 眼窝内阴影 1
    ('rgba(55,36,150,.18)', 'rgba(36,70,150,.18)'), # 眼窝内阴影 2
    ('rgba(21,8,88,.4)', 'rgba(8,22,88,.4)'),       # 眼球外投影
    ('#5E5A62', '#5a5a62'),                    # 瞳孔渐变 1
    ('#262329', '#232329'),                    # 瞳孔渐变 2
    ('#0E0C10', '#0c0c10'),                    # 瞳孔渐变 3
    ('#1D1A20', '#1a1a20'),                    # 瞳孔渐变 4
    ('rgba(133,120,200,.18)', 'rgba(120,140,200,.18)'),  # 瞳孔内反光
    ('#3E3A42', '#3a3a42'),                    # 眉毛渐变 1
    ('#161418', '#141418'),                    # 眉毛渐变 2
    ('#060508', '#050508'),                    # 眉毛渐变 3
    ('rgba(3,0,20,.65)', 'rgba(0,0,20,.65)'),  # 眉毛内阴影
    ('rgba(20,8,80,.42)', 'rgba(8,20,80,.42)'),# 眉毛外投影
]

# ── B. 黄色背景：当前值 → 参考值 ──────────────────────────
LOGIN_MAP = [
    ('#FFD300', '#f7c74a'),   # page{} / .page / .topbar 三处
]


def apply(path, pairs):
    s = io.open(path, encoding='utf-8', newline='\n').read()
    total = 0
    for old, new in pairs:
        n = s.count(old)
        if n:
            s = s.replace(old, new)
            total += n
    # 配平自检
    t = re.sub(r'/\*[\s\S]*?\*/', '', s)
    if t.count('{') != t.count('}'):
        raise SystemExit('★ %s 花括号不配平，已中止' % path)
    io.open(path, 'w', encoding='utf-8', newline='\n').write(s)
    print('✓ %-52s 替换 %d 处' % (os.path.relpath(path, ROOT), total))
    return total


def main():
    a = apply(os.path.join(ROOT, 'components/mood-buddy/mood-buddy.wxss'), BUDDY_MAP)
    b = apply(os.path.join(ROOT, 'pages/auth/login/login.wxss'), LOGIN_MAP)
    print('\n共 %d 处' % (a + b))

    # ── 自校验：参考工程里出现的每个色值，当前文件都必须有 ──
    # 口径从「逐字节一致」改成「色值集合 ⊆ 参考」：mood-buddy 现在有一处
    # **有意的结构修正**（小揪揪从 ::before 改为 .mood__tuft + 独立的
    # .mood__light 光照层，消除特写态接缝），结构必然与参考不同；
    # 但本脚本的职责只是「色值同步」，所以只校验色值，不校验结构。
    # ⚠️ 不要再用「按 token 顺序 zip 比对」——一条插入的规则会让后面所有
    # token 整体错位，把 1 处真实差异放大成几十处假阳性。
    COLOR_RE = re.compile(r'#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)')

    def colors(x):
        x = re.sub(r'/\*[\s\S]*?\*/', '', x)
        x = re.sub(r'url\(data:[^)]*\)', 'URL', x)
        return set(m.group(0).replace(' ', '').lower() for m in COLOR_RE.finditer(x))

    print('\n=== 与参考文件比对（口径：色值集合）===')
    ok = True
    for rel in ['components/mood-buddy/mood-buddy.wxss', 'pages/auth/login/login.wxss']:
        pa = os.path.join(REF, rel)
        pb = os.path.join(ROOT, rel)
        if not os.path.exists(pa):
            print('  ★ %-50s 参考文件不存在，跳过' % rel)
            ok = False
            continue
        sa = io.open(pa, encoding='utf-8', newline='\n').read()
        sb = io.open(pb, encoding='utf-8', newline='\n').read()
        ca, cb = colors(sa), colors(sb)
        missing = ca - cb
        extra = cb - ca
        if not missing:
            print('  ✓ %-50s 参考色值 %d 个全部命中（当前多出 %d 个：%s）'
                  % (rel, len(ca), len(extra), ', '.join(sorted(extra)) or '无'))
        else:
            ok = False
            print('  ★ %-50s 缺少 %d 个参考色值：' % (rel, len(missing)))
            for v in sorted(missing):
                print('      %s' % v)

    if not ok:
        raise SystemExit('\n★ 色值未同步干净，请检查上面的缺失项')


if __name__ == '__main__':
    main()
