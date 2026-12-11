#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""落点级 WCAG 2.1 对比度门禁（工程级）。

【为什么需要它】
  「所有页面与弹层在两种主题下对比度符合无障碍要求」要能被证明，
  就不能只看「令牌配对表」—— 必须落到**具体 CSS 声明**上：
    · color: var(--ink3) 用在 11px 小字上 → 需要 4.5:1（正文）
    · color: var(--ink3) 用在 26px 粗体上 → 只需 3:1（大字）
  WCAG 2.1 §1.4.3 正文 4.5:1 / 大字 3:1；§1.4.11 图形对象 3:1。

【底色推断 —— 这是最容易出错的一环】
  只看「同一规则块里的 background」会漏掉状态变体：
      .tb-badge        { color: var(--card) }      ← 文字
      .tb-badge--on    { background: var(--red) }   ← 底色在另一条规则
  只按「同规则」评估 → 会算成 card on card = 1.00:1（荒谬）。

【层叠模型】
  对每条声明了 color 的规则 R，枚举它**所有可达状态**：
    · R 自带实底           → (R.color, R.bg)
    · 更具体的变体 V：
        - V 也声明了 color → V 与 V.bg 配对，R 的 color 在 V 态不生效 → 跳过
        - V 只声明了 bg    → R 的 color 落到 V 的底上 → 纳入
    · 更宽泛的基态规则 S（只声明 bg）→ R 的 color 落到 S 的底上 → 纳入
    · 祖先容器的实底（DOM 优先，CSS 兜底）→ 纳入
  半透明底必须**合成到最近祖先的实底**上，而不是合成到 card/paper
  （否则会把「淡墨底上的墨字」算成「墨底上的墨字」= 1.00:1 荒谬值）。

【令牌解析】
  前景/背景令牌都走 tools/token-resolve.py 的 TokenScope，
  它能递归展开页面级别名（--ld-red: var(--red)）。
  不走它就会把「页面级别名」当成未定义 → 底色错算成 card（假阳性）。

【退出码】
  有 ❌ 不达标落点 → 1；全绿 → 0。

用法：
  python tools/check-wcag.py              # 全量审计
  python tools/check-wcag.py --quiet      # 只出汇总
  python tools/check-wcag.py --only ink3  # 只看某令牌
"""
import glob
import importlib.util
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
sys.path.insert(0, os.path.join(ROOT, 'tools'))

# token-resolve.py 的文件名含连字符，不能直接 import —— 用 importlib 按路径加载。
_spec = importlib.util.spec_from_file_location(
    'token_resolve', os.path.join(ROOT, 'tools', 'token-resolve.py'))
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
TokenScope = _mod.TokenScope  # noqa: E402

THEME = 'styles/sk-theme.wxss'
AA_TEXT = 4.5
AA_LARGE = 3.0

# 登录画面（auth/login、mood-buddy）不参与本门禁 —— 用户明确要求登录页零改动。
LOGIN_EXCLUDE = ('pages/auth/login', 'mood-buddy')
# 令牌真值源与载体文件本身不是「使用落点」
THEME_FILES = ('styles/sk-theme.wxss', 'styles/sk-theme-carriers.wxss',
               'styles/tokens.wxss', 'custom-tab-bar/tokens.wxss')

# 遮罩类令牌：**不能**当作文字的承载底色。
# sk-veil / sk-veil-strong 是全屏 fixed 的「压暗层」，文字在它**内部**的
# 浮层（sk-float / sk-stage）上，不直接压在遮罩上。
# 若把它当祖先底色 → 会把「浮层上的字」误判为「遮罩上的字」，
# 得出 ink2 on veil = 1.16:1 这类荒谬值。
VEIL_TOKENS = ('sk-veil', 'sk-veil-strong', 'sk-x-veil-34',
               'sk-x-fill-veil-34', 'sk-veil-top', 'sk-veil-top-2',
               'sk-veil-clear')


# ── 主题解析 ─────────────────────────────────────────────────────
def block_body(text, start):
    assert text[start] == '{'
    depth, i = 0, start
    while i < len(text):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
        i += 1
    raise ValueError('unbalanced')


def parse_vars(body):
    out = {}
    for m in re.finditer(r'(--[a-z0-9-]+)\s*:\s*([^;]+);', body):
        out[m.group(1)] = m.group(2).strip()
    return out


def load_theme():
    src = open(THEME, encoding='utf-8', newline='\n').read()
    m = re.search(r'(?m)^page\s*\{', src)
    if not m:
        sys.exit('找不到浅色 page{} 块')
    light = parse_vars(block_body(src, m.end() - 1))
    media = re.search(r'@media\s*\(prefers-color-scheme:\s*dark\)\s*\{', src)
    if not media:
        sys.exit('找不到 @media (prefers-color-scheme: dark) 块')
    mb = block_body(src, media.end() - 1)
    m2 = re.search(r'(?m)^\s*page\s*\{', mb)
    if not m2:
        sys.exit('找不到深色 page{} 块')
    dark = parse_vars(block_body(mb, m2.end() - 1))
    return light, dark


# ── 色彩 ─────────────────────────────────────────────────────────
def parse_hex(value):
    v = value.strip().lower()
    if not v.startswith('#'):
        return None
    h = v[1:]
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    if len(h) != 6 or not re.fullmatch(r'[0-9a-f]{6}', h):
        return None
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(rgb):
    r, g, b = (srgb_to_linear(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(fg, bg):
    l1, l2 = luminance(fg), luminance(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def hexs(rgb):
    return '#%02x%02x%02x' % rgb


def composite_on(bg_raw, base_hex):
    """把带 alpha 的底色合成到 base 上，返回不透明 rgb。"""
    m = re.match(r'rgba?\(([^)]+)\)', bg_raw.strip(), re.I)
    if not m:
        return None
    parts = [x.strip() for x in m.group(1).split(',')]
    try:
        r, g, b = (int(float(parts[i])) for i in range(3))
    except (ValueError, IndexError):
        return None
    a = float(parts[3]) if len(parts) > 3 else 1.0
    br, bg_, bb = base_hex
    return (int(round(r * a + br * (1 - a))),
            int(round(g * a + bg_ * (1 - a))),
            int(round(b * a + bb * (1 - a))))


# ── WXSS 解析 ────────────────────────────────────────────────────
def strip_comments(s):
    return re.sub(r'/\*[\s\S]*?\*/', '', s)


def parse_rules(path):
    """返回 [(selector, body, lineno), ...]，跳过 @ 开头（@media/@keyframes）。"""
    s = open(path, encoding='utf-8', newline='').read()
    s = strip_comments(s)
    out = []
    i, n = 0, len(s)
    buf = ''
    while i < n:
        c = s[i]
        if c == '{':
            sel = ' '.join(buf.split())
            start = i
            depth = 1
            j = i + 1
            while j < n and depth:
                if s[j] == '{':
                    depth += 1
                elif s[j] == '}':
                    depth -= 1
                j += 1
            body = s[start + 1:j - 1]
            lineno = s[:start].count('\n') + 1
            if sel and not sel.startswith('@'):
                out.append((sel, body, lineno))
            buf = ''
            i = j
            continue
        if c == '}':
            buf = ''
            i += 1
            continue
        buf += c
        i += 1
    return out


def decls(body):
    out = []
    for m in re.finditer(r'([-a-zA-Z]+)\s*:\s*([^;{}]+)', body):
        out.append((m.group(1).lower(), m.group(2).strip(), m.start()))
    return out


def px(value):
    if value is None:
        return None
    v = value.strip().lower()
    m = re.match(r'^([\d.]+)\s*(px|rpx|em|rem)?$', v)
    if not m:
        return None
    num = float(m.group(1))
    unit = m.group(2) or 'px'
    if unit == 'rpx':
        return num * 0.5
    if unit in ('em', 'rem'):
        return num * 16
    return num


def is_large(size_px, weight):
    """WCAG 大字：≥24px 常规，或 ≥18.66px 且粗体（≥700）。"""
    if size_px is None:
        return False
    if size_px >= 24:
        return True
    try:
        w = int(str(weight).strip())
    except (TypeError, ValueError):
        w = 400
    return size_px >= 18.66 and w >= 700


def sel_branches(sel):
    """把逗号分隔的选择器拆成单个分支（去掉注释行）。"""
    out = []
    for branch in sel.split(','):
        b = branch.strip()
        if not b:
            continue
        # 去掉行注释（选择器里可能带 /* ... */ 注释块）
        b = re.sub(r'/\*[\s\S]*?\*/', ' ', b).strip()
        if b:
            out.append(b)
    return out


def sel_prefixes(sel):
    """把复合选择器拆成「基础前缀」集合，用于跨规则做元素归组。

    '.tb-badge--on' → {'.tb-badge--on', '.tb-badge'}
    '.ft-chip.on'   → {'.ft-chip.on', '.ft-chip'}
    '.a .b'         → {'.a .b', '.b'}
    用途：'.tb-badge { color: var(--card) }' 与
          '.tb-badge--on { background: var(--red) }' 描述同一元素
          → 文字色必须按红底评估。

    ⚠️ 按逗号分支分别处理 —— '.a .x, .b .y' 是两个独立分支。
    """
    out = set()
    for s in sel_branches(sel):
        out.add(s)
        parts = s.split()
        if not parts:
            continue
        last = parts[-1]
        out.add(last)
        if '--' in last:
            out.add(last.split('--')[0])
        if '.' in last:
            head = '.'.join(last.split('.')[:-1])
            if head:
                out.add(head)
    return out


def sel_ancestors(sel):
    """返回「可能是祖先容器」的选择器集合。

    ⚠️ 只认**后代组合符**的左半部分（'.a .b' → '.a'）。
       绝不能把 BEM 修饰符（'.a--b'）或复合类左半（'.a.b'）降级成祖先：
         · '.ld-btn--primary' 与 '.ld-btn--ghost' 是**互斥的兄弟变体**
           （DOM 里从不共存），把 ghost 的暖白底配给 primary 的白字
           → 报出「白字压暖白底 1.29:1」这类荒谬值。
         · '.pola-att' 与 '.pola-att.on' 是**同一元素的状态**，
           它们的底色关系由候选②「同族基态/状态变体」负责，
           不该混进祖先链。
    """
    out = set()
    for s in sel.split(','):
        s = s.strip()
        if not s:
            continue
        parts = s.split()
        if len(parts) >= 2:
            out.add(' '.join(parts[:-1]))
    return out


def sel_parts(sel):
    """把选择器的**最内层元素** class 拆成 (base 集合, modifier 集合)。

    base     —— 去掉 BEM 修饰符后的 class 名：'.ld-btn--primary' → {'ld-btn'}
    modifier —— 带 '--' 的完整 class 名：'.ld-btn--primary' → {'ld-btn--primary'}

    ⚠️ 只取**最内层**元素（后代选择器的最后一段）——
       '.day.today .dw' 与 '.day.on .dn' 是两个不同元素（兄弟块），
       只有最内层 class 集合一致才谈得上「同一元素的两种状态」。
    """
    base = set()
    mods = set()
    for s in sel_branches(sel):
        parts = s.split()
        if not parts:
            continue
        last = parts[-1]
        for c in last.lstrip('.').split('.'):
            if not c or c.startswith(':'):
                continue
            if '--' in c:
                base.add(c.split('--')[0])
                mods.add(c)
            else:
                base.add(c)
    return base, mods


def can_pair(sel_a, sel_b):
    """两条规则是否作用在**同一元素**上（用于底色候选归组）。

    判定三步：
      ① 最内层 class 集合互为子集（'.tab-pill' ⊆ '.tab-pill.on' → 同一元素）
      ② BEM 修饰符不冲突：
         '.ld-btn--primary' 与 '.ld-btn--ghost' 的 base 都是 '.ld-btn'，
         但修饰符不同 → DOM 里**互斥**，不是同一元素的两种状态。
      ③ **状态类互斥**：
         '.pg-chip.image' 与 '.pg-chip.playing' 共享 base '.pg-chip'，
         但 image/playing 是同一互斥槽位（元素只能二者其一），
         二者的底色/前景互不相干 → 不得互相配对。
         否则会把「蓝字压墨底」这类不存在的组合报成不达标。
    """
    ba, ma = sel_parts(sel_a)
    bb, mb = sel_parts(sel_b)
    if not (ba <= bb or bb <= ba):
        return False
    if not ma or not mb:
        # 双方共享 base，但各自的**状态类**不得互斥
        return state_compatible(sel_a, sel_b)
    if ma <= mb or mb <= ma:
        return state_compatible(sel_a, sel_b)
    return False


# 状态类 = 非 BEM 修饰符、且不属于「结构性 class」的可变槽位。
# 这些 class 在同一 base 下**互斥**（一个元素只会命中其中一个）。
STATE_CLASSES = {
    'on', 'off', 'playing', 'image', 'video', 'audio', 'ok', 'leave', 'miss',
    'today', 'up', 'done', 'out', 'dim', 'read', 'g', 'o', 'r', 'b', 'p',
    'active', 'selected', 'disabled', 'checked', 'open', 'close', 'warn',
    'error', 'success', 'info', 'primary', 'ghost', 'chip', 'danger', 'press',
}


def state_classes(sel):
    """取选择器里的状态 class（互斥槽位标记）。

    ⚠️ 必须跨**所有层级**收集，不能只看最内层元素：
       '.file-chip.image .fc-kind' 的状态类 'image' 在**祖先部分**，
       最内层是 '.fc-kind'（无状态类）——
       若只看最内层，'.file-chip.image .fc-kind' 与
       '.file-chip.playing .fc-kind' 会被判为「都无状态类 → 相容」，
       从而把互斥态的底色互相配对。
    """
    out = set()
    for s in sel_branches(sel):
        for part in s.split():
            for c in part.lstrip('.').split('.'):
                if not c or c.startswith(':'):
                    continue
                if '--' in c:
                    continue
                if c in STATE_CLASSES:
                    out.add(c)
    return out


def state_compatible(sel_a, sel_b):
    """两条规则的状态类是否**相容**（可同时命中同一元素）。

    · 一方无状态类 → 相容（基态规则对全族生效）
    · 状态类交集非空 → 相容（同一状态，如 .on / .on）
    · 状态类交集为空且双方都有状态类 → **互斥**（.image vs .playing）
    """
    sa = state_classes(sel_a)
    sb = state_classes(sel_b)
    if not sa or not sb:
        return True
    return bool(sa & sb)


def is_descendant_of(sel_desc, sel_anc):
    """sel_desc 是否是 sel_anc 的**后代选择器**（且最内层元素相同）。

    '.file-chip.image .fc-kind' 是 '.fc-kind' 的后代选择器，
    两者最内层元素都是 '.fc-kind' → 是「祖先基态」关系。
    """
    for br in sel_branches(sel_desc):
        parts = br.split()
        if len(parts) < 2:
            continue
        if elem_key(br) & elem_key(sel_anc):
            return True
    return False


def sel_classes(sel):
    """取选择器里出现的所有 class 名（不含标签名与状态伪类）。"""
    out = set()
    for s in sel.split(','):
        for part in s.strip().split():
            for c in part.lstrip('.').split('.'):
                if c and not c.startswith(':'):
                    out.add(c)
    return out


def sel_specificity(sel):
    """粗算选择器特异性：(id 数, class/属性/伪类 数, 标签数)。

    用于判定「更具体的规则是否已改写 color」。
    例：'.file-chip.playing .fc-name' (0,3,0) 比 '.fc-name' (0,1,0) 更具体。

    ⚠️ 按逗号分支分别计算，取**最大值** ——
       '.a .x, .b .y' 的特异度是各分支的最大值，不是和。
    """
    ids = cls = tags = 0
    for s in sel_branches(sel):
        t = re.sub(r'/\*[\s\S]*?\*/', ' ', s)
        t = re.sub(r'::?[a-zA-Z-]+(\([^)]*\))?', ' ', t)   # 去伪类/伪元素
        t = re.sub(r'\[[^\]]*\]', ' ', t)                   # 去属性选择器
        i = len(re.findall(r'#[\w-]+', t))
        c = len(re.findall(r'\.[\w-]+', t))
        g = len(re.findall(r'(?:^|[\s>+~])([a-zA-Z][\w-]*)', t))
        if (i, c, g) > (ids, cls, tags):
            ids, cls, tags = i, c, g
    return (ids, cls, tags)


def elem_key(sel):
    """选择器「最内层元素」的 class 集合 —— 判定两条规则是否作用于同一元素。

    '.file-chip.playing .fc-name' → {'fc-name'}
    '.tb-badge--on'              → {'tb-badge--on'}

    ⚠️ 必须**逐个逗号分支**处理：
       '.hero .hero-t,\n.hero .hero-s' 是一条规则的两个分支，
       整体 split() 会把 'hero' 和 'hero-t' 混在一起 → elem_key 取错。
    """
    out = set()
    for branch in sel.split(','):
        branch = branch.strip()
        if not branch:
            continue
        parts = branch.split()
        last = parts[-1] if parts else ''
        for c in last.lstrip('.').split('.'):
            if c:
                out.add(c)
    return out


def context_classes(sel):
    """选择器里除最内层元素外的 class —— 判定两条规则是否「同时生效」。

    '.file-chip.playing .fc-name' → {'file-chip', 'playing'}
    例：bg 规则 '.file-chip.playing' 与 color 规则 '.file-chip.playing .fc-name'
    → 后者包含前者 → 二者同时命中 → 覆盖成立。
    """
    out = set()
    for branch in sel.split(','):
        branch = branch.strip()
        if not branch:
            continue
        parts = branch.split()
        for part in parts[:-1]:
            for c in part.lstrip('.').split('.'):
                if c:
                    out.add(c)
    return out




# ── WXML DOM 结构（用于确定真正的祖先容器）──────────────────────
_TAG_RE = re.compile(r'<(/?)([a-zA-Z][\w-]*)((?:"[^"]*"|\'[^\']*\'|[^>"\'])*?)(/?)>',
                      re.S)


def wxml_ancestor_map(wxml_path):
    """解析 WXML → {class_name: [祖先 class 列表]}。

    为什么需要：CSS 里 `.dg-t` 与 `.diag-box` 是**兄弟选择器**，
    但 DOM 里 `<view class="diag-box"><text class="dg-t">` 是父子。
    只靠 CSS 选择器无法知道这一点 → 会把深色面板上的文字误判为「压在纸底上」。

    只处理 class 属性里的**静态类名**（不含 {{}} 插值的动态类）。
    """
    if not os.path.exists(wxml_path):
        return {}
    try:
        src = open(wxml_path, encoding='utf-8', newline='').read()
    except OSError:
        return {}
    src = re.sub(r'<!--[\s\S]*?-->', '', src)

    stack = []          # 当前开着的标签栈
    out = {}
    for m in _TAG_RE.finditer(src):
        closing, tag, attrs, selfclose = m.groups()
        if closing:
            if stack and stack[-1][0] == tag:
                stack.pop()
            continue
        cls = []
        cm = re.search(r'class\s*=\s*"([^"]*)"', attrs)
        if cm:
            raw = cm.group(1)
            raw = re.sub(r'\{\{[^}]*\}\}', ' ', raw)
            cls = [c for c in raw.split() if c]
        ancestors = []
        for _t, acls in stack:
            ancestors.extend(acls)
        for c in cls:
            out.setdefault(c, [])
            for a in ancestors:
                if a not in out[c]:
                    out[c].append(a)
        if not selfclose:
            stack.append((tag, cls))
    return out


def rule_info(body):
    """从规则体抽出：字号、字重、底色令牌、底色是否实心、文字色列表。

    ⚠️ `colors` 收**所有**形式的文字色：
       · var(--x) 形式 → 记令牌名（解析成 hex）
       · 字面量 hex/rgb 形式 → 记 '#xxxxxx'（原样参与对比度计算）
       早期版本只收 var() 形式，导致 `.file-chip.playing .fc-name
       { color: #fffdf8 }` 这类**写死前景**的规则被整体忽略 →
       实心墨底上的白字从未被审计。

    `has_color` 记录「本规则是否声明过任何形式的 color」——
    层叠判定必须用它：变体只要声明了 color（哪怕写死），
    基态的 color 在变体态就不生效，不能再拿基态的色去配变体的底。
    """
    size = None
    weight = None
    bg_tok = None
    bg_raw = None
    bg_solid = False
    colors = []
    has_color = False
    for p, v, _ in decls(body):
        if p == 'font-size' and size is None:
            size = px(v)
        elif p == 'font-weight' and weight is None:
            weight = v
        elif p in ('background', 'background-color'):
            m = re.search(r'var\(\s*--([a-z0-9-]+)\s*[,)]', v)
            if m:
                bg_tok = m.group(1)
                bg_raw = v
                # 渐变里的第一个色令牌也视作「实底」—— 否则会退化成「继承纸底」
                # 产生 card-on-paper = 1.06:1 的荒谬误报。
                bg_solid = 'url(' not in v
            elif ('gradient' not in v and 'transparent' not in v
                  and 'url(' not in v and 'rgba(0,0,0,0)' not in v):
                bg_tok = '__literal__'
                bg_raw = v
                bg_solid = True
        elif p == 'color':
            has_color = True
            m = re.search(r'var\(\s*--([a-z0-9-]+)\s*[,)]', v)
            if m:
                colors.append(m.group(1))
            else:
                # 字面量前景 → 直接记 hex / rgb 字面量
                m2 = re.search(r'(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\))', v)
                if m2:
                    colors.append('__lit__' + m2.group(1))
    return {'size': size, 'weight': weight, 'bg': bg_tok, 'bg_raw': bg_raw,
            'bg_solid': bg_solid, 'colors': colors, 'has_color': has_color}


def collect_files():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    return sorted(set(files))


def wxml_for(wxss_rel):
    """wxss 路径 → 同目录同名 wxml。"""
    base = wxss_rel[:-len('.wxss')]
    cand = os.path.join(ROOT, base + '.wxml')
    return cand if os.path.exists(cand) else None


def excluded(rel):
    rel = rel.replace('\\', '/')
    if any(x in rel for x in LOGIN_EXCLUDE):
        return True
    if rel in THEME_FILES:
        return True
    return False


def resolve_bg(bg_tok, bg_raw, scope, base_rgb):
    """把底色声明解析成不透明 rgb。

    · 实色令牌 → 直接取
    · 半透明 rgba → 合成到 base_rgb（最近祖先实底）
    · 字面量 → 解析 hex 或 rgba
    """
    if bg_tok == '__literal__':
        if bg_raw and bg_raw.strip().startswith('#'):
            return parse_hex(bg_raw)
        if bg_raw:
            return composite_on(bg_raw, base_rgb)
        return base_rgb
    braw = scope.table.get('--' + bg_tok)
    if braw is None:
        return base_rgb
    bres = scope.resolve(braw).strip()
    if bres.startswith('#'):
        return parse_hex(bres)
    return composite_on(bres, base_rgb) or base_rgb


def main():
    only = None
    quiet = '--quiet' in sys.argv
    if '--only' in sys.argv:
        only = sys.argv[sys.argv.index('--only') + 1]

    light_raw, dark_raw = load_theme()

    rows = []
    for path in collect_files():
        rel = os.path.relpath(path, ROOT).replace('\\', '/')
        if excluded(rel):
            continue
        try:
            rules = parse_rules(path)
        except Exception:
            continue

        local_text = open(path, encoding='utf-8', newline='').read()
        scope_light = TokenScope.of(local_text, dark=False)
        scope_dark = TokenScope.of(local_text, dark=True)

        infos = [(sel, ln, rule_info(body)) for sel, body, ln in rules]

        wxml_path = wxml_for(rel)
        dom_map = wxml_ancestor_map(wxml_path) if wxml_path else {}

        for sel, lineno, info in infos:
            if not info['colors']:
                continue
            need = AA_LARGE if is_large(info['size'], info['weight']) else AA_TEXT

            my_spec = sel_specificity(sel)
            my_key = elem_key(sel)
            my_ctx = context_classes(sel)

            # 本规则的 color 是否被**后代选择器**改写？
            # 例：'.hero-t { color: var(--ink) }'（基态）
            #     '.hero .hero-t { color: var(--sk-on-warm13) }'（后代选择器，更具体）
            #     → 后者特异度 (0,2,0) > 前者 (0,1,0)，且命中同一元素
            #     → 基态的 ink 在 hero 内不生效，不该拿 hero 的底色评估。
            def _overridden_by_descendant():
                """本规则的 color 是否被**后代选择器**改写？

                例：'.hero-t { color: var(--ink) }'（基态）
                    '.hero .hero-t { color: var(--sk-on-warm13) }'（后代选择器）
                    → 后者特异度更高且命中同一元素 → 基态的 ink 在 hero 内不生效，
                      不该拿 hero 的底色去评估。
                """
                for sel2, _ln2, info2 in infos:
                    if sel2 == sel or not info2['has_color']:
                        continue
                    if sel_specificity(sel2) <= my_spec:
                        continue
                    # 必须是后代选择器（'A B' 形式）
                    has_desc = False
                    for br in sel_branches(sel2):
                        if len(br.split()) >= 2 and (elem_key(br) & my_key):
                            has_desc = True
                            break
                    if not has_desc:
                        continue
                    # 后代选择器的祖先部分必须命中本元素的 DOM 祖先
                    ctx2 = context_classes(sel2)
                    anc_of_mine = set()
                    for c in my_key:
                        anc_of_mine.update(dom_map.get(c, []))
                    if ctx2 & anc_of_mine:
                        return True
                return False

            desc_overridden = _overridden_by_descendant()

            # ── 枚举该规则所有可达的底色 ──
            # 每项：(bg_tok, bg_raw, 来源说明, 叠放底色的基准令牌)
            # 叠放基准 = 该底色所在容器的**最近祖先实底**，用于合成半透明。
            cands = []

            # ① R 自带实底
            if info['bg_solid'] and info['bg']:
                cands.append((info['bg'], info['bg_raw'], '同规则', None))

            # ①' 后代选择器的**祖先部分**自带实底 → 该祖先就是 R 的承载面
            #   例：'.file-chip .fc-name { color: var(--sk-on-warm13) }'
            #       '.file-chip { background: var(--sk-warm-13) }'
            #       → fc-name 的底是 warm-13，不是「继承纸底」。
            #   这是**作用域规则**（为亮面容器内文字定前景）的标准写法，
            #   必须显式配对，否则会误判成「纸底上的深字」→ 假阳性。
            for br in sel_branches(sel):
                parts = br.split()
                if len(parts) < 2:
                    continue
                anc_sel = ' '.join(parts[:-1])
                for sel2, _ln2, info2 in infos:
                    if not info2['bg_solid'] or not info2['bg']:
                        continue
                    if info2['bg'] in VEIL_TOKENS:
                        continue
                    if '::' in sel2:
                        continue
                    if sel2 != anc_sel:
                        continue
                    cands.append((info2['bg'], info2['bg_raw'],
                                  '作用域祖先', sel2))

            # ② 状态变体 / 基态规则（同一元素）
            for sel2, _ln2, info2 in infos:
                if sel2 == sel or not info2['bg_solid'] or not info2['bg']:
                    continue
                # 伪元素（::after/::before）的底色属于**另一个盒子**，
                # 不能当作宿主元素的底（如 '.day.today.on .dn::after'
                # 的米白底不是 '.dn' 的底）
                if '::' in sel2:
                    continue
                # ⚠️ 若 sel2 是**后代选择器**且其最内层元素与 R 相同，
                #    则 sel2 不是 R 的「状态变体」而是 R 的**祖先基态**
                #    （'.fc-kind' vs '.file-chip.image .fc-kind'）——
                #    它的底会被后代规则覆盖，不能作为 R 的候选底。
                if is_descendant_of(sel2, sel):
                    continue
                if not can_pair(sel, sel2):
                    continue
                s2_spec = sel_specificity(sel2)
                if info2['has_color']:
                    # V 也声明了 color（无论是 var() 还是字面量）→
                    # V 与 V.bg 配对，R 的 color 在 V 态不生效 → 跳过
                    continue
                if s2_spec > my_spec:
                    # V 比 R 更具体：只有当 V 不在 R 的祖先上下文里时才可能同时命中
                    if sel_classes(sel2) & my_ctx:
                        continue
                    cands.append((info2['bg'], info2['bg_raw'], '状态变体', None))
                else:
                    # V 与 R 同等或更低特异度 → V 是「基态底」
                    # R 自带实底时会覆盖它
                    if info['bg_solid'] and info['bg']:
                        continue
                    cands.append((info2['bg'], info2['bg_raw'], '基态底', None))

            # ③ 祖先容器的实底（DOM 优先，CSS 兜底）
            # 遮罩类令牌排除 —— 它是压暗层，文字不在它上面。
            anc_cands = []
            anc_cls = set()
            for c in sel_classes(sel):
                anc_cls.update(dom_map.get(c, []))
            if anc_cls:
                for sel2, _ln2, info2 in infos:
                    if not info2['bg_solid'] or not info2['bg']:
                        continue
                    if info2['bg'] in VEIL_TOKENS:
                        continue
                    # ⚠️ 必须要求 sel2 的**最内层元素**在祖先链上，
                    #    不能只看「sel2 里出现过某个祖先 class」。
                    #    例：'.day.today .dw' 的祖先含 '.day'，
                    #        而 '.day.on .dn' 里也有 '.day' →
                    #        若只比 class 交集，'.dw'（日期下方文字）
                    #        会被配到兄弟 '.dn' 的红底 → 报出
                    #        「红字压红底 1.00:1」这类荒谬值。
                    if not (elem_key(sel2) & anc_cls):
                        continue
                    # ⚠️ 祖先规则的**状态类**必须与本规则的状态类相容。
                    #    '.file-chip.playing' 与 '.file-chip.image' 互斥，
                    #    但两者的最内层元素都是 '.fc-kind' →
                    #    仅靠 elem_key 会把互斥态的底色互相配对。
                    if not state_compatible(sel, sel2):
                        continue
                    anc_cands.append((info2['bg'], info2['bg_raw'],
                                      'DOM祖先', sel2))
            if not anc_cands:
                anc = sel_ancestors(sel)
                for sel2, _ln2, info2 in infos:
                    if not info2['bg_solid'] or not info2['bg'] or sel2 == sel:
                        continue
                    if info2['bg'] in VEIL_TOKENS:
                        continue
                    # CSS 兜底：sel2 的最内层元素必须等于祖先选择器
                    if not (elem_key(sel2) & anc):
                        continue
                    anc_cands.append((info2['bg'], info2['bg_raw'],
                                      'CSS祖先', sel2))
            # 祖先底色作为「合成基准」与「可达底色」都要用
            for bg_tok, bg_raw, src, _s in anc_cands:
                cands.append((bg_tok, bg_raw, src, None))

            if not cands:
                cands.append((None, None, '继承纸底', None))

            # 本规则的 color 已被后代选择器改写 → 它不再适用于这些底色
            if desc_overridden:
                cands = [c for c in cands if c[2] == '同规则']
                if not cands:
                    cands = [(None, None, '继承纸底', None)]

            # 最近的祖先实底 → 半透明底的合成基准
            anc_base_tok = None
            for bg_tok, _bg_raw, src, _s in anc_cands:
                if src in ('DOM祖先', 'CSS祖先'):
                    anc_base_tok = bg_tok
                    break

            for tok in info['colors']:
                if only and tok != only and not tok.startswith('__lit__'):
                    continue
                is_lit = tok.startswith('__lit__')
                for label, scope in (('浅色', scope_light), ('深色', scope_dark)):
                    if is_lit:
                        # 字面量前景 → 两档同值，直接解析
                        fg = parse_hex(tok[len('__lit__'):])
                        if fg is None:
                            continue
                    else:
                        raw = scope.table.get('--' + tok)
                        if raw is None:
                            continue
                        fg = parse_hex(scope.resolve(raw))
                        if fg is None:
                            continue

                    paper = parse_hex(scope.resolve(scope.table.get('--paper')))
                    worst = None
                    for bg_tok, bg_raw, bg_src, _x in cands:
                        if bg_tok in (None, 'paper', 'card'):
                            bg = parse_hex(scope.resolve(
                                scope.table.get('--' + (bg_tok or 'paper'))))
                        else:
                            base = paper
                            if anc_base_tok:
                                b = scope.table.get('--' + anc_base_tok)
                                if b:
                                    br = scope.resolve(b).strip()
                                    base = (parse_hex(br) if br.startswith('#')
                                            else (composite_on(br, paper) or paper))
                            bg = resolve_bg(bg_tok, bg_raw, scope, base)
                        if bg is None:
                            continue
                        ratio = contrast(fg, bg)
                        if worst is None or ratio < worst['ratio']:
                            worst = {
                                'file': rel, 'line': lineno, 'sel': sel,
                                'token': tok, 'theme': label,
                                'size': info['size'], 'weight': info['weight'],
                                'large': need == AA_LARGE,
                                'bg': bg_tok or '(继承纸底)',
                                'bg_src': bg_src,
                                'ratio': ratio, 'need': need,
                                'fghex': hexs(fg), 'bghex': hexs(bg),
                            }
                    if worst is not None:
                        rows.append(worst)

    bad = [r for r in rows if r['ratio'] < r['need'] - 1e-9]

    print('═' * 104)
    print('落点级 WCAG 2.1 审计　（正文 4.5:1 / 大字 3:1）')
    print('═' * 104)
    print('扫描文字落点：%d　不达标：%d' % (len(rows), len(bad)))
    print()

    agg = {}
    for r in bad:
        agg.setdefault((r['token'], r['theme'], r['bg']), []).append(r)

    print('%-16s %-6s %-26s %-10s %-10s %-8s %s' %
          ('令牌', '主题', '底', '现值', '对比度', '需要', '落点数'))
    print('-' * 104)
    for k in sorted(agg, key=lambda x: (x[0], x[1], x[2])):
        items = agg[k]
        r0 = items[0]
        print('%-16s %-6s %-26s %-10s %-10s %-8s %d' %
              (k[0], k[1], k[2], r0['fghex'], '%.2f:1' % r0['ratio'],
               '%.1f' % r0['need'], len(items)))
    print()

    if not quiet:
        print('-' * 104)
        print('不达标明细：')
        for k in sorted(agg, key=lambda x: (x[0], x[1], x[2])):
            print('\n【%s / %s档 / 底=%s(%s)】%s = %.2f:1（需 %.1f）　%d 处' %
                  (k[0], k[1], k[2], agg[k][0]['bghex'], agg[k][0]['fghex'],
                   agg[k][0]['ratio'], agg[k][0]['need'], len(agg[k])))
            seen = set()
            for r in agg[k]:
                key = (r['file'], r['sel'])
                if key in seen:
                    continue
                seen.add(key)
                sz = ('%.0fpx' % r['size']) if r['size'] else '未标注'
                print('   · %-32s %-38s %-8s %-6s %s' %
                      (r['file'], r['sel'][:38], sz, r['weight'] or '默认',
                       '大字' if r['large'] else '小字'))

    print('\n' + '═' * 104)
    if bad:
        print('✗ 不达标 %d 处（涉及 %d 个令牌×主题×底色组合）'
              % (len(bad), len(agg)))
        return 1
    print('✓ 全部文字落点达标')
    return 0


if __name__ == '__main__':
    sys.exit(main())
