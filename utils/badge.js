/**
 * 底部导航栏角标（badge）共享状态
 * ════════════════════════════════════════════════════════════════════
 *
 * 【为什么需要这个模块】
 *   自定义 tab-bar 组件是**每个 tab 页各有一份实例**的
 *   （框架在每个 tab 页的渲染树里各放一个 custom-tab-bar）。
 *   若把角标只存在组件实例的 data 里：
 *     · 在「今日」页 onShow 调 setBadge(2, 5) → 只有「今日」页那个实例有值
 *     · 切到「课表」页 → 该页的实例 badges 为空 → **角标消失**
 *   这正是「点今日有角标、点课表就没了」的根因。
 *
 * 【解法】
 *   把角标数存到**全局共享**（App.globalData + Storage 持久化），
 *   任何页面读到的都是同一份；再由每个 tab 页 onShow 时把共享值
 *   推给自己的 tab-bar 实例，使角标**常驻显示**。
 *
 * 【数据流】
 *   业务页拿到真实待办数 → badge.set(2, n)         写入共享态
 *                        → badge.apply(this)        推给本页 tab-bar 实例
 *   任一 tab 页 onShow    → badge.apply(this)        从共享态回填本页实例
 *
 * 【为什么用 Storage 兜底】
 *   App.globalData 在冷启动时为空，但角标数来自后端接口，
 *   冷启动首个 tab 页 onShow 会重新拉数据覆盖；
 *   Storage 只是防止「切页瞬间闪一下空徽标」，不是权威来源。
 */
const KEY = 'sk-tab-badges'

/** 角标下标 → tab 项（与 custom-tab-bar 的 list 顺序一致） */
const SLOT = { HOMEWORK: 2, NOTICE: 3 }

/** 从 Storage 读取上次已知值（结构 { 2: n, 3: n }） */
function read() {
  try {
    const v = wx.getStorageSync(KEY)
    return v && typeof v === 'object' ? v : {}
  } catch (e) {
    return {}
  }
}

/** 写入 Storage（失败静默 —— 角标不是关键数据） */
function persist(map) {
  try {
    wx.setStorageSync(KEY, map)
  } catch (e) {}
}

/** 当前共享角标值（浅拷贝，防外部误改） */
function all() {
  const app = getApp()
  const gd = (app && app.globalData) || {}
  if (!gd.tabBadges) gd.tabBadges = read()
  return Object.assign({}, gd.tabBadges)
}

/**
 * 写入某个槽位的角标数。
 * @param {number} slot 槽位下标（2=作业 3=通知）
 * @param {number} n 数量，<=0 视为清除
 */
function set(slot, n) {
  const app = getApp()
  const gd = (app && app.globalData) || {}
  if (!gd.tabBadges) gd.tabBadges = read()
  const map = gd.tabBadges
  const v = Number(n) || 0
  if (v > 0) map[slot] = v > 99 ? 99 : v
  else delete map[slot]
  persist(map)
}

/**
 * 把共享角标值推给指定页面的 tab-bar 实例。
 * 页面的 onShow 里调用，使角标在**每个** tab 页都常驻。
 * @param {object} page 页面实例
 */
function apply(page) {
  const tb = page && typeof page.getTabBar === 'function' && page.getTabBar()
  if (!tb) return
  const map = all()
  // 只同步数量，不动 selected —— selected 由各页 sk.syncTab(this, i) 负责
  const cur = tb.data && tb.data.badges ? tb.data.badges : {}
  let changed = false
  const next = {}
  Object.keys(map).forEach((k) => { next[k] = map[k] })
  Object.keys(next).forEach((k) => {
    if (cur[k] !== next[k]) changed = true
  })
  if (Object.keys(cur).length !== Object.keys(next).length) changed = true
  if (changed) tb.setData({ badges: next })
}

/** 清空全部角标（退出登录时用） */
function clear() {
  const app = getApp()
  const gd = (app && app.globalData) || {}
  gd.tabBadges = {}
  persist({})
}

module.exports = { SLOT, set, all, apply, clear, read }
