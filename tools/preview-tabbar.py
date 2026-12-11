#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 custom-tab-bar 的 HTML 预览（浏览器渲染验证用）。

输出三份：
  .preview-light.html  浅色档（Phase 2 修复后的样式）
  .preview-dark.html   深色档（同上，深色档样式直接展开为 body{}）
  .preview-mask.html   对照组：改造前的 mask 方案（复现「图标消失」）

要点（踩坑记录）：
  · WXSS 的 `page{}` 在 HTML 里要换成 `body{}` —— 用带前置空白/右花括号的
    锚定正则 `/(^|[}\\s])page\\s*\\{/g`，`^page` 锚点会漏掉有缩进的
  · **不做 rpx→px 替换** —— 本工程尺寸一律 px，且内联 base64 里恰好含
    "rpx" 字符序列，替换会破坏字体/图片二进制
  · headless 截图不会响应 prefers-color-scheme 的运行时切换，
    故深色档直接展开成独立文件
"""
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEME = os.path.join(ROOT, 'styles', 'sk-theme.wxss')
TABBAR = os.path.join(ROOT, 'custom-tab-bar', 'index.wxss')
BAK = os.path.join(ROOT, '..', '.workbuddy', 'artifacts', 'phase2-backup',
                   'custom-tab-bar', 'index.wxss.bak.orig')
OUTDIR = os.path.join(ROOT, 'tools')

PAGE_SEL = re.compile(r'(^|[}\s])page\s*\{')
DARK_MEDIA = '@media (prefers-color-scheme: dark)'

TABS = [('ti-0', '今日'), ('ti-1', '课表'), ('ti-2', '作业'),
        ('ti-3', '通知'), ('ti-4', '我')]


def page_to_body(src):
    return PAGE_SEL.sub(lambda m: m.group(1) + 'body {', src)


def split_dark_media(src):
    """返回 (浅色部分, 深色 media 内部内容)。

    注意：文件头注释里也会出现 `@media (prefers-color-scheme: dark)` 这段文字
    （说明文档），必须定位**紧跟 `{` 的真正 media 块**，否则会切在注释里。
    """
    m = re.search(r'@media\s*\(prefers-color-scheme:\s*dark\)\s*\{', src)
    if not m:
        return src, ''
    light = src[:m.start()]
    rest = src[m.end():]
    depth = 1
    for idx, ch in enumerate(rest):
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return light, rest[:idx]
    return light, rest


def prefix_selectors(css, prefix):
    out = []
    i = 0
    while i < len(css):
        m = re.search(r'([^{}]+)\{', css[i:])
        if not m:
            break
        sel = m.group(1).strip()
        j = i + m.end()
        depth = 1
        while j < len(css) and depth:
            if css[j] == '{':
                depth += 1
            elif css[j] == '}':
                depth -= 1
            j += 1
        body = css[i + m.end():j - 1]
        if sel and not sel.startswith('@'):
            sels = ', '.join(prefix + ' ' + s.strip() for s in sel.split(','))
            out.append('%s { %s }' % (sels, body))
        i = j
    return '\n'.join(out)


def collect_icons(src, key):
    """从 wxss 里摘出图标 background-image / mask-image 规则。

    注意：base64 载荷里含 `+` `/` `=` 等字符，用「贪婪匹配到最后一个引号」
    的方式提取，不能用 [^']+ 之类的字符类（会提前截断）。
    """
    out = {}
    pat = re.compile(
        r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{[^{}]*?"
        r"%s:\s*url\('(data:image/png;base64,[^']*)'\)\s*;?\s*\}" % key)
    for m in pat.finditer(src):
        out[(m.group(1), m.group(2))] = m.group(3)
    return out


HTML_TPL = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>tab-bar 预览</title>
<style>
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  width: 375px;
  height: 200px;
  position: relative;
  overflow: hidden;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
}
%s
%s
%s
</style>
</head>
<body>
  <div class="tabs">
%s
  </div>
</body>
</html>
"""


def build(icons, tb_css, theme_css, extra=''):
    tab_html = []
    for idx, text in TABS:
        # TABS 的 idx 形如 'ti-0'，而图标字典的 key 是纯数字 '0'
        n = idx.split('-')[1]
        off = icons.get((n, 'ic-off'), '')
        on = icons.get((n, 'ic-on'), '')
        if not off:
            print('  ! 警告：%s 的 ic-off 资产缺失' % idx)
        tab_html.append(
            '  <div class="tab">\n'
            '    <div class="ti ti-%s">\n'
            '      <div class="ic-off" style="background-image:url(\'%s\')"></div>\n'
            '      <div class="ic-on" style="background-image:url(\'%s\')"></div>\n'
            '    </div>\n'
            '    <div class="tl">%s</div>\n'
            '  </div>' % (idx, off, on, text))
    return HTML_TPL % (theme_css, tb_css + extra, '', '\n'.join(tab_html))


def main():
    theme = io.open(THEME, encoding='utf-8', newline='\n').read()
    tabbar = io.open(TABBAR, encoding='utf-8', newline='\n').read()
    bak = io.open(BAK, encoding='utf-8', newline='\n').read()

    theme_light, theme_dark = split_dark_media(theme)
    tb_light, tb_dark = split_dark_media(tabbar)

    icons_bg = collect_icons(tabbar, 'background-image')
    icons_mask = collect_icons(bak, 'mask-image')

    # ── 1. 浅色档 ──
    html = build(icons_bg, page_to_body(tb_light), page_to_body(theme_light))
    p = os.path.join(OUTDIR, '.preview-light.html')
    io.open(p, 'w', encoding='utf-8', newline='\n').write(html)

    # ── 2. 深色档：深色令牌直接展开为 body{}（必须放在浅色之后才能覆盖）──
    dark_tb = prefix_selectors(tb_dark, '')
    html = build(icons_bg, page_to_body(tb_light) + '\n' + dark_tb,
                 page_to_body(theme_light) + '\n' + page_to_body(theme_dark))
    p2 = os.path.join(OUTDIR, '.preview-dark.html')
    io.open(p2, 'w', encoding='utf-8', newline='\n').write(html)

    # ── 3. 对照组：改造前的 mask 方案（复现图标消失）──
    mask_css = """
.tab .ic-off {
  background-color: #bcb2a2;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
}
.tab .ic-on {
  background-color: #3a342c;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  -webkit-mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
  mask-size: contain;
}
"""
    mask_rules = []
    for (idx, cls), b64 in sorted(icons_mask.items()):
        mask_rules.append(
            ".tab .ti-%s .%s { -webkit-mask-image: url('%s'); "
            "mask-image: url('%s'); }" % (idx, cls, b64, b64))
    html = build(icons_bg, page_to_body(tb_light) + '\n' + mask_css + '\n'
                 + '\n'.join(mask_rules), page_to_body(theme_light))
    p3 = os.path.join(OUTDIR, '.preview-mask.html')
    io.open(p3, 'w', encoding='utf-8', newline='\n').write(html)

    for p in (p, p2, p3):
        print('已生成 %s（%d 字节）' % (os.path.basename(p),
                                        len(io.open(p, encoding='utf-8').read().encode('utf-8'))))


if __name__ == '__main__':
    main()
