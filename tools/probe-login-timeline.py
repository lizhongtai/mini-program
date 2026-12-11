"""临时诊断：抽取登录页 wxss 中与 topbar / brand / buddy / settled 相关的全部规则（含末尾覆盖块）。"""
import io
import re
import sys

KEYS = ['topbar', 'brand', 'buddy', 'settled', 'content--warm', 'content--on', '.page', 'page{']


def dump(path):
    s = io.open(path, encoding='utf-8', newline='\n').read()
    print('=' * 78)
    print(path)
    print('=' * 78)
    # 保留行号信息
    s2 = re.sub(r'/\*.*?\*/', '', s, flags=re.S)
    for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', s2):
        sel = ' '.join(m.group(1).split())
        body = ' '.join(m.group(2).split())
        if not sel:
            continue
        if any(k in sel for k in KEYS):
            line = s2[:m.start()].count('\n') + 1
            print('  L%-5d %-34s { %s }' % (line, sel[:32], body[:300]))
    print()


for p in sys.argv[1:]:
    try:
        dump(p)
    except Exception as e:
        print('!! %s -> %s' % (p, e))
