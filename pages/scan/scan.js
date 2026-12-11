const sk = require('../../utils/sk')
const theme = require('../../utils/theme')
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
    qrSize: 196,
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
    const role = getRole() || 'student'
    this.setData({ role })
    if (role === 'teacher') this.loadToday()
    else this.setData({ loading: false })
  },

  onShow() {
    // 这一页没有「那一条」可定位（扫码签到靠摄像头，卡片也解析不出二维码），
    // 接货只为出声：告诉用户是 AI 把他带到这里来的
    aiIntent.greet('/pages/scan/scan')
  },

  onPullDownRefresh() {
    if (this.data.role !== 'teacher') {
      wx.stopPullDownRefresh()
      return
    }
    this.loadToday().finally(() => wx.stopPullDownRefresh())
  },

  /* ---------- 老师：今日课次 → 生成签到码 ---------- */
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
      if (left !== this.data.qr.left || left === 0) {
        this.setData({
          qr: Object.assign({}, qr, {
            left,
            leftMin: Math.floor(left / 60),
            leftSec: left % 60,
            expired: left <= 0
          })
        })
      }
      if (left <= 0) this.stopTick()
    }
    calc()
    this._tick = setInterval(calc, 1000)
  },

  /** 把 qrText 画成真二维码并导出图片（避免真机原生 canvas 层级穿透过期遮罩） */
  drawQr() {
    const qr = this.data.qr
    if (!qr || !qr.qrText) return
    const fit = qrfit.fitSize(qr.qrText, 200)
    const tokenSnap = qr.token
    if (this._qrTimer) clearTimeout(this._qrTimer)
    this.setData({ qrSize: fit.size, qrImage: '' }, () => {
      this._qrTimer = setTimeout(() => {
        if (!this._alive || !this.data.qr || this.data.qr.token !== tokenSnap) return
        try {
          drawQrcode({
            canvasId: 'qrCanvas',
            text: qr.qrText,
            width: fit.size,
            height: fit.size,
            background: theme.qrColors().background,
            foreground: theme.qrColors().foreground,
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
                  if (this._alive && this.data.qr && this.data.qr.token === tokenSnap) {
                    this.setData({ qrImage: res.tempFilePath })
                  }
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
      // 只列「进行中」（st=2）的课：签到码要此刻能扫才有意义 ——
      // 待上课还没开始（点名还没发生）、已完成考勤已归档（无法再签），
      // 把它们列出来只会让老师点到一节签不了的课。
      const lessons = items.map(A.toLesson).filter((l) => l.st === 2)
      this.setData({ lessons, loading: false })
    } catch (e) {
      if (!this._alive) return
      this.setData({ loading: false, error: (e && e.message) || '今日课次加载失败' })
    }
  },

  /**
   * 左上角返回（backEvent 拦截）：
   *   · 签到码视图 → 回到课次列表（当前码留在后台自然过期，不再显示）
   *   · 课次列表视图 → 系统返回（回上一页）
   */
  onShellBack() {
    if (this.data.qr) {
      this.stopTick()
      this.setData({ qr: null })
      return
    }
    const stack = getCurrentPages()
    if (stack.length > 1) wx.navigateBack()
    else wx.switchTab({ url: '/pages/home/home' })
  },

  async pickLesson(e) {
    if (this.data.creating) return
    const id = e.currentTarget.dataset.id
    if (!id) return
    this.setData({ creating: true })
    try {
      const d = (await attendance.createQr({ scheduleId: id, expireSeconds: 300, maxUseCount: 50 })) || {}
      if (!this._alive) return
      const lesson = this.data.lessons.find((l) => String(l.id) === String(id))
      const expire = d.expireSeconds || 300
      const parsedExpire = A.toLocal(d.expireTime)
      const expireAt = parsedExpire ? parsedExpire.getTime() : (Date.now() + expire * 1000)
      // 剩余秒数一次算好，下面 qr.left/Min/Sec 全部由它派生（避免首帧缺字段闪 undefined）
      const left0 = Math.max(0, Math.round((expireAt - Date.now()) / 1000))
      this.setData({
        creating: false,
        qr: {
          scheduleId: id,
          qrCodeId: d.qrCodeId != null ? d.qrCodeId : d.id,
          token: d.token || '',
          // 后端给的 qrText 就是「teacherhub://attendance/{token}」，与 web 端同源；
          // 老后端没这个字段时按同一规则拼，保证扫出来都能解析
          qrText: d.qrText || (QR_SCHEME + (d.token || '')),
          course: lesson ? lesson.n : '课程',
          time: lesson ? lesson.s + ' — ' + lesson.e : '',
          expire,
          expireAt,
          // leftMin/leftSec 必须在这里一并算好：它们原本只由 startTick 首次 calc 写入，
          // 首帧渲染时还是 undefined → 会闪一下「undefined 分 undefined 秒」
          left: left0,
          leftMin: Math.floor(left0 / 60),
          leftSec: left0 % 60,
          expired: left0 <= 0
        }
      }, () => {
        this.drawQr()
        this.startTick()
      })
    } catch (err) {
      if (!this._alive) return
      this.setData({ creating: false })
      wx.showToast({ title: (err && err.message) || '签到码生成失败', icon: 'none' })
    }
  },

  async disableQr() {
    if (this.data.disabling) return
    const qr = this.data.qr
    if (qr && qr.qrCodeId != null) {
      this.setData({ disabling: true })
      try {
        await attendance.disableQr(qr.qrCodeId)
      } catch (e) {
        if (this._alive) {
          this.setData({ disabling: false })
          wx.showToast({ title: (e && e.message) || '停用失败', icon: 'none' })
        }
        return
      }
    }
    if (!this._alive) return
    this.stopTick()
    this.setData({ qr: null, qrImage: '', disabling: false })
    wx.showToast({ title: '签到码已停用', icon: 'none' })
  },

  /** 刷新：用同一节课重新生成签到码（旧码留在后台自然过期） */
  refreshQr() {
    const qr = this.data.qr
    if (!qr || qr.scheduleId == null || this.data.creating) return
    this.stopTick()
    this.pickLesson({ currentTarget: { dataset: { id: qr.scheduleId } } })
  },

  /* ---------- 学生 / 家长：扫码 → 解析 → 确认 ---------- */
  startScan() {
    if (this.data.scanning) return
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
      wx.showToast({ title: '签到成功', icon: 'success' })
      this._backTimer = setTimeout(() => {
        if (!this._alive) return
        const stack = getCurrentPages()
        if (stack.length > 1) wx.navigateBack()
        else wx.switchTab({ url: '/pages/home/home' })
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
    wx.switchTab({ url: '/pages/schedule/schedule' })
  }
})
