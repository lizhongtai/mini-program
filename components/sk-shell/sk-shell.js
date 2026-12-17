const { metrics } = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')

const _initM = metrics()

Component({
  options: { multipleSlots: true },
  properties: {
    title: { type: String, value: '' },
    back: { type: Boolean, value: true },
    /**
     * 返回拦截：true 时点「‹ 返回」只触发 bindback 事件、不执行系统返回，
     * 由页面自己决定去向（如两级视图先回上一级）；默认 false 走系统返回。
     */
    backEvent: { type: Boolean, value: false },
    // tab 页需要给底部书签栏留白；二级页只留安全区
    tab: { type: Boolean, value: false },
    // 底部操作条存在时，内容额外让位
    footbar: { type: Boolean, value: false },
    // 右上角手账微动效类型（空串则不显示）
    corner: { type: String, value: '' }
  },
  data: {
    navTop: _initM.navTop,
    navHeight: _initM.navHeight,
    rightInset: _initM.rightInset,
    topPad: _initM.topPad,
    padBottom: 40
  },
  lifetimes: {
    attached() {
      this._mounted = true
      const m = metrics()
      let pad = this.data.tab ? m.bottomPad : 40
      // 固定底栏实际高约 85px（按钮 + 提示行 + 内边距）；再留 27px 呼吸。
      // 安全区由模板里的 .sk-safe-spacer 单独补，避免改变这里的数值口径。
      if (this.data.footbar) pad = 112
      const patch = {}
      if (m.navTop !== this.data.navTop) patch.navTop = m.navTop
      if (m.navHeight !== this.data.navHeight) patch.navHeight = m.navHeight
      if (m.rightInset !== this.data.rightInset) patch.rightInset = m.rightInset
      if (m.topPad !== this.data.topPad) patch.topPad = m.topPad
      if (pad !== this.data.padBottom) patch.padBottom = pad
      if (Object.keys(patch).length) this.setData(patch)
    }
  },
  observers: {
    'tab, footbar': function () {
      if (!this._mounted) return
      const m = metrics()
      let pad = this.data.tab ? m.bottomPad : 40
      if (this.data.footbar) pad = 112
      if (pad !== this.data.padBottom) this.setData({ padBottom: pad })
    }
  },
  methods: {
    goBack() {
      const now = Date.now()
      if (now - (this._lastBack || 0) < 350) return
      this._lastBack = now
      haptic.light()
      // 页面声明了 backEvent → 只派发事件，由页面决定去向
      if (this.data.backEvent) {
        this.triggerEvent('back')
        return
      }
      const stack = getCurrentPages()
      if (stack.length > 1) wx.navigateBack()
      else tabNav.go('/pages/home/home')
    }
  }
})
