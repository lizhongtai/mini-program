"""临时诊断：完整打印登录页 wxss 中指定选择器的完整声明（含超长 transition）。"""
import io
import re
import sys

path = sys.argv[1]
want = sys.argv[2:]
s = io.open(path, encoding='utf-8', newline='\n').read()
s2 = re.sub(r'/\*.*?\*/', '', s, flags=re.S)
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', s2):
    sel = ' '.join(m.group(1).split())
    body = ' '.join(m.group(2).split())
    for w in want:
        if sel == w or sel.startswith(w + ',') or (',' + w + ',') in (',' + sel + ','):
            print('【%s】' % sel)
            for d in body.split(';'):
                if d.strip():
                    print('    %s' % d.strip())
            print()
            break
