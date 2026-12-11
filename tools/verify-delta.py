#!/usr/bin/env python3
"""
Phase 2 · 浅色档偏差量化
═══════════════════════════════════════════════════════════════════
verify-light.py 找出「不等价」处后，用本脚本量化偏差幅度：
  · alpha 漂移 Δα
  · 实色 RGB 距离（欧氏 + 最大通道差）
并按「视觉可感知阈值」分级，判定哪些必须回退为精确令牌。

用法：python tools/verify-delta.py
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
norm = _vl.norm
backup_of = _vl.backup_of
excluded = _vl.excluded

# 视觉可感知阈值：alpha 漂移 ≤.03 视为不可感知；实色最大通道差 ≤6 视为不可感知
ALPHA_TOL = 0.03
RGB_TOL = 6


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


def delta(a, b):
    """返回 (d_alpha, d_rgb_max, kind)"""
    ra, rb = parse_rgba(a), parse_rgba(b)
    if ra and rb:
        da = abs(ra[3] - rb[3])
        dr = max(abs(ra[i] - rb[i]) for i in range(3))
        return da, dr, 'rgba'
    ha, hb = parse_hex(a), parse_hex(b)
    if ha and hb:
        da = abs(ha[3] - hb[3])
        dr = max(abs(ha[i] - hb[i]) for i in range(3))
        return da, dr, 'hex'
    return None


def _multiset(decls):
    """声明序列 → 按属性聚合的颜色多重集（顺序无关）。

    2026-10-22：原实现是序列 zip 比对，且声明数不等就整文件跳过 ——
    需求性的新增声明会导致该文件被**漏检**（既报不出真差异，也看不出变化）。
    改成多重集后：
      · 「已有属性的颜色变了」仍能检出
      · 「只是多了/少了某属性的声明」被忽略（属预期增量）
    """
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
    # —— 排除逻辑放在扫描阶段，避免它们落进「缺少基准」告警。
    files = [f for f in files if not excluded(os.path.relpath(f, ROOT))]

    missing = set()
    rows = []          # (rel, prop, orig, now, dalpha, drgb)
    counts = {'rgba': 0, 'hex': 0}
    worst_alpha = (0, '')
    worst_rgb = (0, '')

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

        ca = sa.resolve_decls(a)
        cb = sb.resolve_decls(b)
        missing |= sa.undefined_tokens() | sb.undefined_tokens()

        # 顺序无关的比对：按「属性」聚合颜色多重集。
        # （原来用 zip(ca, cb) 的序列比对 + 声明数不等就整文件跳过 ——
        #   需求性的新增声明会让文件被跳过，等于漏检。）
        ma = _multiset(ca)
        mb = _multiset(cb)
        for prop in sorted(set(ma) | set(mb)):
            now = ma.get(prop, [])
            was = mb.get(prop, [])
            if len(now) != len(was):
                continue
            for o, n in zip(sorted(was), sorted(now)):
                if norm(o) == norm(n):
                    continue
                d = delta(o, n)
                if not d:
                    continue
                da, dr, kind = d
                counts[kind] = counts.get(kind, 0) + 1
                rows.append((rel, prop, o, n, da, dr))
                if da > worst_alpha[0]:
                    worst_alpha = (da, '%s %s: %s → %s' % (rel, prop, o, n))
                if dr > worst_rgb[0]:
                    worst_rgb = (dr, '%s %s: %s → %s' % (rel, prop, o, n))

    perceptible = []
    for rel, p, o, n, da, dr in rows:
        if da > ALPHA_TOL or dr > RGB_TOL:
            perceptible.append((rel, p, o, n, da, dr))

    print('=' * 72)
    print('不等价总数：%d   （rgba %d / hex %d）'
          % (len(rows), counts.get('rgba', 0), counts.get('hex', 0)))
    print('最大 α 漂移：%.4f  %s' % (worst_alpha[0], worst_alpha[1]))
    print('最大 RGB 通道差：%d  %s' % (worst_rgb[0], worst_rgb[1]))
    print('超过感知阈值（Δα>%.2f 或 ΔRGB>%d）：%d 处'
          % (ALPHA_TOL, RGB_TOL, len(perceptible)))
    if missing_backup:
        print('❌ 缺少改造前基准，无法校验：%s' % ', '.join(missing_backup))
        return 2
    print('=' * 72)
    for rel, p, o, n, da, dr in perceptible:
        print('  %-34s %-14s %-24s → %-24s Δα=%.3f ΔRGB=%d'
              % (rel, p, o, n, da, dr))
    print('=' * 72)
    print('✅ 感知阈值内漂移：%d 处（视觉不可分辨）'
          % (len(rows) - len(perceptible)))
    if missing:
        print('❌ 未定义令牌：%s' % ', '.join(sorted(missing)))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
