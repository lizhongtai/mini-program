const { message } = require('../../utils/api')
const haptic = require('../../utils/haptic')
const aiIntent = require('../../utils/ai-intent')
const subscribe = require('../../utils/subscribe')

Page({
  data: {
    loading: true,
    error: '',
    subs: [],
    onCount: 0,
    saving: false,
    aiSub: ''
  },

  onLoad() {
    this._alive = true
    this.load()
  },

  onUnload() {
    this._alive = false
    if (this._backTimer) {
      clearTimeout(this._backTimer)
      this._backTimer = null
    }
    this._setDirty(false)
  },

  _setDirty(flag) {
    const next = !!flag
    if (this._dirty === next) return
    this._dirty = next
    try {
      if (next && wx.enableAlertBeforeUnload) {
        wx.enableAlertBeforeUnload({ message: '订阅设置还没保存，确定离开吗？' })
      } else if (!next && wx.disableAlertBeforeUnload) {
        wx.disableAlertBeforeUnload()
      }
    } catch (e) {}
  },

  onShow() {
    // AI 待办交接：点亮目标订阅提醒项
    aiIntent.greet('/pages/profile-edit/profile-edit', (it) => this.fillFromAi(it))
  },

  fillFromAi(it) {
    const p = it.params || {}
    const f = it.fields || {}
    const sub = String(p.subscriptions || f['订阅项'] || '').trim()
    if (!sub) return false
    this.setData({ aiSub: sub })
    if (this.data.subs.length) {
      this.setData({ subs: this.data.subs.map((s) => this.withAi(s)) })
    }
    return true
  },

  aiSubHit(item) {
    const k = this.data.aiSub
    if (!k || !item) return false
    const name = String(item.name || '')
    return name.indexOf(k) >= 0 || (!!name && k.indexOf(name) >= 0)
  },

  withAi(s) {
    return Object.assign({}, s, { ai: this.aiSubHit(s) })
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  retry() {
    haptic.light()
    this.load()
  },

  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const r = await message.subscriptions()
      if (!this._alive) return
      const raw = Array.isArray(r) ? r : ((r && r.items) || [])
      subscribe.cacheFromSubscriptions(raw)
      const subs = raw.map((s) => this.withAi({
        code: s.templateCode || s.code || s.id,
        wxTplId: s.weChatTemplateId || '',
        name: s.templateName || s.name || s.title || '提醒',
        desc: s.description || '',
        on: s.enabled !== false && s.subscribed !== false
      }))
      this.setData({
        subs,
        onCount: subs.filter((x) => x.on).length,
        loading: false
      })
    } catch (e) {
      if (!this._alive) return
      this.setData({ loading: false, error: (e && e.message) || '订阅列表加载失败' })
    }
  },

  toggleSub(e) {
    const i = Number(e.currentTarget.dataset.i)
    if (!this.data.subs[i]) return
    haptic.light()
    const subs = this.data.subs.slice()
    subs[i] = Object.assign({}, subs[i], { on: !subs[i].on })
    this.setData({
      subs,
      onCount: subs.filter((x) => x.on).length
    })
    this._setDirty(true)
  },

  toggleAll() {
    if (!this.data.subs.length) return
    haptic.light()
    const turnOn = this.data.onCount < this.data.subs.length
    const subs = this.data.subs.map((s) => Object.assign({}, s, { on: turnOn }))
    this.setData({
      subs,
      onCount: turnOn ? subs.length : 0
    })
    this._setDirty(true)
  },

  async save() {
    if (this.data.saving || !this.data.subs.length) return
    const codes = this.data.subs.filter((s) => s.on).map((s) => s.code)
    this.setData({ saving: true })
    try {
      // 必须在点击事件同步调用链内触发 wx.requestSubscribeMessage
      if (codes.length) {
        await subscribe.requestForCodes(codes, this.data.subs)
      }
      await message.saveSubscriptions(codes)
      if (!this._alive) return
      this._setDirty(false)
      haptic.medium()
      wx.showToast({ title: '订阅设置已保存', icon: 'success' })
      this._backTimer = setTimeout(() => {
        if (this._alive) wx.navigateBack()
      }, 600)
    } catch (e) {
      if (!this._alive) return
      haptic.heavy()
      this.setData({ saving: false })
      wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
    }
  }
})
