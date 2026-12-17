/**
 * 单壳多 Tab 宿主页（pages/home/home）
 * ════════════════════════════════════════════════════════════════════
 * 托管全部 5 个底部 Tab（今日 / 课表 / 作业 / 通知 / 我）与常驻液态玻璃导航栏：
 *   · 切 Tab 时只切换组件可见性，不触发 wx.switchTab、不重建 WebView
 *   · 深色模式与浅色模式切 Tab 均 100% 零闪屏
 *   · 首次访问懒挂载、后续保活状态，并独立记忆每个 Tab 的滚动位置
 *   · 完整透传 onShow / onHide / onPullDownRefresh / onReachBottom / onPageScroll
 */
const sk = require('../../utils/sk')
const badge = require('../../utils/badge')

const TAB_COUNT = 5

Page({
  data: {
    _skBg: '',
    activeTab: 0,
    visited: [true, false, false, false, false],
    lockScroll: false
  },

  onLoad(options) {
    sk.syncBg(this)
    this._scrollTops = [0, 0, 0, 0, 0]
    this._pendingTab = null
    this._firstShown = false

    const rawTab = options && options.tab != null ? Number(options.tab) : 0
    const initTab = rawTab >= 0 && rawTab < TAB_COUNT ? rawTab : 0
    if (initTab !== 0) {
      const visited = [false, false, false, false, false]
      visited[initTab] = true
      this.setData({ activeTab: initTab, visited })
    }
  },

  onShow() {
    sk.syncBg(this)

    // 从二级页通过 tabNav.go() 返回并携带待切目标 Tab
    if (this._pendingTab !== null) {
      const target = this._pendingTab
      this._pendingTab = null
      this.switchTabTo(target, { animate: true, forceShow: true })
      return
    }

    const idx = this.data.activeTab
    const tb = this.getTabBar()
    if (tb && typeof tb.syncActive === 'function') {
      tb.syncActive(idx, false)
    }
    badge.apply(this)
    this._invokeTabShow(idx)
  },

  onHide() {
    const comp = this.getActiveTabComp()
    if (comp && typeof comp.onTabHide === 'function') {
      comp.onTabHide()
    }
  },

  onUnload() {
    if (typeof this._skBgSub === 'function') {
      this._skBgSub()
      this._skBgSub = null
    }
  },

  onPullDownRefresh() {
    const comp = this.getActiveTabComp()
    if (comp && typeof comp.onTabPullDownRefresh === 'function') {
      comp.onTabPullDownRefresh()
    } else {
      wx.stopPullDownRefresh()
    }
  },

  onReachBottom() {
    const comp = this.getActiveTabComp()
    if (comp && typeof comp.onTabReachBottom === 'function') {
      comp.onTabReachBottom()
    }
  },

  onPageScroll(e) {
    const idx = this.data.activeTab
    if (this._scrollTops) {
      this._scrollTops[idx] = (e && e.scrollTop) || 0
    }
    const comp = this.getActiveTabComp()
    if (comp && typeof comp.onTabPageScroll === 'function') {
      comp.onTabPageScroll(e)
    }
  },

  /** 供各子 Tab 组件与 utils/badge.js 统一获取常驻液态玻璃导航栏实例 */
  getTabBar() {
    return this.selectComponent('#skTabBar')
  },

  getActiveTabComp() {
    return this.selectComponent('#tab-' + this.data.activeTab)
  },

  /** 从二级页返回时由 tabNav.go() 预约目标 Tab */
  setPendingTab(idx) {
    const n = Number(idx)
    if (n >= 0 && n < TAB_COUNT) {
      this._pendingTab = n
    }
  },

  /** 子 Tab 弹层开关同步给宿主 <page-meta> 锁滚动 */
  onLockScroll(e) {
    const locked = !!(e && e.detail && e.detail.locked)
    if (locked !== this.data.lockScroll) {
      this.setData({ lockScroll: locked })
    }
  },

  /** 液态玻璃底栏点击事件 */
  onTabBarChange(e) {
    const idx = e && e.detail ? Number(e.detail.index) : 0
    this.switchTabTo(idx, { animate: true })
  },

  /** 原地切换 Tab（零 WebView 销毁 / 零闪屏） */
  switchTabTo(idx, opts) {
    const target = Number(idx)
    if (!(target >= 0 && target < TAB_COUNT)) return
    const o = opts || {}
    const prev = this.data.activeTab

    if (target === prev && !o.forceShow) return

    if (target !== prev) {
      const prevComp = this.selectComponent('#tab-' + prev)
      if (prevComp && typeof prevComp.onTabHide === 'function') {
        prevComp.onTabHide()
      }
    }

    const patch = {
      activeTab: target,
      lockScroll: false
    }
    if (!this.data.visited[target]) {
      patch['visited[' + target + ']'] = true
    }

    this.setData(patch, () => {
      const tb = this.getTabBar()
      if (tb && typeof tb.syncActive === 'function') {
        tb.syncActive(target, !!o.animate)
      }
      badge.apply(this)

      // 恢复目标 Tab 自己的滚动位置
      const top = (this._scrollTops && this._scrollTops[target]) || 0
      try {
        wx.pageScrollTo({ scrollTop: top, duration: 0 })
      } catch (e) {}

      this._invokeTabShow(target)
    })
  },

  _invokeTabShow(idx) {
    const comp = this.selectComponent('#tab-' + idx)
    if (comp && typeof comp.onTabShow === 'function') {
      comp.onTabShow()
      return
    }
    // 首帧刚挂载时等一个 tick 确保子组件实例化完成
    wx.nextTick(() => {
      if (this.data.activeTab !== idx) return
      const c = this.selectComponent('#tab-' + idx)
      if (c && typeof c.onTabShow === 'function') {
        c.onTabShow()
      }
    })
  }
})
