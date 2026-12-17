/* ⚠️ require 路径必须是 `../utils/...`，不能写 `../../utils/...`：
   custom-tab-bar 在项目根下一层，pages/* 才在两层深。 */
const theme = require('../utils/theme')
const haptic = require('../utils/haptic')

// 进程级共享：仅在用户主动点击切 Tab 时写入一次待滑行起点，目标页消费后立即清空，彻底杜绝快切回跳
let _pendingFrom = null

Component({
  data: {
    selected: 0,
    indicatorIdx: 0,
    bounceIdx: -1,
    slideDir: 'r',
    noAnim: false,
    badges: {},
    themeCls: theme.tabClass(),
    list: [
      { pagePath: '/pages/home/home', text: '今日', icon: '☀' },
      { pagePath: '/pages/schedule/schedule', text: '课表', icon: '▤' },
      { pagePath: '/pages/homework/homework', text: '作业', icon: '✎' },
      { pagePath: '/pages/notice/notice', text: '通知', icon: '✉' },
      { pagePath: '/pages/mine/mine', text: '我', icon: '☺' }
    ]
  },
  lifetimes: {
    attached() {
      const badge = require('../utils/badge')
      this.setData({ badges: badge.all() })
      this._unsubTheme = theme.subscribe(() => this.applyTheme())
      this.applyTheme()
    },
    detached() {
      if (this._animTimer) {
        clearTimeout(this._animTimer)
        this._animTimer = null
      }
      if (this._bounceResetTimer) {
        clearTimeout(this._bounceResetTimer)
        this._bounceResetTimer = null
      }
      if (this._unsubTheme) {
        this._unsubTheme()
        this._unsubTheme = null
      }
    }
  },
  methods: {
    applyTheme() {
      const cls = theme.tabClass()
      if (cls !== this.data.themeCls) this.setData({ themeCls: cls })
    },

    setBadge(i, n) {
      const idx = Number(i)
      const cur = Object.assign({}, this.data.badges)
      if (n && Number(n) > 0) cur[idx] = Number(n) > 99 ? 99 : Number(n)
      else delete cur[idx]
      this.setData({ badges: cur })
      try {
        const badge = require('../utils/badge')
        badge.set(idx, n)
      } catch (e) {}
    },

    /**
     * 跨 Tab 真机可见的液态透镜定向滑行 + 图标专属叙事微动效
     * · 消费一次 _pendingFrom 即清空，快切绝不回跳
     * · 记录滑动方向 slideDir ('l' | 'r')，驱动液态透镜沿行进方向产生表面张力拉伸
     * · 播完后复位 bounceIdx，确保下次切回同一 Tab 仍 100% 完整重播
     */
    syncActive(idx) {
      const target = Number(idx) || 0
      if (this._animTimer) {
        clearTimeout(this._animTimer)
        this._animTimer = null
      }
      if (this._bounceResetTimer) {
        clearTimeout(this._bounceResetTimer)
        this._bounceResetTimer = null
      }
      let freshBadges = this.data.badges
      try {
        const badge = require('../utils/badge')
        freshBadges = badge.all()
      } catch (e) {}
      const from = _pendingFrom
      _pendingFrom = null
      const cls = theme.tabClass()
      if (from !== null && from !== target) {
        const dir = target > from ? 'r' : 'l'
        this.setData({
          selected: target,
          indicatorIdx: from,
          slideDir: dir,
          noAnim: true,
          bounceIdx: -1,
          badges: freshBadges,
          themeCls: cls
        }, () => {
          this._animTimer = setTimeout(() => {
            this._animTimer = null
            this.setData({ indicatorIdx: target, noAnim: false, bounceIdx: target })
            this._bounceResetTimer = setTimeout(() => {
              this._bounceResetTimer = null
              if (this.data.bounceIdx === target) {
                this.setData({ bounceIdx: -1 })
              }
            }, 860)
          }, 24)
        })
      } else {
        this.setData({
          selected: target,
          indicatorIdx: target,
          noAnim: true,
          bounceIdx: -1,
          badges: freshBadges,
          themeCls: cls
        })
      }
    },

    onTap(e) {
      const i = Number(e.currentTarget.dataset.i)
      const item = this.data.list[i]
      if (!item) return
      if (i === this.data.selected) return
      haptic.light()
      _pendingFrom = this.data.selected
      wx.switchTab({
        url: item.pagePath,
        fail: () => { _pendingFrom = null }
      })
    }
  }
})
