const haptic = require('../../utils/haptic')

/**
 * 全站右上角手账微动效挂件（纯 CSS + 语义令牌，深浅双档自适应）
 * type: calendar | pencil | mail | stamp | bell | note
 * active: 状态增强（如通知页有未读时信封轻晃并泛呼吸波纹）
 * size: md（主 Tab 页 44px）| sm（二三级内页 34px）
 */
Component({
  properties: {
    type: { type: String, value: 'calendar' },
    active: { type: Boolean, value: false },
    size: { type: String, value: 'md' }
  },
  data: {
    pop: false,
    paused: false
  },
  pageLifetimes: {
    show() {
      if (this.data.paused) this.setData({ paused: false })
    },
    hide() {
      if (!this.data.paused) this.setData({ paused: true })
    }
  },
  lifetimes: {
    attached() {
      this._destroyed = false
    },
    detached() {
      this._destroyed = true
      clearTimeout(this._popTimer)
    }
  },
  methods: {
    onTap() {
      if (this._destroyed) return
      const now = Date.now()
      if (now - (this._lastTap || 0) < 300) return
      this._lastTap = now
      haptic.light()
      clearTimeout(this._popTimer)
      this.setData({ pop: false }, () => {
        if (this._destroyed) return
        this._popTimer = setTimeout(() => {
          if (this._destroyed) return
          this.setData({ pop: true })
          this._popTimer = setTimeout(() => {
            if (!this._destroyed) this.setData({ pop: false })
          }, 460)
        }, 16)
      })
    }
  }
})
