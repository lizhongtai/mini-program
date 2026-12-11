/* ⚠️ require 路径必须是 `../utils/...`，不能写 `../../utils/...`：
   custom-tab-bar 在项目根下**一层**，`../../` 会跳出项目根
   （sketchbook-native/ → miniapp/，那里没有 utils/）→ 模块加载失败 →
   整个 Component() 不执行 → 微信框架拿不到自定义底栏 → 整条导航栏不渲染。
   pages/* 下的页面才用 `../../utils/...`（它们在两层深）。 */
const theme = require('../utils/theme')
const haptic = require('../utils/haptic')

// 进程级共享：仅在用户主动点击切 Tab 时写入一次待滑行起点，目标页消费后立即清空，彻底杜绝快切回跳
let _pendingFrom = null

Component({
  data: {
    selected: 0,
    indicatorIdx: 0,
    bounceIdx: -1,
    noAnim: false,
    badges: {},
    themeCls: '',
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
      // 每个 tab 页各有一份本组件实例，attached 时从全局共享态回填，
      // 保证「无论停在哪个 tab，角标都在」（否则只有首次渲染的页面有值）。
      const badge = require('../utils/badge')
      this.setData({ badges: badge.all() })

      // 主题档位：底栏是独立组件实例（不在 page 节点内），
      // 必须自己读一次 + 订阅变更，否则在「我 → 设置」里改完主题，
      // 要切到别的 tab 才看得到效果。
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
    /**
     * 应用主题档位到根节点 class。
     * 跟随系统 → 空串（由 @media 媒体查询承担，实时零延迟）；
     * 手动深/浅色 → sk-tb-dark / sk-tb-light（底栏自持变量表里的独立命名空间）。
     */
    applyTheme() {
      const cls = theme.tabClass()
      if (cls !== this.data.themeCls) this.setData({ themeCls: cls })
    },

    /**
     * 页面通过 getTabBar().setBadge(index, n) 同步真实角标；n<=0 时移除。
     * 写入后同步到全局共享态，使其它 tab 页的实例也能显示（角标常驻）。
     */
    setBadge(i, n) {
      const idx = Number(i)
      const cur = Object.assign({}, this.data.badges)
      if (n && Number(n) > 0) cur[idx] = Number(n) > 99 ? 99 : Number(n)
      else delete cur[idx]
      this.setData({ badges: cur })
      // 同步全局共享态（供其它 tab 页实例回填）
      try {
        const badge = require('../utils/badge')
        badge.set(idx, n)
      } catch (e) {}
    },

    /**
     * 跨 Tab 真机可见的单向滑行与倾斜弹跳过渡
     * · 消费一次 _pendingFrom 即清空，快切绝不回跳
     * · 通过第一帧 setData 渲染回调 + 45ms 起跳，防止微信把两帧合并导致倾斜动画被吞
     * · 播完后自动复位 bounceIdx，确保下次切回同一 Tab 仍 100% 重播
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
      if (from !== null && from !== target) {
        this.setData({ selected: target, indicatorIdx: from, noAnim: true, bounceIdx: -1, badges: freshBadges }, () => {
          this._animTimer = setTimeout(() => {
            this._animTimer = null
            this.setData({ indicatorIdx: target, noAnim: false, bounceIdx: target })
            this._bounceResetTimer = setTimeout(() => {
              this._bounceResetTimer = null
              if (this.data.bounceIdx === target) {
                this.setData({ bounceIdx: -1 })
              }
            }, 520)
          }, 45)
        })
      } else {
        this.setData({ selected: target, indicatorIdx: target, noAnim: true, bounceIdx: -1, badges: freshBadges })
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
