// 全局角色（老师/学生/家长），登录成功后写入，首页/作业/我的按角色渲染分支
function getRole() {
  try { return wx.getStorageSync('mochi_role') || 'teacher' } catch (e) { return 'teacher' }
}
function setRole(r) {
  try { wx.setStorageSync('mochi_role', r) } catch (e) {}
  const app = getApp(); if (app) app.globalData.role = r
}

/**
 * 从 /api/auth/me 响应推导页面角色（与登录页 roleOf 同口径）。
 * 用途：首页以服务端角色为准——本地缓存的 mochi_role 可能是上次登录残留
 * （跨账号登录 / 「身份预览」没切回来），会直接导致首页端别显示错误。
 */
function roleFromMe(me) {
  const roles = (me && me.roles) || []
  const has = (x) => roles.some((r) => String(r || '').toUpperCase() === x)
  if (has('TEACHER')) return 'teacher'
  if (has('PARENT')) return 'parent'
  if (has('STUDENT')) return 'student'
  const ut = me && me.userType
  if (ut === 3) return 'teacher'
  if (ut === 4) return 'student'
  if (ut === 5) return 'parent'
  return ''
}

module.exports = { getRole, setRole, roleFromMe }
