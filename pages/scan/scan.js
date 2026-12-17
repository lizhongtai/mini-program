const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const theme = require('../../utils/theme')
const haptic = require('../../utils/haptic')
const aiIntent = require('../../utils/ai-intent')
const { getRole } = require('../../utils/role')
const { schedule, attendance } = require('../../utils/api')
const A = require('../../utils/adapter')
const drawQrcode = require('../../utils/weapp.qrcode.min.js')
const qrfit = require('../../utils/qrfit')

const QR_SCHEME = 'teacherhub://attendance/'

Page({
  data: {
    role: 'student',
    lessons: [],
    qrSize: 200,
    qrImage: '',
    loading: true,
    error: '',
    creating: false,
    disabling: false,
    scanning: false,
    signing: false,
    qr: null,
    resolved: null
  },

  onLoad() {
    this._alive = true
    this._visited = false
    const role = getRole() || 'student'
    this.setData({ role })
    if (role === 'teacher') this.loadToday()
    else this.setData({ loading: false })
  },

  onShow() {
    aiIntent.greet('/pages/scan/scan')
    if (this._visited && this.data.role === 'teacher' && !this.data.qr) {
      this.loadToday()
    }
    this._visited = true
  },

  onPullDownRefresh() {
    if (this.data.role !== 'teacher' || this.data.qr) {
      wx.stopPullDownRefresh()
      return
    }
    this.loadToday().finally(() => wx.stopPullDownRefresh())
  },

  onUnload() {
    this._alive = false
    this.stopTick()
    if (this._qrTimer) { clearTimeout(this._qrTimer); this._qrTimer = null }
    if (this._backTimer) { clearTimeout(this._backTimer); this._backTimer = null }
  },

  stopTick() {
    if (this._tick) {
      clearInterval(this._tick)
      this._tick = null
    }
  },

  startTick() {
    this.stopTick()
    const calc = () => {
      const qr = this.data.qr
      if (!qr || !qr.expireAt) return
      const left = Math.max(0, Math.round((qr.expireAt - Date.now()) / 1000))
      if (left !== qr.left || left === 0) {
        this.setData({
          'qr.left': left,
          'qr.leftMin': Math.floor(left / 60),
          'qr.leftSec': left % 60,
          'qr.expired': left <= 0
        })
      }
      if (left <= 0) this.stopTick()
    }
    this._tick = setInterval(calc, 500)
  },

  /** 离屏 canvas 绘制并导出二维码，图片落地后再以本机时钟启动 5:00 倒计时（零闪屏、零跳秒） */
  drawQr() {
    const qr = this.data.qr
    if (!qr || !qr.qrText) return
    const fit = qrfit.fitSize(qr.qrText, 200)
    const tokenSnap = qr.token
    const totalSec = Number(qr.expire) || 300
    if (this._qrTimer) clearTimeout(this._qrTimer)
    this.setData({ qrSize: fit.size, qrImage: '' }, () => {
      this._qrTimer = setTimeout(() => {
        if (!this._alive || !this.data.qr || this.data.qr.token !== tokenSnap) return
        try {
          const colors = theme.qrColors ? theme.qrColors() : { background: '#ffffff', foreground: '#221e18' }
          drawQrcode({
            canvasId: 'qrCanvas',
            text: qr.qrText,
            width: fit.size,
            height: fit.size,
            background: colors.background || '#ffffff',
            foreground: colors.foreground || '#221e18',
            callback: () => {
              if (!this._alive || !this.data.qr || this.data.qr.token !== tokenSnap) return
              wx.canvasToTempFilePath({
                canvasId: 'qrCanvas',
                x: 0,
                y: 0,
                width: fit.size,
                height: fit.size,
                destWidth: fit.size * 3,
                destHeight: fit.size * 3,
                success: (res) => {
                  if (!this._alive || !this.data.qr || this.data.qr.token !== tokenSnap) return
                  const freshExpireAt = Date.now() + totalSec * 1000
                  this.setData({
                    qrImage: res.tempFilePath,
                    'qr.expireAt': freshExpireAt,
                    'qr.left': totalSec,
                    'qr.leftMin': Math.floor(totalSec / 60),
                    'qr.leftSec': totalSec % 60,
                    'qr.expired': false
                  }, () => {
                    this.startTick()
                  })
                },
                fail: (err2) => console.error('[scan] 二维码导出失败：', err2)
              })
            }
          })
        } catch (e) {
          console.error('[scan] 二维码绘制失败：', e)
        }
      }, 120)
    })
  },

  async loadToday() {
    this.setData({ loading: true, error: '' })
    try {
      const res = await schedule.today()
      if (!this._alive) return
      const items = Array.isArray(res) ? res : ((res && res.items) || [])
      const lessons = items.map((raw) => {
        const l = A.toLesson(raw)
        const rStus = Array.isArray(raw.students) ? raw.students : []
        const stuNames = rStus.map((s) => s.realName || s.name).filter(Boolean)
        const avList = stuNames.slice(0, 3).map((nm) => ({ ch: String(nm).slice(0, 1), name: nm }))
        const avMore = Math.max(0, (l.cnt || stuNames.length) - avList.length)
        return Object.assign({}, l, {
          ini: String(l.n || '课').slice(0, 1),
          avList,
          avMore,
          stuText: stuNames.length ? stuNames.slice(0, 3).join('、') + (stuNames.length > 3 ? ' 等' : '') : ((l.cnt || 0) + ' 位学员')
        })
      }).filter((l) => l.st === 2)
      this.setData({ lessons, loading: false })
    } catch (e) {
      if (!this._alive) return
      this.setData({ loading: false, error: (e && e.message) || '今日课次加载失败' })
    }
  },

  /** 左上角返回：签到码弹窗展示期间必须点击「停用签到码」关闭 */
  onShellBack() {
    if (this.data.qr) {
      wx.showToast({ title: '请先点击「停用签到码」关闭弹窗', icon: 'none' })
      return
    }
    const stack = getCurrentPages()
    if (stack.length > 1) wx.navigateBack()
    else tabNav.go('/pages/home/home')
  },

  async pickLesson(e) {
    if (this.data.creating) return
    const id = e.currentTarget.dataset.id
    if (!id) return
    haptic.light()
    this.stopTick()
    this.setData({ creating: true })
    wx.showLoading({ title: '生成签到码…', mask: true })
    try {
      const d = (await attendance.createQr({ scheduleId: id, expireSeconds: 300, maxUseCount: 50 })) || {}
      wx.hideLoading()
      if (!this._alive) return
      const lesson = this.data.lessons.find((l) => String(l.id) === String(id))
      const totalSec = Number(d.expireSeconds) || 300
      const expireAt = Date.now() + totalSec * 1000
      const qrText = d.qrText || (QR_SCHEME + (d.token || ''))
      const fit0 = qrfit.fitSize(qrText, 200)
      this.setData({
        creating: false,
        qrSize: fit0.size,
        qrImage: '',
        qr: {
          scheduleId: id,
          qrCodeId: d.qrCodeId != null ? d.qrCodeId : d.id,
          token: d.token || '',
          qrText,
          course: lesson ? lesson.n : '课程',
          time: lesson ? (lesson.s + ' — ' + lesson.e) : '',
          room: lesson && lesson.r ? lesson.r : '',
          expire: totalSec,
          expireAt,
          left: totalSec,
          leftMin: Math.floor(totalSec / 60),
          leftSec: totalSec % 60,
          expired: false
        }
      }, () => {
        this.drawQr()
      })
    } catch (err) {
      wx.hideLoading()
      if (!this._alive) return
      this.setData({ creating: false })
      wx.showToast({ title: (err && err.message) || '签到码生成失败', icon: 'none' })
    }
  },

  async disableQr() {
    if (this.data.disabling) return
    const qr = this.data.qr
    if (!qr) return
    const finish = () => {
      if (!this._alive) return
      this.stopTick()
      this.setData({ qr: null, qrImage: '', disabling: false })
      wx.showToast({ title: '签到码已停用', icon: 'none' })
    }
    if (qr.qrCodeId != null && !qr.expired) {
      this.setData({ disabling: true })
      try {
        await attendance.disableQr(qr.qrCodeId)
      } catch (e) {
        const msg = (e && e.message) || ''
        if (/过期|失效|停用/.test(msg)) { finish(); return }
        if (this._alive) {
          this.setData({ disabling: false })
          wx.showToast({ title: msg || '停用失败', icon: 'none' })
        }
        return
      }
    }
    finish()
  },

  refreshQr() {
    const qr = this.data.qr
    if (!qr || qr.scheduleId == null || this.data.creating) return
    this.stopTick()
    this.pickLesson({ currentTarget: { dataset: { id: qr.scheduleId } } })
  },

  /* ---------- 学生 / 家长：扫码 → 解析 → 确认 ---------- */
  startScan() {
    if (this.data.scanning) return
    haptic.light()
    this.setData({ scanning: true })
    wx.scanCode({
      scanType: ['qrCode'],
      success: (res) => {
        const token = this.parseToken(res.result || res.path || '')
        if (!token) {
          this.setData({ scanning: false })
          wx.showToast({ title: '二维码无法识别', icon: 'none' })
          return
        }
        this.resolve(token)
      },
      fail: (err) => {
        if (!this._alive) return
        this.setData({ scanning: false })
        const msg = (err && err.errMsg) || ''
        if (/auth deny|authorize/i.test(msg)) {
          wx.showModal({
            title: '需要相机权限',
            content: '请在设置中允许使用摄像头后再扫码签到',
            confirmText: '去设置',
            success: (r) => { if (r.confirm) wx.openSetting() }
          })
        } else {
          wx.showToast({ title: '已取消扫码', icon: 'none' })
        }
      }
    })
  },

  parseToken(str) {
    const s = String(str || '').trim()
    if (!s) return ''
    const m = s.match(/attendance\/([A-Za-z0-9\-_]+)/)
    if (m) return m[1]
    return s.replace(/^[a-zA-Z]+:\/\//, '')
  },

  async resolve(token) {
    try {
      const d = (await attendance.resolveQr(token)) || {}
      if (!this._alive) return
      this.setData({
        scanning: false,
        resolved: {
          token,
          course: d.courseName || '课程',
          teacher: d.teacherName || '',
          date: A.ymd(d.startTime),
          time: A.hhmm(d.startTime) + ' — ' + A.hhmm(d.endTime),
          room: d.location || d.room || '教室待定',
          canSign: !!d.canSign,
          message: d.message || ''
        }
      })
    } catch (e) {
      if (!this._alive) return
      this.setData({ scanning: false })
      wx.showToast({ title: (e && e.message) || '二维码解析失败', icon: 'none' })
    }
  },

  async confirmSign() {
    if (this.data.signing || !this.data.resolved) return
    if (!this.data.resolved.canSign) {
      wx.showToast({ title: this.data.resolved.message || '当前不可签到', icon: 'none' })
      return
    }
    this.setData({ signing: true })
    try {
      await attendance.signQr(this.data.resolved.token)
      if (!this._alive) return
      this.setData({ signing: false, resolved: null })
      haptic.medium()
      wx.showToast({ title: '签到成功', icon: 'success' })
      this._backTimer = setTimeout(() => {
        if (!this._alive) return
        const stack = getCurrentPages()
        if (stack.length > 1) wx.navigateBack()
        else tabNav.go('/pages/home/home')
      }, 700)
    } catch (e) {
      if (!this._alive) return
      this.setData({ signing: false })
      wx.showToast({ title: (e && e.message) || '签到失败', icon: 'none' })
    }
  },

  noop() {},

  closeResolved() {
    this.setData({ resolved: null })
  },

  goSchedule() {
    tabNav.go('/pages/schedule/schedule')
  }
})
