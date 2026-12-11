#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""落点迁移器 v2：把 WCAG 审计出的不达标落点改用正确的角色令牌。

【三类迁移】
  ① ink3 → ink3-text（弱化**文字**）
     ink3 现在是「弱化图形色」（箭头/星标/描边，WCAG 1.4.11 只要 3:1），
     承载不了正文语义（要 4.5:1）→ 真实文字落点改用 ink3-text。
     纯装饰的箭头（.dc-arw / .duty-arw / .st-arw）保留 ink3。

  ② 实底 + 反白字 → on-* 前景族
     同一模式在浅/深档下底色明暗相反，前景必须跟着翻转，
     写死前景色必有一档不可读 → 交给 on-* 令牌自己翻转。

  ③ 亮米白面（--sk-warm-13）容器内的继承字色 → on-warm13
     该面在两档都是「亮面」，其内的字必须始终是深墨。

【安全机制（同 v1）】
  · 只替换规则体，绝不触碰闭合括号；
  · 写回前花括号配平自检，不配平 → 回滚该文件。

用法：python tools/migrate-a11y.py [--dry]
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

LOGIN_EXCLUDE = ('pages/auth/login', 'mood-buddy')
THEME_FILES = ('styles/sk-theme.wxss', 'styles/sk-theme-carriers.wxss',
               'styles/tokens.wxss', 'custom-tab-bar/tokens.wxss')

# ── ① 弱化图形落点：保留 ink3，不迁移 ────────────────────────────
# 这些是纯箭头/星标等装饰图形 → WCAG 1.4.11 非文本对比 3:1
GRAPHIC_SEL = (
    '.dc-arw', '.duty-arw', '.st-arw',
)

# ── ② 实底 → 前景角色令牌 ────────────────────────────────────────
# 底色令牌 → 该底上的前景角色令牌
ON_OF_BG = {
    'ink': 'sk-on-ink',
    'ink3': 'sk-on-ink3',
    'red': 'sk-on-red',
    'sk-red-solid': 'sk-on-red',
    'sk-warm-13': 'sk-on-warm13',
}

# 可被 on-* 替换的前景令牌（都是「反白/亮底上的字」）
REVERSIBLE = ('card', 'sk-warm-13', 'sk-white', 'ink', 'sk-stage',
              'ink2', 'ink3', 'ink3-text')


def collect_files():
    files = []
    for pat in ('pages/**/*.wxss', 'components/**/*.wxss',
                'custom-tab-bar/*.wxss', 'styles/*.wxss'):
        files += glob.glob(os.path.join(ROOT, pat), recursive=True)
    return sorted(set(files))


def excluded(rel):
    rel = rel.replace('\\', '/')
    if any(x in rel for x in LOGIN_EXCLUDE):
        return True
    return rel in THEME_FILES


def split_rules(text):
    """切成 [(选择器, 规则体, 体起, 体止)]，体止**不含**闭合 }。"""
    out = []
    i, n = 0, len(text)
    buf = ''
    while i < n:
        c = text[i]
        if c == '{':
            sel = ' '.join(buf.split())
            depth = 1
            j = i + 1
            while j < n and depth:
                if text[j] == '{':
                    depth += 1
                elif text[j] == '}':
                    depth -= 1
                j += 1
            if depth != 0:
                break
            bs, be = i + 1, j - 1
            out.append((sel, text[bs:be], bs, be))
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


def rule_bg_token(body):
    for m in re.finditer(r'(?:^|;)\s*(background|background-color)\s*:\s*([^;]+)', body):
        v = m.group(2)
        vm = re.search(r'var\(\s*--([a-z0-9-]+)\s*[,)]', v)
        if vm:
            return vm.group(1), v
    return None, None


def rule_color_tokens(body):
    out = []
    for m in re.finditer(r'(?:^|;)\s*color\s*:\s*([^;]+)', body):
        for vm in re.finditer(r'var\(\s*--([a-z0-9-]+)\s*[,)]', m.group(1)):
            out.append(vm.group(1))
    return out


def brace_ok(text):
    s = re.sub(r'/\*[\s\S]*?\*/', '', text)
    depth = 0
    for ch in s:
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth < 0:
                return False
    return depth == 0


def is_graphic(sel):
    """该选择器是否命中「纯装饰图形」名单（保留 ink3）。"""
    for g in GRAPHIC_SEL:
        if g in sel:
            return True
    return False


def migrate(path, dry=False):
    rel = os.path.relpath(path, ROOT).replace('\\', '/')
    if excluded(rel):
        return []
    src = open(path, encoding='utf-8', newline='').read()
    rules = split_rules(src)
    edits = []

    for sel, body, bstart, bend in rules:
        # ① 弱化文字 → ink3-text
        # ⚠️ 不能用 lookbehind（`color\s*:\s*` 是变长 → Python 报错），
        #    改用捕获组保留前缀。
        if not is_graphic(sel):
            new_body = re.sub(
                r'(color\s*:\s*)var\(\s*--ink3\s*[,)]',
                r'\1var(--ink3-text)', body)
            if new_body != body:
                edits.append((bstart, bend, new_body,
                              'ink3 → ink3-text（弱化正文）'))
                body = new_body

        # ② 实底 + 反白字 → on-* 前景
        bg_tok, _bg_raw = rule_bg_token(body)
        if bg_tok in ON_OF_BG:
            on_tok = ON_OF_BG[bg_tok]
            for c in rule_color_tokens(body):
                if c not in REVERSIBLE:
                    continue
                # 墨底上的「ink」前景 → 同样属于反白（墨底在深色档翻亮）
                if c == 'ink' and bg_tok != 'ink':
                    continue
                new_body = re.sub(
                    r'(color\s*:\s*)var\(\s*--%s\s*[,)]' % re.escape(c),
                    r'\1var(--%s)' % on_tok, body)
                if new_body != body:
                    edits.append((bstart, bend, new_body,
                                  '%s → var(--%s)（实底 %s 上的前景）'
                                  % (c, on_tok, bg_tok)))
                    body = new_body

    if not edits:
        return []

    out = src
    for s, e, new, reason in sorted(edits, key=lambda x: -x[0]):
        out = out[:s] + new + out[e:]

    if not brace_ok(out):
        sys.stderr.write('  ✗ %s 迁移后花括号不配平 → 已跳过\n' % rel)
        return []
    if not dry:
        open(path, 'w', encoding='utf-8', newline='').write(out)
    return [(rel, reason) for _s, _e, _n, reason in edits]


def main():
    dry = '--dry' in sys.argv
    total = 0
    for path in collect_files():
        res = migrate(path, dry)
        for rel, reason in res:
            total += 1
            print('  %-42s %s' % (rel, reason))
    print('\n%s %d 处' % ('【试运行】' if dry else '已迁移', total))
    return 0


if __name__ == '__main__':
    sys.exit(main())
