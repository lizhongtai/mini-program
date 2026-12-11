"""临时诊断：抽取登录页关键选择器的规则块，用于比对当前工程与原版编译产物。

用法：python tools/probe-login-css.py <wxss路径> [...]
"""
import io
import re
import sys

KEYS = [
    'page', '.page', '.topbar', '.brand', '.buddy', '.content', '.remember',
    '.wordmark', '.wm', '.pill', '.up-btn', '.lpink', '.lyellow',
]


def read(p):
    return io.open(p, encoding='utf-8', newline='\n').read()


def dump(path):
    s = read(path)
    print('=' * 78)
    print(path)
    print('=' * 78)
    # 去掉注释，避免注释里的选择器干扰
    s2 = re.sub(r'/\*.*?\*/', '', s, flags=re.S)
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', s2):
        sel = ' '.join(m.group(1).split())
        body = ' '.join(m.group(2).split())
        if not sel:
            continue
        hit = any(k in sel for k in KEYS)
        if not hit:
            continue
        print('  %-46s { %s }' % (sel[:44], body[:260]))
    print()


for p in sys.argv[1:]:
    try:
        dump(p)
    except Exception as e:
        print('!! %s -> %s' % (p, e))
