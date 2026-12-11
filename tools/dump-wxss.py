"""临时诊断：完整 dump 登录页 wxss，把超长行（内联字体/base64）折叠显示。"""
import io
import re
import sys

path = sys.argv[1]
s = io.open(path, encoding='utf-8', newline='\n').read()
lines = s.split('\n')
for i, l in enumerate(lines, 1):
    out = l
    if len(out) > 240:
        out = out[:120] + ' …[折叠 %d 字符]… ' % (len(out) - 240) + out[-100:]
    print('%3d| %s' % (i, out))
