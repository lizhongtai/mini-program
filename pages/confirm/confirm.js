const { getRole } = require('../../utils/role')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const { confirmApi } = require('../../utils/api')
const aiIntent = require('../../utils/ai-intent')
const A = require('../../utils/adapter')

Page({
  data: {
    role: 'parent',
    denied: false,
    tab: 0,
    pend: [],
    handled: [],
    loading: true,
    error: '',
    acting: false
  },

  onLoad() {
    this._alive = true
    this._reqId = 0
    this._modalOpen = false
    const role = getRole() || 'parent'
    this.setData({ role })
    if (role !== 'parent') {
      // 确认单是家长专属：老师/学生进来给一句解释，不留死界面
      this.setData({ loading: false, denied: true })
    }
  },

  onUnload() {
    this._alive = false
  },

  onShow() {
    if (this.data.denied) return
    aiIntent.greet('/pages/confirm/confirm')
    this.load()
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  async load() {
    if (this.data.denied) return
    const reqId = ++this._reqId
    this.setData({ loading: true, error: '' })
    try {
      const [p, h2, h3] = await Promise.all([
        confirmApi.list({ page: 1, pageSize: 50, status: 1 }),
        confirmApi.list({ page: 1, pageSize: 50, status: 2 }),
        confirmApi.list({ page: 1, pageSize: 50, status: 3 })
      ])
      if (!this._alive || reqId !== this._reqId) return
      const norm = (x) => Object.assign(A.toConfirm(x), { ini: String(x.studentName || '家').slice(0, 1) })
      const pend = ((p && p.items) || []).map(norm)
      const handled = (((h2 && h2.items) || []).concat((h3 && h3.items) || [])).map(norm)
      this.setData({ pend, handled, loading: false })
    } catch (e) {
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ loading: false, error: (e && e.message) || '加载失败' })
    }
  },

  cfTab(e) {
    const tab = Number(e.currentTarget.dataset.t)
    if (tab !== this.data.tab) {
      haptic.light()
      this.setData({ tab })
    }
  },

  act(e) {
    if (this.data.acting || this._modalOpen) return
    const i = Number(e.currentTarget.dataset.i)
    const ok = e.currentTarget.dataset.ok === '1'
    const item = this.data.pend[i]
    if (!item) return
    this._modalOpen = true
    wx.showModal({
      title: ok ? '同意这份确认' : '退回修改',
      editable: true,
      placeholderText: '备注（选填）',
      confirmText: ok ? '同意' : '退回',
      success: (res) => {
        if (res.confirm) this.doHandle(item, ok, res.content || '')
      },
      complete: () => { this._modalOpen = false }
    })
  },

  async doHandle(item, ok, remark) {
    if (this.data.acting) return
    this.setData({ acting: true })
    try {
      await confirmApi.handle(item.id, ok, remark)
      if (!this._alive) return
      haptic.medium()
      this.setData({ acting: false })
      wx.showToast({ title: ok ? '已同意' : '已退回', icon: 'none' })
      this.load()
    } catch (e) {
      if (!this._alive) return
      this.setData({ acting: false })
      wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' })
    }
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
