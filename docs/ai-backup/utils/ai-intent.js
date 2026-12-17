/**
 * AI 待办卡「去处理」的跨页交接
 * ════════════════════════════════════════════════════════════════════
 *
 * 【为什么需要这个模块】
 *   tab 页只能用 wx.switchTab 进入，而它在协议上**不接受 query**；
 *   加上 tab 页之间是「切实例」不是「重挂」，onLoad 根本不会再跑一次。
 *   于是 AI 卡片上解析出来的日期、筛选条件，走 URL 是送不过去的 ——
 *   用户点「去处理」只看到页面换了，参数全丢，等于白点。
 *
 * 【解法】
 *   跳转前把交接包放进 App.globalData（写一次），目标页 onShow 里取走（读后即清）。
 *   取走即清是硬要求：不清的话，用户下次正常切到这一页还会再弹一次「AI 带来了…」，
 *   像是系统坏了。
 *
 * 【为什么要带 page】
 *   交接包只给**它原本指向的那一页**读。别的页面 takeFor 拿不到，
 *   免得课表的交接被作业页抢去、弹出对不上号的提示。
 *
 * 【为什么要过期】
 *   跳转可能被用户中途取消，那份参数就成了无主物。留着只会等到下一次
 *   进同一个 tab 页时诈尸。60 秒内没人认就作废。
 */

/** 交接包有效期：超过这个时间还没人认，就当用户没再打算去办 */
const TTL_MS = 60 * 1000

/** 放进全局：page 是这次跳转的目的地，intent 是卡片上已知的信息 */
function set(page, intent) {
  const app = getApp()
  if (!app || !app.globalData) return
  // 不是对象就当没有：Object.assign 会把字符串按字符拆开，交接包就成了一片乱码键
  const src = intent && typeof intent === 'object' ? intent : {}
  app.globalData.aiIntent = Object.assign({}, src, { page: page, at: Date.now() })
}

/**
 * 目标页取走属于自己的交接包（一次性）。
 * 不是给自己的、或已经过期的，一律返回 null 且**不删**别人的那份。
 * @param {string} page 本页路由，如 /pages/schedule/schedule
 */
function takeFor(page) {
  const app = getApp()
  const gd = (app && app.globalData) || {}
  const it = gd.aiIntent
  if (!it || it.page !== page) return null

  gd.aiIntent = null
  if (!it.at || Date.now() - it.at > TTL_MS) return null
  return it
}

/** 这一页是不是这份交接的收件人（用来判「还有没人认领的包」） */
function forPage(page) {
  const app = getApp()
  const it = ((app && app.globalData) || {}).aiIntent
  return !!it && it.page === page
}

/** 提示文案：只念后端确实给出来的那几项，说不清的宁可不说 */
function describe(intent) {
  if (!intent) return ''
  const fields = intent.fields || {}
  const bits = Object.keys(fields).map((k) => fields[k]).filter(Boolean).slice(0, 3)
  if (intent.from) {
    bits.push(intent.to && intent.to !== intent.from ? intent.from + ' ~ ' + intent.to : intent.from)
  }
  return bits.join(' · ')
}

/**
 * 目标页 onShow 里一行接住交接包：先让页面自己处理，页面没处理干净才替它出声。
 *
 * 【为什么要替它出声】
 *   卡片上写着的「下周三 18:00」如果跳过去没人念，用户看到的还是「页面换了个壳」，
 *   又回到「点去处理什么也没发生」。
 * 【为什么收在公共层而不是每页自己写】
 *   落地页有八个，靠自觉必然漏；提示写在这里，页面只写自己那份定位/预填。
 * 【handle 返回 true 表示「我已经用看得见的方式接手了」】
 *   表单已经替用户填好了，就不再叠一句 toast —— 谁做了事谁说话，一个动作只出声一次。
 *
 * @param {string} page 本页路由，如 /pages/schedule/schedule
 * @param {(intent: object) => boolean} [handle] 页面自己的定位/预填
 * @returns {object|null} 取到的交接包；不属于本页/已过期返回 null
 */
function greet(page, handle) {
  const it = takeFor(page)
  if (!it) return null

  let acted = false
  if (typeof handle === 'function') {
    // 页面处理炸了也不能不出声：兜底那句至少告诉用户「信息带到了」
    try { acted = handle(it) === true } catch (e) { acted = false }
  }
  if (!acted) {
    const text = describe(it)
    wx.showToast({
      title: text ? 'AI 带来了：' + text : 'AI 把你带到了这里',
      icon: 'none',
      duration: 2200
    })
  }
  return it
}

module.exports = { set, takeFor, forPage, describe, greet, TTL_MS }
