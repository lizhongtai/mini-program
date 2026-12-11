const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const { schedule, parent } = require('../../utils/api')
const A = require('../../utils/adapter')

Page({
  data: {
    role: 'student',
    lesson: null,
    reason: '',
    quickReasons: ['身体不适需在家休息', '临时家庭出行', '学校活动时间冲突', '家中有事申请调课'],
    children: [],
    childNames: [],
    childIdx: 0,
    loading: true,
    error: '',
    submitting: false,
    errText: ''
  },

  onLoad(q) {
    this._alive = true
    this.role = getRole() || 'student'
    this.scheduleId = (q && (q.scheduleId || q.id)) || ''
    this.setData({ role: this.role })
    this.load()
  },

  onUnload() {
    this._alive = false
    if (this._backTimer) {
      clearTimeout(this._backTimer)
      this._backTimer = null
    }
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  async load() {
    this.setData({ loading: true, error: '' })
    if (!this.scheduleId) {
      this.setData({ loading: false, error: '缺少课次信息，请从课表进入' })
      return
    }
    try {
      const tasks = [schedule.detail(this.scheduleId)]
      if (this.role === 'parent') tasks.push(parent.children().catch(() => []))
      const res = await Promise.all(tasks)
      if (!this._alive) return
      const it = res[0] || {}
      const raw = res[1]
      const kids = raw ? (Array.isArray(raw) ? raw : (raw.items || [])) : []
      this._children = kids
      this.setData({
        lesson: {
          id: it.id,
          n: it.courseName || '课程',
          date: A.ymd(it.startTime),
          time: A.hhmm(it.startTime) + ' — ' + A.hhmm(it.endTime),
          room: it.location || '教室待定',
          teacher: it.teacherName || '',
          students: (it.students || []).map((s) => s.realName || s.name).filter(Boolean).join('、')
        },
        children: kids.map((k) => ({ id: k.studentId, name: k.realName || '孩子', grade: k.grade || '' })),
        childNames: kids.map((k) => (k.realName || '孩子') + (k.grade ? ' · ' + k.grade : '')),
        loading: false
      })
    } catch (e) {
      if (!this._alive) return
      this.setData({ loading: false, error: (e && e.message) || '课次加载失败' })
    }
  },

  _syncLeaveAlert(dirty) {
    try {
      if (dirty && !this._leaveAlertOn) {
        this._leaveAlertOn = true
        wx.enableAlertBeforeUnload({ message: '请假原因尚未提交，确定离开吗？' })
      } else if (!dirty && this._leaveAlertOn) {
        this._leaveAlertOn = false
        wx.disableAlertBeforeUnload()
      }
    } catch (e) {}
  },

  onReason(e) {
    const val = e.detail.value
    this.setData({ reason: val, errText: '' })
    this._syncLeaveAlert(!!(val && val.trim()))
  },
  onChild(e) { haptic.light(); this.setData({ childIdx: Number(e.detail.value) }) },
  pickQuickReason(e) {
    const t = e.currentTarget.dataset.t
    if (!t) return
    haptic.light()
    this.setData({ reason: t, errText: '' })
    this._syncLeaveAlert(true)
  },

  submit() {
    if (this.data.submitting || !this.data.lesson) return
    const reason = (this.data.reason || '').trim()
    if (!reason) {
      haptic.heavy()
      this.setData({ errText: '写一下请假原因，老师好安排补课' })
      return
    }
    let studentId
    if (this.role === 'parent') {
      const k = (this._children || [])[this.data.childIdx]
      if (!k) {
        haptic.heavy()
        this.setData({ errText: '请选择请假的孩子' })
        return
      }
      studentId = k.studentId
    }
    this.setData({ submitting: true, errText: '' })
    schedule.leave(this.scheduleId, reason, studentId).then(() => {
      if (!this._alive) return
      this._syncLeaveAlert(false)
      haptic.medium()
      wx.showToast({ title: '申请已提交', icon: 'none' })
      this._backTimer = setTimeout(() => {
        if (this._alive) wx.navigateBack()
      }, 700)
    }).catch((e) => {
      if (!this._alive) return
      haptic.heavy()
      this.setData({ submitting: false })
      wx.showToast({ title: (e && e.message) || '提交失败', icon: 'none' })
    })
  }
})
