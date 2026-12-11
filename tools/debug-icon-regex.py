#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""调试：验证图标提取正则能正确取到 10 张 PNG 的完整 base64。"""
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TABBAR = os.path.join(ROOT, 'custom-tab-bar', 'index.wxss')

src = io.open(TABBAR, encoding='utf-8', newline='\n').read()

PATS = {
    'A noquote+': r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{\s*background-image:\s*url\('(data:image/png;base64,[^']+)'\);\s*\}",
    'B greedy': r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{\s*background-image:\s*url\('(data:image/png;base64,.*)'\);\s*\}",
    'C used': r"\.tab \.ti-(\d) \.(ic-off|ic-on)\s*\{[^{}]*?background-image:\s*url\('(data:image/png;base64,[^']*)'\)\s*;?\s*\}",
}

for name, pat in PATS.items():
    hits = re.findall(pat, src)
    lens = [len(h[2]) for h in hits]
    print('%-12s 命中 %d 条  载荷长度 %s' % (name, len(hits), sorted(set(lens))[:5]))

# 正确载荷应有 ~1400 字符
best = re.findall(PATS['C used'], src)
if best:
    ok = [h for h in best if len(h[2]) > 500]
    print('\nC 方案中载荷 >500 字符的：%d / %d' % (len(ok), len(best)))
    if ok:
        print('  首条前 60 字符: %s...' % ok[0][2][:60])
        print('  首条后 40 字符: ...%s' % ok[0][2][-40:])
        print('  是否以 base64 结尾: %s' % ok[0][2].endswith('='))
