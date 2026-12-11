"""生成「改动前 vs 改动后」登录页配色对比预览。

改动前 = #f7c74a（黄） + #6c5ce7（蓝紫）
改动后 = #fff300（黄） + #6A0DAD（深紫）

产出：tools/.preview-login-compare.html
"""
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGIN_WXSS = os.path.join(ROOT, 'pages/auth/login/login.wxss')
MOOD_WXSS = os.path.join(ROOT, 'components/mood-buddy/mood-buddy.wxss')
OUT = os.path.join(ROOT, 'tools/.preview-login-compare.html')


def read(p):
    return io.open(p, encoding='utf-8', newline='\n').read()


def rpx2px(css):
    return re.sub(r'([\d.]+)rpx', lambda m: '%.2fpx' % (float(m.group(1)) * 0.5), css)


def page_to_body(css):
    return re.sub(r'(^|[}\s])page\s*\{', lambda m: m.group(1) + 'body{', css)


login_css = rpx2px(read(LOGIN_WXSS))
mood_css = rpx2px(read(MOOD_WXSS))

# 还原「改动前」配色
OLD_LOGIN = login_css.replace('#fff300', '#f7c74a')
OLD_MOOD = mood_css.replace('#6A0DAD', '#6c5ce7').replace('#5C168F', '#5a48d6')


def page_html():
    return """<div class="page">
    <div class="topbar topbar--on">
      <div class="wordmark wordmark--sm">
        <span class="wm wm--solid">G</span><span class="wm wm--line">L</span>
        <span class="wm wm--solid">T</span><span class="wm wm--line">T</span>
        <span class="wm wm--solid">T</span><i class="wm__dot"></i>
      </div>
    </div>
    <div class="buddy buddy--final">
      <div class="mood">
        <div class="mood__blob mood__blob--a"></div>
        <div class="mood__blob mood__blob--b"></div>
        <div class="mood__blob mood__blob--c"></div>
        <div class="mood__face">
          <div class="mood__brow mood__brow--l"></div>
          <div class="mood__brow mood__brow--r"></div>
          <div class="mood__eye mood__eye--l"><div class="mood__pupil"></div></div>
          <div class="mood__eye mood__eye--r"><div class="mood__pupil"></div></div>
          <div class="mood__mouth mood__mouth--smile"></div>
        </div>
      </div>
    </div>
    <div class="content content--on">
      <div class="stagger stagger--1 content__title">HELLO!</div>
      <div class="stagger stagger--2 content__sub">How are you feeling today?</div>
      <div class="pill pill--input"><div class="up-input">手机号 / 昵称</div></div>
      <div class="pill pill--input pill--pwd"><div class="pwd-input">请输入密码</div></div>
      <div class="remember"><div class="remember__box remember__box--on"><span class="remember__tick">✓</span></div><span class="remember__text">记住密码</span></div>
      <div class="pill--btn"><button class="up-btn lpink">登录</button></div>
      <div class="pill--btn"><button class="up-btn lyellow">微信一键登录</button></div>
      <div class="pill pill--demo">
        <span class="pill__demo-item">老师演示</span><span class="pill__demo-dot">·</span>
        <span class="pill__demo-item">学生演示</span><span class="pill__demo-dot">·</span>
        <span class="pill__demo-item">家长演示</span>
      </div>
    </div>
  </div>"""


HTML = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
html,body{margin:0;padding:0;background:#20242c;
  font-family:"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{display:flex;gap:24px;padding:20px}
.col{flex:1}
.cap{color:#e8e4da;font-size:14px;font-weight:700;margin-bottom:8px;text-align:center}
.phone{width:392px;height:844px;overflow:hidden;position:relative;
  --status-bar-height:40px;
  font-family:"PingFang SC","Microsoft YaHei",sans-serif}
</style>
<style>
%(old_login)s
</style>
<style>
%(old_mood)s
</style>
<style>
/* ── 右侧「改动后」覆盖 ── */
.after .page{background-color:#fff300 !important}
.after .topbar{background-color:#fff300 !important}
.after .mood,.after .mood::before{background-color:#6A0DAD !important}
.after .mood--closeup,.after .mood--closeup::before{background-color:#5C168F !important}
</style>
</head>
<body>
<div class="wrap">
  <div class="col">
    <div class="cap">改动前 · 黄 #f7c74a / 蓝紫 #6c5ce7</div>
    <div class="phone before">%(page)s</div>
  </div>
  <div class="col">
    <div class="cap">改动后 · 黄 #fff300 / 深紫 #6A0DAD</div>
    <div class="phone after">%(page)s</div>
  </div>
</div>
</body></html>
""" % {
    'old_login': OLD_LOGIN,
    'old_mood': OLD_MOOD,
    'page': page_html(),
}

io.open(OUT, 'w', encoding='utf-8', newline='\n').write(HTML)
print('生成 %s' % OUT)
