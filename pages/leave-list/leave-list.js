const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const theme = require('../../utils/theme')
const aiIntent = require('../../utils/ai-intent')
const { schedule } = require('../../utils/api')
const A = require('../../utils/adapter')

const PAGE_SIZE = 30

Page({
  data: {
    role: 'teacher',
    isTeacher: false,
    tab: 0,
    tabs: ['待审批', '全部'],
    // 未加载过的那一栏留 null：写 0 会让人以为「没有作业」，而不是「还没点开」
    counts: [null, null],
    list: [],
    loading: true,
    capped: false,
    error: ''
  },

  onLoad() {
    this._alive = true
    this._reqId = 0
    this._acting = false
    const role = getRole() || 'student'
    this.setData({ role, isTeacher: role === 'teacher' })
    this.load()
  },

  onUnload() {
    this._alive = false
  },

  onShow() {
    // AI 待办交接：点亮它指的那条申请（审批按钮就在卡片上，不用再翻列表）
    this._aiTriggeredLoad = false
    aiIntent.greet('/pages/leave-list/leave-list', (it) => this.markAiTarget(it))
    if (this._loaded && !this._aiTriggeredLoad) this.load()
  },

  /**
   * 记下 AI 指的是哪一条。
   * 审批只发生在「待审批」这一栏，停在全量列表上会让人以为那条已经处理过了。
   * @returns {boolean} 认出目标才算接管，否则交给公共层出声
   */
  markAiTarget(it) {
    const ids = it.ids || {}
    const p = it.params || {}
    const id = String(ids.leaveRequest || p.leaveRequest || '')
    const name = String(p.student || (it.fields || {})['学生'] || '').trim()
    if (!id && !name) return false
    this._aiKey = { id: /^\d+$/.test(id) ? id : '', name }
    if (this.data.tab !== 0) {
      this._aiTriggeredLoad = true
      this.setData({ tab: 0, list: [] })
      this.load()
    }
    return true
  },

  /** 先认 id（后端解析出来的那条申请），退一步才认名字 */
  aiHit(item) {
    const k = this._aiKey
    if (!k || !item) return false
    if (k.id && String(item.id) === k.id) return true
    return !!k.name && String(item.student || '').indexOf(k.name) >= 0
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  retry() {
    this.load()
  },

  async load() {
    const reqId = ++this._reqId
    const reqTab = this.data.tab
    this.setData({ loading: true, error: '' })
    try {
      // 老师默认只看待审批（status=1）；学生 / 家长看自己的申请记录
      const status = this.data.isTeacher && reqTab === 0 ? 1 : undefined
      const r = await schedule.leaveRequests({ page: 1, pageSize: PAGE_SIZE }, status)
      if (!this._alive || reqId !== this._reqId || reqTab !== this.data.tab) return
      const items = (r && r.items) || []
      // 只更新当前这一栏的计数；另一栏没查过就继续留 null
      const counts = this.data.counts.slice()
      counts[reqTab] = Number(r && r.total) || items.length
      // ai 标在 setData 这一刻算：onLoad 那次请求回来时交接包早已就位，
      // 早于请求去读 _aiKey 才会永远点亮不上
      this.setData({
        list: items.map((it) => {
          const m = Object.assign(A.toLeave(it), {
            ini: String(it.studentName || '学').slice(0, 1)
          })
          m.ai = this.aiHit(m)
          return m
        }),
        counts,
        capped: items.length >= PAGE_SIZE,
        loading: false
      })
      this._loaded = true
    } catch (e) {
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ loading: false, error: (e && e.message) || '请假记录加载失败' })
    }
  },

  cfTab(e) {
    const tab = Number(e.currentTarget.dataset.i)
    if (tab === this.data.tab) return
    haptic.light()
    this.setData({ tab, list: [] })
    this.load()
  },

  /** 请假是针对某一节课的，看课次详情比在卡片上猜时间有用 */
  goLesson(e) {
    const id = e.currentTarget.dataset.sid
    if (!id) return
    wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + id })
  },

  approve(e) {
    if (this._acting || this._modalOpen) return
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name || '该学员'
    this._modalOpen = true
    wx.showModal({
      title: '批准请假',
      content: '批准后将自动调课并通知 ' + name + ' 的家长',
      confirmText: '批准',
      success: (r) => { if (r.confirm) this.doApprove(id, true) },
      complete: () => { this._modalOpen = false }
    })
  },

  reject(e) {
    if (this._acting || this._modalOpen) return
    const id = e.currentTarget.dataset.id
    this._modalOpen = true
    wx.showModal({
      title: '驳回申请',
      editable: true,
      placeholderText: '驳回原因（选填，留空将发送默认提示）',
      confirmText: '驳回',
      confirmColor: theme.token('red'),
      success: (r) => { if (r.confirm) this.doApprove(id, false, (r.content || '').trim()) },
      complete: () => { this._modalOpen = false }
    })
  },

  async doApprove(id, approved, customRemark) {
    if (this._acting) return
    this._acting = true
    const remark = customRemark || (approved ? '已批准，注意补课安排' : '当天课程较满，请另约时间')
    try {
      await schedule.approveLeave(id, approved, remark)
      if (!this._alive) return
      haptic.medium()
      wx.showToast({ title: approved ? '已批准' : '已驳回', icon: 'none' })
      this.load()
    } catch (e) {
      if (this._alive) wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' })
    } finally {
      this._acting = false
    }
  }
})
