#!/usr/bin/env python3
"""
Phase 2 校验共用 · 令牌解析层
═══════════════════════════════════════════════════════════════════
把三个校验脚本（verify-light / verify-delta / find-hotspots）里
「令牌解析」的重复逻辑抽到这里，避免三处各写一份、各自漏一种情况。

本模块解决的核心问题：**令牌作用域是分层的**
──────────────────────────────────────────────
WXSS 里的自定义属性有三个来源，解析器必须都认，否则会误报「未定义令牌」：

  ① 全局层  styles/sk-theme.wxss
     浅色档在 `@media (prefers-color-scheme: dark)` 之前，
     深色档在该 media 块之内（覆盖同名令牌）。

  ② 基础层  styles/tokens.wxss
     登录画面的 Mochi 令牌（--milk / --plum / --ube …），
     属登录区「禁改」范围，但**非登录页面也会引用**它的少量令牌，
     所以解析器要认（只是不参与「与改造前比对」）。

  ③ 页面级别名层  各页面 wxss 自己的 page{} 块
     例：pages/lesson-detail/lesson-detail.wxss 的 `--ld-ink: var(--ink)`
     —— 这是**语义别名**，指向全局令牌，是页面自己的局部作用域。

  ④ 非颜色常量  `--sk-kai` / `--sk-sans` / `--spring` / `--ease`
     字体族与缓动函数。它们的值不是颜色，但**是合法且有定义的令牌**，
     不能因为「不是颜色」就判为未定义。

曾经的 bug：解析器只把「值以 # 或 rgba 开头」的令牌收进表里，
于是 ③④ 两类全被误报成「引用了未定义令牌」——这是误报，不是真缺陷。

术语
──────────────────────────────────────────────
  颜色令牌   值可解析为 #hex / rgb() / rgba() 的令牌
  非颜色令牌 值是字体栈 / 缓动函数 / 尺寸等（--sk-kai / --ease …）
  别名令牌   值是 var(--x) 形式，指向另一个令牌（--ld-ink: var(--ink)）

用法
──────────────────────────────────────────────
  from token_resolve import TokenScope
  scope = TokenScope.of(cur_file_text)     # 局部 + 全局 + 基础
  scope.resolve('var(--ld-ink)')            # → '#3a342c'
  scope.resolve('var(--sk-kai)')            # → "'SK Kai', 'Kaiti SC', …"（原样，非颜色）
"""
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ── 正则 ──
# 自定义属性声明：--name: value;
CUSTOM_PROP_RE = re.compile(r'--([a-zA-Z0-9_-]+)\s*:\s*([^;{}]+);')
# var() 引用（可带 fallback）
VAR_RE = re.compile(r'var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]*))?\)')
# 颜色字面量
COLOR_RE = re.compile(r'rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b')


def strip_comments(text):
    """剥掉块注释与行注释（保持行数不变，便于定位行号）。"""
    text = re.sub(r'/\*[\s\S]*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    text = re.sub(r'//[^\n]*', lambda m: ' ' * len(m.group(0)), text)
    return text


def split_dark_media(src):
    """把 sk-theme.wxss 切成 (浅色段, 深色段)。

    ⚠️ 必须定位**紧跟 { 的真正 media 块**：
    sk-theme.wxss 的文件头注释里也出现了 `@media (prefers-color-scheme: dark)`
    这段说明文字，用 find()/index() 会切在注释里 → 深色段为空（body{}），
    预览出来的深浅两档会一模一样。必须用正则要求后面跟 `{`。
    """
    m = re.search(r'@media\s*\(prefers-color-scheme:\s*dark\)\s*\{', src)
    if not m:
        return src, ''
    return src[:m.start()], src[m.start():]


def _read(path):
    if not os.path.exists(path):
        return ''
    return io.open(path, encoding='utf-8', newline='\n').read()


def strip_custom_props(text):
    """剥离 --name: value; 自定义属性声明（语义别名层，不是实际使用处）。

    注意：剥离只影响「哪些声明参与颜色比对」，
    别名层本身仍会被收进作用域（TokenScope.of 用的是未剥离的原文）。
    """
    return re.sub(r'(^|[;{}\s])--[a-zA-Z0-9-]+\s*:\s*[^;{}]*;',
                  lambda m: m.group(1) + (' ' * (len(m.group(0)) - 1)),
                  text, flags=re.M)


class TokenScope(object):
    """一个作用域内的令牌表 + 递归解析能力。

    作用域构成（后者覆盖前者，贴近 CSS 的实际层叠）：
      1. 基础层  styles/tokens.wxss（登录区 Mochi 令牌）
      2. 全局层  styles/sk-theme.wxss 的浅色档
      3. 局部层  调用方传入的文本里自定义的属性（页面级别名层）
    """

    _global_light = None   # 浅色档全局令牌（含非颜色常量）
    _global_dark = None    # 深色档全局令牌
    _base = None           # 基础层令牌

    # ── 类级缓存（三个脚本共用，避免重复读盘）──
    @classmethod
    def _globals(cls):
        if cls._global_light is None:
            theme = _read(os.path.join(ROOT, 'styles', 'sk-theme.wxss'))
            light_src, dark_src = split_dark_media(theme)
            cls._global_light = cls._parse(light_src)
            cls._global_dark = cls._parse(dark_src)
            cls._base = cls._parse(_read(os.path.join(ROOT, 'styles', 'tokens.wxss')))
        return cls._global_light, cls._global_dark, cls._base

    @staticmethod
    def _parse(src):
        """解析出 {--name: raw_value}，**不限值类型**（颜色 / 字体 / 缓动都收）。"""
        out = {}
        if not src:
            return out
        for m in CUSTOM_PROP_RE.finditer(src):
            out['--' + m.group(1)] = m.group(2).strip()
        return out

    def __init__(self, local_text=None, dark=False):
        g_light, g_dark, base = self._globals()
        self.dark = dark
        # 层叠顺序：基础 → 全局 → 局部（后者优先）
        self.table = {}
        self.table.update(base)
        self.table.update(g_dark if dark else g_light)
        if local_text:
            self.table.update(self._parse(strip_comments(local_text)))
        self.missing = set()

    @classmethod
    def of(cls, local_text=None, dark=False):
        return cls(local_text, dark)

    # ── 解析 ──
    def _raw(self, name):
        """取令牌原始值；未定义返回 None。"""
        return self.table.get(name)

    def resolve(self, value, _depth=0):
        """把一段值里的 var() 递归解析成字面量。

        · 别名令牌（--ld-ink: var(--ink)）→ 递归展开到最终颜色
        · 非颜色令牌（--sk-kai）→ 原样返回其字面量（字体栈等）
        · 真未定义 → 记入 self.missing，返回 '#UNDEFINED'
        · 带 fallback 的 var(--x, #fff) → 优先用 fallback
        """
        if not isinstance(value, str) or 'var(' not in value:
            return value
        if _depth > 12:          # 防环（别名自引用）
            return value

        def rep(m):
            name = m.group(1)
            fallback = m.group(2)
            raw = self._raw(name)
            if raw is not None:
                # 别名令牌 → 递归展开
                if 'var(' in raw:
                    return self.resolve(raw, _depth + 1)
                return raw
            if fallback is not None:
                return fallback.strip()
            self.missing.add(name)
            return '#UNDEFINED'

        return VAR_RE.sub(rep, value)

    def resolve_decls(self, text, with_line=False):
        """解析一段文本，返回 [(prop, [颜色串...])] 或 [(prop, [颜色串...], line)]。

        与旧实现等价，但：
        · 不再把「非颜色令牌」判为未定义（它们被 resolve 原样返回）
        · 别名层可递归展开
        · 自定义属性声明层被剥离（别名层不是颜色使用处）
        """
        text = strip_comments(text)
        text = strip_custom_props(text)
        res = []
        for m in re.finditer(r'([-a-zA-Z]+)\s*:\s*([^;{}]+)(;|(?=\}))', text):
            prop, val = m.group(1), m.group(2)
            if 'data:image' in val or 'base64' in val:
                continue
            r = self.resolve(val)
            if not COLOR_RE.search(r):
                continue
            cols = [c.lower() for c in COLOR_RE.findall(r)]
            if with_line:
                line = text[:m.start()].count('\n') + 1
                res.append((prop.lower(), cols, line))
            else:
                res.append((prop.lower(), cols))
        return res

    # ── 供外部判断「是否真是未定义」──
    def undefined_tokens(self):
        return set(self.missing)


def norm(c):
    """归一化颜色：统一空格、去 0 前导、统一 rgba 逗号写法。"""
    c = c.lower().strip()
    c = re.sub(r'\s+', '', c)
    c = re.sub(r'rgba\((\d+),(\d+),(\d+),([\d.]+)\)',
               lambda m: 'rgba(%s,%s,%s,%s)' % (
                   m.group(1), m.group(2), m.group(3),
                   m.group(4).rstrip('0').rstrip('.') or '0'), c)
    c = re.sub(r'0?\.(\d+)', r'.\1', c)
    if re.fullmatch(r'#[0-9a-f]{3}', c):
        c = '#' + ''.join(ch * 2 for ch in c[1:])
    if re.fullmatch(r'#[0-9a-f]{4}', c):
        c = '#' + ''.join(ch * 2 for ch in c[1:])
    return c


if __name__ == '__main__':
    # 自检：作用域分层是否生效
    s = TokenScope.of(
        "page{ --ld-ink: var(--ink); --ld-face-soft: var(--sk-warm-13); }")
    print('别名递归  var(--ld-ink)        →', s.resolve('var(--ld-ink)'))
    print('别名递归  var(--ld-face-soft)  →', s.resolve('var(--ld-face-soft)'))
    print('非颜色    var(--sk-kai)        →', s.resolve('var(--sk-kai)')[:40], '…')
    print('非颜色    var(--ease)          →', s.resolve('var(--ease)'))
    print('真未定义  var(--nope)          →', s.resolve('var(--nope)'))
    print('未定义集合：', s.undefined_tokens() or '（空）')
