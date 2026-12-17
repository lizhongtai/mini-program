// 全局角色（老师/学生/家长），登录成功后写入，首页/作业/我的按角色渲染分支
const { auth } = require('./api')
const { resetAuthState } = require('./request')
const badge = require('./badge')

const ACTIVE_CHILD_KEY = 'sk_active_child_id'

function getRole() {
  try { return wx.getStorageSync('mochi_role') || 'student' } catch (e) { return 'student' }
}
function setRole(r) {
  try { wx.setStorageSync('mochi_role', r) } catch (e) {}
  try {
    const app = getApp()
    if (app && app.globalData) app.globalData.role = r
  } catch (e) {}
}

/** 获取当前所属机构 ID（优先内存，回退 user_info 本地存储） */
function getCurrentTenantId() {
  try {
    const app = getApp()
    if (app && app.globalData && app.globalData.tenantId) {
      return Number(app.globalData.tenantId) || 0
    }
    const u = wx.getStorageSync('user_info') || {}
    return Number(u.tenantId) || 0
  } catch (e) { return 0 }
}

/** 获取家长当前选中的孩子 ID（优先内存，回退本地存储） */
function getActiveChildId() {
  try {
    const app = getApp()
    if (app && app.globalData && app.globalData.activeChildId) {
      return Number(app.globalData.activeChildId) || 0
    }
    const v = wx.getStorageSync(ACTIVE_CHILD_KEY)
    const num = Number(v) || 0
    if (num && app && app.globalData) app.globalData.activeChildId = num
    return num
  } catch (e) { return 0 }
}

/** 写入家长当前选中的孩子 ID（同步内存与本地存储） */
function setActiveChildId(id) {
  const num = Number(id) || 0
  try {
    if (num) wx.setStorageSync(ACTIVE_CHILD_KEY, num)
    else wx.removeStorageSync(ACTIVE_CHILD_KEY)
  } catch (e) {}
  try {
    const app = getApp()
    if (app && app.globalData) app.globalData.activeChildId = num
  } catch (e) {}
}

function clearActiveChildId() {
  setActiveChildId(0)
}

/**
 * 从 /api/auth/me 或 LoginResultDto 推导页面角色（与登录页 roleOf 同口径）。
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

/**
 * 切换所属机构并落盘新会话：
 *   1. 调用 /api/auth/switch-tenant 获取新 LoginResultDto
 *   2. 清理旧机构缓存（badge、sk_active_child_id、sk_weather_cache_v3）
 *   3. 写入 access_token、refresh_token、user_info、mochi_role，并同步 getApp().globalData
 */
async function switchTenantAndApply(tenantId) {
  const tid = Number(tenantId)
  if (!tid) throw new Error('请选择有效的机构')
  const res = await auth.switchTenant(tid)
  const d = (res && (res.accessToken || res.userType || res.roles)) ? res : ((res && res.data) || {})
  const at = d.accessToken || d.access_token || d.token
  const rt = d.refreshToken || d.refresh_token
  if (!at) throw new Error('切换机构失败，未返回有效令牌')

  const nextRole = roleFromMe(d) || getRole() || 'student'
  let prevUser = {}
  try { prevUser = wx.getStorageSync('user_info') || {} } catch (e) {}

  try {
    badge.clear()
    clearActiveChildId()
    wx.removeStorageSync('sk_weather_cache_v3')
  } catch (e) {}

  wx.setStorageSync('access_token', at)
  if (rt) wx.setStorageSync('refresh_token', rt)

  const resolvedTenantId = d.tenantId != null ? Number(d.tenantId) : tid
  const nextUser = {
    userId: d.userId != null ? d.userId : (d.id != null ? d.id : (prevUser.userId || 0)),
    tenantId: resolvedTenantId,
    phone: d.phone || prevUser.phone || '',
    userType: d.userType != null ? d.userType : 0,
    teacherId: d.teacherId != null ? d.teacherId : 0,
    studentId: d.studentId != null ? d.studentId : 0,
    nickname: d.nickname || prevUser.nickname || '',
    avatarUrl: d.avatarUrl != null ? d.avatarUrl : (prevUser.avatarUrl || ''),
    roles: Array.isArray(d.roles) ? d.roles : []
  }
  wx.setStorageSync('user_info', nextUser)
  setRole(nextRole)

  try {
    const app = getApp()
    if (app && app.globalData) {
      app.globalData.role = nextRole
      app.globalData.activeChildId = 0
      app.globalData.authed = true
      app.globalData.tenantId = resolvedTenantId
    }
  } catch (e) {}

  resetAuthState()
  return { role: nextRole, session: nextUser }
}

module.exports = {
  getRole,
  setRole,
  roleFromMe,
  getCurrentTenantId,
  getActiveChildId,
  setActiveChildId,
  clearActiveChildId,
  switchTenantAndApply
}
