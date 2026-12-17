/**
 * 单壳多 Tab 路由器（方案 A：零闪白 / 零闪黑）
 * ════════════════════════════════════════════════════════════════════
 * 5 个底部 Tab（今日 / 课表 / 作业 / 通知 / 我）全部托管在单一宿主页
 * `/pages/home/home` 内，切换 Tab 时不再调用 `wx.switchTab`，也不再销毁
 * 或切换 WebView：
 *   · 深色模式切 Tab 0% 闪白（无新 WebView 的白色 backgroundColorContent）
 *   · 浅色模式切 Tab 0% 闪黑
 *   · 液态玻璃底部导航栏常驻同一宿主，滑动透镜与形态变形图标全程零重绘
 */

const TAB_PATHS = [
  '/pages/home/home',
  '/pages/schedule/schedule',
  '/pages/homework/homework',
  '/pages/notice/notice',
  '/pages/mine/mine'
]

const PATH_TO_IDX = {
  '/pages/home/home': 0,
  'pages/home/home': 0,
  '/pages/schedule/schedule': 1,
  'pages/schedule/schedule': 1,
  '/pages/homework/homework': 2,
  'pages/homework/homework': 2,
  '/pages/notice/notice': 3,
  'pages/notice/notice': 3,
  '/pages/mine/mine': 4,
  'pages/mine/mine': 4
}

/** 将路径或下标归一化为 0~4 的合法 Tab 下标，不匹配返回 -1 */
function indexOf(target) {
  if (typeof target === 'number' && target >= 0 && target < TAB_PATHS.length) {
    return target
  }
  const clean = String(target || '').split('?')[0].trim()
  if (Object.prototype.hasOwnProperty.call(PATH_TO_IDX, clean)) {
    return PATH_TO_IDX[clean]
  }
  return -1
}

/** 在当前页面栈中查找宿主壳页（pages/home/home） */
function findShell() {
  try {
    const stack = getCurrentPages() || []
    for (let i = stack.length - 1; i >= 0; i--) {
      const p = stack[i]
      if (p && (p.route === 'pages/home/home' || p.__route__ === 'pages/home/home')) {
        return { page: p, stackIndex: i, stackLength: stack.length }
      }
    }
  } catch (e) {}
  return null
}

/** 供各 Tab 子组件和 utils/badge.js 获取常驻液态玻璃导航栏实例 */
function getTabBar() {
  const found = findShell()
  if (found && found.page && typeof found.page.getTabBar === 'function') {
    return found.page.getTabBar()
  }
  return null
}

/**
 * 切换到指定 Tab（支持传路径如 '/pages/schedule/schedule' 或下标 0~4）
 * · 若当前就在宿主壳页：直接原地平滑切 Tab，零闪屏
 * · 若当前在二级页（如扫码、AI 助手、学员列表等）：标记目标 Tab 并 navigateBack 返回宿主
 * · 若页面栈里没有宿主（如扫码冷启动直达二级页）：reLaunch 进宿主并直落目标 Tab
 */
function go(target) {
  const idx = indexOf(target)
  const safeIdx = idx >= 0 ? idx : 0
  const found = findShell()

  if (found && found.page) {
    const delta = found.stackLength - 1 - found.stackIndex
    if (delta === 0) {
      if (typeof found.page.switchTabTo === 'function') {
        found.page.switchTabTo(safeIdx, { animate: true })
      }
      return
    }
    if (typeof found.page.setPendingTab === 'function') {
      found.page.setPendingTab(safeIdx)
    }
    wx.navigateBack({
      delta,
      fail: () => {
        wx.reLaunch({ url: '/pages/home/home?tab=' + safeIdx })
      }
    })
    return
  }

  wx.reLaunch({ url: '/pages/home/home?tab=' + safeIdx })
}

module.exports = {
  TAB_PATHS,
  indexOf,
  findShell,
  getTabBar,
  go
}
