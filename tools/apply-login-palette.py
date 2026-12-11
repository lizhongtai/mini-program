"""执行登录页配色调整（2026-10-22）。

任务：把登录页的「蓝色区域」换成 #6A0DAD。
蓝色区域 = mood-buddy 组件的身体底色（原 #6c5ce7 蓝紫）+ 其 closeup 变体（#5a48d6）。

配套色同步换算（保持明暗层次不变，只换色相归属）：
  · closeup 底色：同族更深的紫 #5C168F（按旧设计 S/L 比例推算）
  · 身体/纹理/眼/眉上的蓝调阴影与高光：色相向新底色方向插值 0.72
    —— 阴影的作用是「制造暗部」，明暗关系不能被破坏，所以 S/L 保持不变

用法：python tools/apply-login-palette.py
"""
import io
import re

MOOD = 'components/mood-buddy/mood-buddy.wxss'

# 实体色替换：原色 → 新色
SOLID = {
    '#6c5ce7': '#6A0DAD',   # 身体底色（.mood / .mood::before）
    '#5a48d6': '#5C168F',   # closeup 底色
    # closeup 眼睛/眉毛渐变停点
    '#f2f3ff': '#F8F2FF',
    '#dbe0f5': '#E7DBF5',
    '#5a5a62': '#5E5A62',
    '#232329': '#262329',
    '#0c0c10': '#0E0C10',
    '#1a1a20': '#1D1A20',
    '#3a3a42': '#3E3A42',
    '#141418': '#161418',
    '#050508': '#060508',
}

# rgba 阴影替换（色相插值后）
RGBA = {
    'rgba(6,18,70,':    'rgba(23,06,46,',      # closeup 身体右下内阴影 .40
    'rgba(10,30,90,':   'rgba(46,10,90,',      # closeup 纹理内阴影 .28
    'rgba(36,70,150,':  'rgba(87,36,150,',     # 眼下内阴影 .50 / 眼左内阴影 .18
    'rgba(8,22,88,':    'rgba(44,08,88,',      # closeup 眼投影 .40
    'rgba(8,20,80,':    'rgba(40,08,80,',      # closeup 眉投影 .42
    'rgba(120,140,200,': 'rgba(156,120,200,',  # closeup 瞳孔内反光 .18
}


def main():
    s = io.open(MOOD, encoding='utf-8', newline='\n').read()
    origin = s
    changed = []

    # 实体色：只替换独立的十六进制色（避免误伤 3 位简写或 URL 片段）
    for old, new in SOLID.items():
        n = len(re.findall(re.escape(old) + r'(?![0-9a-fA-F])', s))
        if n:
            s = re.sub(re.escape(old) + r'(?![0-9a-fA-F])', new, s)
            changed.append('%-9s → %-9s  x%d' % (old, new, n))

    # rgba 阴影
    for old, new in RGBA.items():
        n = s.count(old)
        if n:
            s = s.replace(old, new)
            changed.append('%-20s → %-20s x%d' % (old.strip('rga(,'), new.strip('rga(,'), n))

    if s == origin:
        print('!! 无改动 —— 请检查颜色是否已被替换过')
        return 1

    io.open(MOOD, 'w', encoding='utf-8', newline='\n').write(s)
    print('✓ %s 已更新' % MOOD)
    for c in changed:
        print('    %s' % c)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
