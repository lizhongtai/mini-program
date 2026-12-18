/**
 * 微信小程序「服务通知」订阅消息授权工具
 * - 严格在用户点击手势内同步触发 wx.requestSubscribeMessage
 * - 自动去重并按微信单次最多 3 个模板的限制拆分
 * - 优先使用后端 /api/notification/subscriptions 下发的真实 weChatTemplateId，内置默认映射兜底
 */

const CACHE_KEY = 'sk_wx_sub_tpl_map'

const DEFAULT_TEMPLATES = {
  SCHEDULE_REMINDER: 'tX97UDM70Wq5_WwgJJ7364s24yinYmGviCUkgthzu6w',
  SCHEDULE_CHANGED: 'tX97UDM70Wq5_WwgJJ7364s24yinYmGviCUkgthzu6w',
  SCHEDULE_OVERTIME: 'tX97UDM70Wq5_WwgJJ7364s24yinYmGviCUkgthzu6w',
  HOMEWORK_ASSIGNED: '73I4OZl3tv1E1dbf8kZcd1a6vgjhubxt8eAIbnG9KQs',
  HOMEWORK_REVIEWED: 'oe6iAU1PUIXqHOz7bdLWdQdQStZCVm07cvGXSjsFj_A',
  ATTENDANCE_RESULT: 'J-l5pLlEBHUcOfnJMuoGZpSnT2k1OZ_IlRUauPq7Qk0'
}

function getTemplateMap() {
  try {
    const cached = wx.getStorageSync(CACHE_KEY)
    if (cached && typeof cached === 'object') {
      return Object.assign({}, DEFAULT_TEMPLATES, cached)
    }
  } catch (e) {}
  return Object.assign({}, DEFAULT_TEMPLATES)
}

function cacheFromSubscriptions(list) {
  if (!Array.isArray(list) || !list.length) return
  const map = getTemplateMap()
  let changed = false
  list.forEach((item) => {
    const code = item && (item.templateCode || item.code)
    const tid = item && item.weChatTemplateId
    if (code && tid && map[code] !== tid) {
      map[code] = String(tid).trim()
      changed = true
    }
  })
  if (changed) {
    try { wx.setStorageSync(CACHE_KEY, map) } catch (e) {}
  }
}

function resolveUniqueIds(codes, extraList) {
  const map = getTemplateMap()
  if (Array.isArray(extraList)) {
    extraList.forEach((s) => {
      if (s && s.code && s.wxTplId) map[s.code] = s.wxTplId
    })
  }
  const seen = {}
  const ids = []
  ;(codes || []).forEach((code) => {
    const tid = map[code]
    if (tid && !seen[tid]) {
      seen[tid] = true
      ids.push(tid)
    }
  })
  return ids
}

function requestBatch(tmplIds) {
  return new Promise((resolve) => {
    if (!tmplIds || !tmplIds.length || typeof wx.requestSubscribeMessage !== 'function') {
      resolve({})
      return
    }
    wx.requestSubscribeMessage({
      tmplIds: tmplIds.slice(0, 3),
      success(res) { resolve(res || {}) },
      fail() { resolve({}) }
    })
  })
}

/**
 * 按业务模板码数组拉起微信订阅授权（自动处理 >3 个模板的分批手势）
 */
async function requestForCodes(codes, extraList) {
  const allIds = resolveUniqueIds(codes, extraList)
  if (!allIds.length) return {}

  // 第一批（最多 3 个）：直接在当前点击手势同步触发
  const firstRes = await requestBatch(allIds.slice(0, 3))
  if (allIds.length <= 3) return firstRes

  // 若超过 3 个，用弹窗按钮承接下一次点击手势，授权剩余模板
  const rest = allIds.slice(3)
  const confirmed = await new Promise((resolve) => {
    wx.showModal({
      title: '完成最后一项授权',
      content: '微信单次最多同时授权 3 项，点击「继续授权」即可开启剩余的签到/请假服务通知。',
      confirmText: '继续授权',
      cancelText: '稍后再说',
      success(r) { resolve(!!(r && r.confirm)) },
      fail() { resolve(false) }
    })
  })
  if (!confirmed) return firstRes

  const secondRes = await requestBatch(rest)
  return Object.assign({}, firstRes, secondRes)
}

/**
 * 静默补充配额（在高频按钮点击时同步调用；用户若勾选过「总是保持以上选择」，会自动 +1 次额度不打扰）
 */
function ping(codes) {
  const ids = resolveUniqueIds(codes).slice(0, 3)
  if (!ids.length || typeof wx.requestSubscribeMessage !== 'function') return
  try {
    wx.requestSubscribeMessage({ tmplIds: ids })
  } catch (e) {}
}

module.exports = {
  DEFAULT_TEMPLATES,
  cacheFromSubscriptions,
  resolveUniqueIds,
  requestForCodes,
  ping
}
