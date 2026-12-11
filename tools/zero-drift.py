#!/usr/bin/env python3
"""
Phase 2 · 浅色档归零器（自动）
═══════════════════════════════════════════════════════════════════
把剩余的「档位收敛漂移」彻底消除：
  对每个「原值 + 角色」组合，生成一个 --sk-x-{role}-{key} 精确令牌，
  令浅色值 = 改造前原值，深色值按角色语义推导，
  然后把现文件里对应的引用替换为该令牌。

角色语义（决定深色档走向）：
  line   描边 → 深色下翻亮为浅墨（黑底上轮廓才看得见）
  shadow 投影 → 深色下保持暗（翻亮会变成发光）
  fill   填充 → 深色下提亮（凹陷槽需要「比纸面更沉」的视觉反向）
  paper  纸面浮层 → 深色下改深色玻璃
  warm   米白浮层 → 深色下改深色玻璃
  text   文字墨 → 深色下翻亮

用法：python tools/zero-drift.py [--dry]
"""
import io, re, glob, os, sys, collections, importlib.util

_here = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    'verify_light', os.path.join(_here, 'verify-light.py'))
_vl = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_vl)

ROOT = _vl.ROOT
LIGHT = _vl.LIGHT
resolve = _vl.resolve
strip_comments = _vl.strip_comments
strip_custom_props = _vl.strip_custom_props
DECL = _vl.DECL
COLOR = _vl.COLOR
norm = _vl.norm
backup_of = _vl.backup_of

DRY = '--dry' in sys.argv

ROLE_BY_PROP = {
    'border': 'line', 'border-top': 'line', 'border-bottom': 'line',
    'border-left': 'line', 'border-right': 'line', 'border-color': 'line',
    'outline': 'line', 'text-decoration-color': 'line',
    'box-shadow': 'shadow', 'text-shadow': 'shadow',
    'background': 'fill', 'background-color': 'fill',
    'color': 'text', 'fill': 'text', 'stroke': 'text',
    'filter': 'glow',
}

# 色族识别：键 → (名称, 深色档 RGB)
FAMILY = {
    (58, 52, 44):   ('ink',     (232, 224, 210)),
    (60, 50, 30):   ('inkwarm', (232, 224, 210)),
    (251, 246, 234): ('warm',   (46, 42, 35)),
    (255, 253, 248): ('paper',  (40, 36, 30)),
    (43, 38, 32):   ('veil',    (0, 0, 0)),
    (217, 99, 74):  ('red',     (224, 122, 95)),
    (92, 140, 106): ('green',   (127, 176, 141)),
    (111, 139, 176): ('blue',   (138, 169, 209)),
    (246, 198, 90): ('yellow',  (232, 189, 98)),
    (226, 169, 46): ('amber',   (232, 189, 98)),
    (238, 245, 238): ('greenface', (127, 176, 141)),
}

# 角色 → 深色档 alpha 变换（乘数）
ROLE_ALPHA = {
    'line': 1.35, 'shadow': 2.5, 'fill': 1.5,
    'paper': 1.02, 'warm': 1.02, 'text': 1.25,
    'veil': 1.7, 'glow': 1.3,
}

# 深色档「纸面浮层」类必须比浅色档更实（否则浮层在黑底上消失）
OPAQUE_FAMILIES = ('paper', 'warm')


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
    return parse_rgba(c) or parse_hex(c)


def alpha_str(a):
    s = ('%.3f' % a).rstrip('0').rstrip('.')
    return s if s else '0'


def alpha_key(a):
    """把 α 归一到整数百分比，避免 '.1' 与 '.10' 撞名。"""
    return str(int(round(a * 100)))


def token_for(orig, role):
    """生成令牌名与浅/深两档取值"""
    p = to_rgba(orig)
    r, g, b, a = p
    fam = FAMILY.get((r, g, b))
    if fam is None:
        return None
    name, dark_rgb = fam
    tok = '--sk-x-%s-%s-%d' % (role, name, int(round(a * 100)))
    light = orig if orig.startswith('#') else \
        'rgba(%d, %d, %d, %s)' % (r, g, b, alpha_str(a))
    if role == 'shadow':
        # 投影深色下保持暗：用纯黑
        dark_rgb = (0, 0, 0)
    dark_a = min(0.95, a * ROLE_ALPHA.get(role, 1.0))
    if name == 'ink' and role == 'fill':
        # 墨色填充在深色下要「比纸面更沉」→ 改为纯黑方向的暗填充
        dark_rgb = (0, 0, 0)
        dark_a = min(0.9, a * 1.9)
    if name in OPAQUE_FAMILIES and role == 'fill':
        # 纸面浮层在深色下必须更实（否则深色玻璃会糊进背景）
        dark_a = min(0.96, max(dark_a, 0.8))
    if dark_a == 0:
        dark = 'rgba(%d, %d, %d, 0)' % dark_rgb
    else:
        dark = 'rgba(%d, %d, %d, %s)' % (dark_rgb[0], dark_rgb[1], dark_rgb[2],
                                         alpha_str(dark_a))
    return tok, light, dark


def main():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    files = sorted(set(files))

    missing = set()
    # key(role, orig) → 令牌定义
    plan = {}          # (role, orig) → (tok, light, dark)
    file_rows = {}     # 文件 → [(prop, [(now, tok)|None, ...]), ...]
    skipped = []

    for cur in files:
        bak = backup_of(cur)
        if not os.path.exists(bak):
            continue
        rel = os.path.relpath(cur, ROOT)
        if 'auth/login' in rel or 'mood-buddy' in rel:
            continue
        a = io.open(cur, encoding='utf-8', newline='\n').read()
        b = io.open(bak, encoding='utf-8', newline='\n').read()

        def collect(text):
            text = strip_comments(text)
            text = strip_custom_props(text)
            out = []
            for m in DECL.finditer(text):
                prop, val = m.group(1), m.group(2)
                if 'data:image' in val or 'base64' in val:
                    continue
                r = resolve(val, LIGHT, missing)
                cols = [c.lower() for c in COLOR.findall(r)]
                out.append((prop.lower(), val, cols))
            return out

        ca = collect(a)
        cb = collect(b)
        # 只比对含颜色的声明
        ca_c = [x for x in ca if x[2]]
        cb_c = [x for x in cb if x[2]]
        if len(ca_c) != len(cb_c):
            skipped.append((rel, len(cb_c), len(ca_c)))
            continue
        # 逐条含颜色声明，与 cb_c 顺序一致 —— 记录每条要不要替换
        row = []
        for (p1, v1, cs1), (p2, v2, cs2) in zip(ca_c, cb_c):
            if p1 != p2 or len(cs1) != len(cs2):
                row.append(None)
                continue
            pairs = []
            for o, n in zip(cs2, cs1):
                if norm(o) == norm(n):
                    pairs.append(None)
                    continue
                role = ROLE_BY_PROP.get(p1, 'fill')
                t = token_for(o, role)
                if not t:
                    pairs.append(None)
                    continue
                plan[(role, norm(o))] = t
                pairs.append((n, t[0]))
            row.append((p1, pairs))
        file_rows[cur] = row

    print('计划新增/复用精确令牌：%d 个' % len(plan))
    n_edit = sum(1 for row in file_rows.values()
                 for p in row if p for pr in p[1] if pr)
    print('计划替换点：%d 处' % n_edit)
    if skipped:
        print('跳过（声明数变化）：%s' % skipped)
    print()
    for (role, o), (tok, light, dark) in sorted(plan.items()):
        print('  %-28s %-26s light=%-26s dark=%s'
              % (tok, '%s/%s' % (role, o), light, dark))

    if DRY:
        return 0

    # ── 执行替换：逐文件、逐声明（按序号严格对齐）精准替换 ──
    changed = 0
    for cur, row in file_rows.items():
        src = io.open(cur, encoding='utf-8', newline='\n').read()
        out = replace_by_decl(src, row)
        io.open(cur, 'w', encoding='utf-8', newline='\n').write(out)
        changed += 1

    # ── 写入令牌定义 ──
    theme_path = os.path.join(ROOT, 'styles', 'sk-theme.wxss')
    th = io.open(theme_path, encoding='utf-8', newline='\n').read()
    anchor = '  /* ═══ 20. 角色令牌 · 台灯金属族'
    block = ['  /* ═══ 19b. 自动归零精确档（浅色档 = 改造前原值）═══',
             '     由 tools/zero-drift.py 生成：每个「角色 + 色族 + α」独立成档，',
             '     令浅色模式与改造前逐像素一致；深色档按角色语义推导。 */']
    for (role, o), (tok, light, dark) in sorted(plan.items()):
        block.append('  %s: %s;' % (tok, light))
    block.append('')
    block.append(anchor)
    th = th.replace(anchor, '\n'.join(block), 1)

    # 深色档
    dblock = []
    for (role, o), (tok, light, dark) in sorted(plan.items()):
        dblock.append('    %s: %s;' % (tok, dark))
    dblock_txt = '\n'.join(dblock)
    # 插到深色档精确档块末尾（--sk-x-text-amber 之后）
    danchor = '    --sk-x-text-amber: #d7ab55;'
    th = th.replace(danchor, danchor + '\n\n' + dblock_txt, 1)

    io.open(theme_path, 'w', encoding='utf-8', newline='\n').write(th)
    print('\n已改文件：%d 个；令牌：%d 个' % (changed, len(plan)))
    return 0


def replace_by_decl(text, row):
    """逐声明精准替换（按声明序号严格配对，避免同值多处误伤）。

    row 是有序列表，每项 = (prop, [(now, tok)|None, ...]) 或 None，
    顺序与 collect() 扫出的「含颜色声明」顺序一致。
    """
    masked = re.sub(r'/\*[\s\S]*?\*/',
                    lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    masked = re.sub(r'//[^\n]*', lambda m: ' ' * len(m.group(0)), masked)

    decls = []
    for m in DECL.finditer(masked):
        prop, val = m.group(1), m.group(2)
        if 'data:image' in val or 'base64' in val:
            continue
        r = resolve(val, LIGHT, set())
        cols = [c.lower() for c in COLOR.findall(r)]
        if cols:
            decls.append((prop.lower(), val, m.start(2), cols))

    edits = []
    for (prop, val, off, cols), spec in zip(decls, row):
        if not spec:
            continue
        ip, pairs = spec
        if prop != ip:
            continue
        # 该声明内，把「解析值 == 现值」的 var() 换成精确令牌
        vms = list(re.finditer(r'var\(\s*(--[a-z0-9-]+)\s*\)', val))
        used = set()
        for idx, pr in enumerate(pairs):
            if not pr:
                continue
            now, tok = pr
            for vi, vm in enumerate(vms):
                if vi in used:
                    continue
                name = vm.group(1)
                resolved = LIGHT.get(name)
                if resolved is None:
                    continue
                if norm(resolved) == norm(now):
                    used.add(vi)
                    edits.append((off + vm.start(), off + vm.end(),
                                  'var(%s)' % tok))
                    break

    if not edits:
        return text
    edits.sort(key=lambda x: x[0])
    out = []
    last = 0
    for s, e, rep in edits:
        out.append(text[last:s])
        out.append(rep)
        last = e
    out.append(text[last:])
    return ''.join(out)


if __name__ == '__main__':
    sys.exit(main())
