"""临时诊断：列出登录页/mood-buddy 的颜色分布与所属选择器。"""
import io
import re
from collections import Counter

PAGES = [
    'pages/auth/login/login.wxss',
    'components/mood-buddy/mood-buddy.wxss',
]

for p in PAGES:
    s = io.open(p, encoding='utf-8', newline='\n').read()
    print('=' * 70)
    print(p)
    print('=' * 70)
    c = Counter(x.lower() for x in re.findall(r'#[0-9a-fA-F]{6}', s))
    for col, n in c.most_common():
        print('  %-9s x%d' % (col, n))
    print()
    print('  --- 规则归属 ---')
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', s):
        body = m.group(2)
        cols = sorted(set(x.lower() for x in re.findall(r'#[0-9a-fA-F]{6}', body)))
        if cols:
            sel = m.group(1).strip().replace('\n', ' ')
            print('  %-44s %s' % (sel[:42], ','.join(cols)))
    print()
