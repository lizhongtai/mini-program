#!/usr/bin/env python3
"""
Phase 2 · 需人工处置的偏差定位
═══════════════════════════════════════════════════════════════════
按「感知阈值 + 功能语义」筛出真正需要修的点，输出 文件:行号 + 原值 + 现值。

判定规则：
  F 类（功能）：动画端点透明度被改写（0 ↔ 非 0），会改变动效行为
  H 类（色相）：RGB 任一通道差 > 12
  L 类（强度）：Δα ≥ 0.10
其余 = 档位收敛（可接受）

用法：python tools/find-hotspots.py
"""
import io, re, glob, os, sys, importlib.util

_here = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    'verify_light', os.path.join(_here, 'verify-light.py'))
_vl = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_vl)

ROOT = _vl.ROOT
TokenScope = _vl.TokenScope
strip_comments = _vl.strip_comments
strip_custom_props = _vl.strip_custom_props
norm = _vl.norm
backup_of = _vl.backup_of
excluded = _vl.excluded

ALPHA_TOL = 0.10
RGB_TOL = 12


def parse_rgba(c):
    m = re.fullmatch(r'rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)', c)
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)), float(m.group(4)))


def parse_hex(c):
    m = re.fullmatch(r'#([0-9a-f]{3,8})', c)
    if not m:
        return None
    h = m.group(1)
    if len(h) == 3:
        h = ''.join(ch * 2 for ch in h)
    if len(h) == 6:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 1.0)
    if len(h) == 8:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16),
                int(h[6:8], 16) / 255.0)
    return None


def to_rgba(c):
    p = parse_rgba(c) or parse_hex(c)
    return p


def _multiset(decls):
    """声明序列 → 按属性聚合的颜色多重集（顺序无关）。见 verify-delta.py 同名函数。"""
    out = {}
    for item in decls:
        prop, cols = item[0], item[1]
        out.setdefault(prop, []).extend(cols)
    for k in out:
        out[k].sort()
    return out


def main():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    files = sorted(set(files))

    # 本就不该参与「与改造前比对」的文件（登录区 + 令牌源 + 字体）
    files = [f for f in files if not excluded(os.path.relpath(f, ROOT))]

    missing = set()
    hot = []
    missing_backup = []

    for cur in files:
        bak = backup_of(cur)
        if not os.path.exists(bak):
            # 基准缺失必须显式记录 —— 静默跳过会产出假阳性的「0 处不等价」
            missing_backup.append(os.path.relpath(cur, ROOT))
            continue
        rel = os.path.relpath(cur, ROOT)
        a = io.open(cur, encoding='utf-8', newline='\n').read()
        b = io.open(bak, encoding='utf-8', newline='\n').read()

        # 作用域：全局层(浅色档) + 基础层 + **该文件自身**的别名层
        sa = TokenScope.of(a)
        sb = TokenScope.of(b)

        ca = sa.resolve_decls(a, with_line=True)
        cb = sb.resolve_decls(b, with_line=True)
        missing |= sa.undefined_tokens() | sb.undefined_tokens()

        # 顺序无关的比对（2026-10-22）：按「属性」聚合颜色多重集。
        #   原实现是序列 zip + 声明数不等就整文件跳过 —— 需求性新增声明会让文件被漏检。
        ma = _multiset(ca)
        mb = _multiset(cb)
        for prop in sorted(set(ma) | set(mb)):
            now = ma.get(prop, [])
            was = mb.get(prop, [])
            if len(now) != len(was):
                continue
            # 行号取当前文件里该属性第一次出现的位置
            ln = 0
            for item in ca:
                if item[0] == prop:
                    ln = item[2] if len(item) > 2 else 0
                    break
            for o, n in zip(sorted(was), sorted(now)):
                if norm(o) == norm(n):
                    continue
                po, pn = to_rgba(o), to_rgba(n)
                if not po or not pn:
                    continue
                da = abs(po[3] - pn[3])
                dr = max(abs(po[i] - pn[i]) for i in range(3))
                kinds = []
                if (po[3] == 0) != (pn[3] == 0):
                    kinds.append('F')
                if dr > RGB_TOL:
                    kinds.append('H')
                if da >= ALPHA_TOL:
                    kinds.append('L')
                if kinds:
                    hot.append((rel, ln, prop, o, n, da, dr, ''.join(kinds)))

    print('=' * 78)
    print('需处置热点：%d 处' % len(hot))
    if missing_backup:
        print('❌ 缺少改造前基准，无法校验：%s' % ', '.join(missing_backup))
    print('=' * 78)
    for rel, ln, p, o, n, da, dr, k in sorted(hot, key=lambda x: (x[7], x[0])):
        print('[%s] %s:%s' % (k, rel, ln))
        print('      %-14s %-26s → %-26s Δα=%.2f ΔRGB=%d' % (p, o, n, da, dr))
    print('=' * 78)
    print('F 功能性 %d · H 色相 %d · L 强度 %d'
          % (sum(1 for h in hot if 'F' in h[7]),
             sum(1 for h in hot if 'H' in h[7]),
             sum(1 for h in hot if 'L' in h[7])))
    if missing:
        print('❌ 未定义令牌：%s' % ', '.join(sorted(missing)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
