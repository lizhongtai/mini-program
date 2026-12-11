/**
 * 导航栏几何：读取微信右上角胶囊的真实位置，注入 CSS 变量，
 * 让页面标题与「分享 / 关闭」按钮保持水平居中对齐。
 *
 * 用法：
 *   const nav = navData()          // 在 onLoad 里 setData({ navStyle: nav.style })
 *   <view class="hero" style="{{navStyle}}">
 *     <view class="h-row"><text class="el-h2">我的课表</text></view>
 *   </view>
 *
 * 之所以不用 getMenuButtonBoundingClientRect 直接算 padding：
 * 状态栏高度机型差异大（iOS 44/47px，安卓 24~40px），
 * 实测「胶囊垂直中心」比「状态栏高度 + 固定值」在各机型都稳定。
 */

function _winInfo() {
  return wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
}

function statusBarHeight() {
  try {
    const s = _winInfo()
    return s.statusBarHeight || 24
  } catch (e) {
    return 24
  }
}

/** 胶囊几何（px） */
function capsuleRect() {
  try {
    const r = wx.getMenuButtonBoundingClientRect()
    if (r && r.top) {
      return { top: r.top, height: r.height, right: r.right, width: r.width }
    }
  } catch (e) { /* 老基础库降级 */ }
  const sbh = statusBarHeight()
  return { top: sbh + 7, height: 32, right: 375 - 7, width: 87 }
}

/** 底部安全区高度（px）→ rpx */
function safeBottom() {
  try {
    const s = _winInfo()
    const safe = s.safeArea
    const h = s.screenHeight - (safe ? safe.bottom : s.screenHeight)
    return Math.max(0, h || 0)
  } catch (e) {
    return 0
  }
}

/**
 * 生成导航样式串。
 * 返回 { style, padTop, navH, capTop, capH }（后四项单位 px，便于调试）
 */
function navData() {
  const cap = capsuleRect()
  // 导航区起点 = 胶囊顶部（标题行从这里开始）
  // 导航行高度 = 胶囊高度，配合 align-items:center，
  // 标题的垂直中心即胶囊垂直中心 → 与「分享/关闭」水平对齐
  const navH = cap.height
  // hero 的 padding-top = 胶囊顶部（px→rpx）
  const padTop = Math.round(cap.top * 2)
  return {
    style: 'padding-top:' + padTop + 'rpx',
    padTop: padTop,
    navH: Math.round(navH * 2),
    capTop: cap.top,
    capH: cap.height
  }
}

module.exports = { statusBarHeight, capsuleRect, safeBottom, navData }