/**
 * Apple iOS 26 液态玻璃 + 5 枚形态变形图标底部导航栏（单壳常驻版）
 * ════════════════════════════════════════════════════════════════════
 * 因为单壳架构下本组件全程不销毁、不重建，所以：
 *   · 液态透镜指示器直接沿真实坐标平滑滑行 + 定向表面张力拉伸
 *   · 5 枚专属形态变形图标（弯月→满日 / 竖本→摊开课表 / 草稿纸→红印盖章 / 信封→掀盖抽信 / 睡猫→翘尾微笑）
 *     全程 60fps 零中断、零闪烁播放
 */
const theme = require('../../utils/theme')
const haptic = require('../../utils/haptic')

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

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
      const badge = require('../../utils/badge')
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
        const badge = require('../../utils/badge')
        badge.set(idx, n)
      } catch (e) {}
    },

    /**
     * 同步激活态与液态玻璃定向滑行 + 图标形态变形动效
     * @param {number} idx 目标 Tab 下标 0~4
     * @param {boolean} [animate=false] 是否播放定向液态滑行与图标变形动效
     */
    syncActive(idx, animate) {
      const target = Number(idx) || 0
      const cls = theme.tabClass()
      let freshBadges = this.data.badges
      try {
        const badge = require('../../utils/badge')
        freshBadges = badge.all()
      } catch (e) {}

      // 若已处于目标 Tab（例如刚由 onTap 启动了滑行与形态变形），只同步主题和角标，绝不打断动画
      if (target === this.data.selected && target === this.data.indicatorIdx) {
        const patch = {}
        if (cls !== this.data.themeCls) patch.themeCls = cls
        if (JSON.stringify(freshBadges) !== JSON.stringify(this.data.badges)) {
          patch.badges = freshBadges
        }
        if (Object.keys(patch).length) this.setData(patch)
        return
      }

      if (this._animTimer) {
        clearTimeout(this._animTimer)
        this._animTimer = null
      }
      if (this._bounceResetTimer) {
        clearTimeout(this._bounceResetTimer)
        this._bounceResetTimer = null
      }

      const prev = this.data.selected
      if (animate && prev !== target) {
        const dir = target > prev ? 'r' : 'l'
        // 同帧原子挂载 selected 与 bounceIdx，避免 .on 先跑 transition 再被 .anim 打断造成吊环/图标二次闪动
        this.setData({
          selected: target,
          indicatorIdx: target,
          slideDir: dir,
          noAnim: false,
          bounceIdx: target,
          badges: freshBadges,
          themeCls: cls
        })
        this._bounceResetTimer = setTimeout(() => {
          this._bounceResetTimer = null
          if (this.data.bounceIdx === target) {
            this.setData({ bounceIdx: -1 })
          }
        }, 860)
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
      this.syncActive(i, true)
      this.triggerEvent('change', { index: i })
    }
  }
})
