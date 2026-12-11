"""生成登录页配色预览（浅色档）—— 用 Chromium headless 截图核验。

产出：tools/.preview-login.html
"""
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGIN_WXSS = os.path.join(ROOT, 'pages/auth/login/login.wxss')
MOOD_WXSS = os.path.join(ROOT, 'components/mood-buddy/mood-buddy.wxss')
OUT = os.path.join(ROOT, 'tools/.preview-login.html')


def read(p):
    return io.open(p, encoding='utf-8', newline='\n').read()


def page_to_body(css):
    """WXSS 的 page{} → HTML 的 body{}（锚定正则要覆盖有缩进的）"""
    return re.sub(r'(^|[}\s])page\s*\{', lambda m: m.group(1) + 'body{', css)


login_css = read(LOGIN_WXSS)
mood_css = read(MOOD_WXSS)

# mood-buddy 的 rpx → px（本工程按 392 设计宽，1rpx ≈ 0.5229px 取 0.5）
def rpx2px(css):
    def rep(m):
        v = float(m.group(1))
        return '%.2fpx' % (v * 0.5)
    return re.sub(r'([\d.]+)rpx', rep, css)


mood_css_px = rpx2px(mood_css)
login_css_px = rpx2px(login_css)

HTML = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
html,body{margin:0;padding:0}
body{width:392px;height:844px;overflow:hidden;position:relative;
  font-family:"PingFang SC","Microsoft YaHei",sans-serif;
  /* 小程序里由 login.js 以内联 style 注入到 .page 上 */
  --status-bar-height:40px}
</style>
<style>
%(login)s
</style>
<style>
%(mood)s
</style>
</head>
<body>
  <div class="page">
    <div class="topbar topbar--on">
      <div class="wordmark wordmark--sm">
        <span class="wm wm--solid">G</span><span class="wm wm--line">L</span>
        <span class="wm wm--solid">T</span><span class="wm wm--line">T</span>
        <span class="wm wm--solid">T</span><i class="wm__dot"></i>
      </div>
    </div>

    <div class="buddy buddy--final">
      <div class="mood">
        <div class="mood__texture"></div>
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
        <div class="mood__arc"></div>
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
      <div class="stagger stagger--3 content__tip">密码统一为 TeacherHub@2026 · 管理端账号请使用管理后台</div>
    </div>
  </div>
</body></html>
""" % {'login': login_css_px, 'mood': mood_css_px}

io.open(OUT, 'w', encoding='utf-8', newline='\n').write(HTML)
print('生成 %s (%d 字节)' % (OUT, len(HTML)))
