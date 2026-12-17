const { getRole, getActiveChildId } = require('../../utils/role')
const { schedule, attendance, parent } = require('../../utils/api')
const A = require('../../utils/adapter')
const drawQrcode = require('../../utils/weapp.qrcode.min.js')
const qrfit = require('../../utils/qrfit')
const theme = require('../../utils/theme')

Page({
  data: {
    role: 'student',
    id: null,
    loading: true,
    error: '',
    lesson: null,
    roster: [],
    feedbacks: [],
    starting: false,
    completing: false,
    lampShow: false,
    qrToken: '',
    qrImage: '',
    qrCodeId: null,
    qrRefreshing: false,
    qrSize: 196,
    qrLeft: 0,
    qrLeftMin: 5,
    qrLeftSec: 0,
    qrCountdown: '05:00',
    qrCourse: '',
    rsShow: false,
    rsSaving: false,
    rsDate: '',
    rsStart: '',
    rsEnd: '',
    rsReason: '',
    rsCourse: '',
    /** 取消排课弹层 */
    cxShow: false,
    cxSaving: false,
    cxReason: '',
    cxCourse: '',
    cxWhen: '',
    cxCnt: 0,
    /** 操作引导文案（按课次状态生成，见 buildOpsNote） */
    opsNote: ''
  },

  onLoad(q) {
    this._alive = true
    this._visited = false
    this._timers = []
    this._queryStudentId = q && q.studentId ? Number(q.studentId) || 0 : 0
    this._matchedStudentId = 0
    this._myChildIds = null
    this._disablingQr = false
    this._completingModal = false
    this.setData({
      role: getRole() || 'student',
      id: q && q.id ? Number(q.id) : null
    })
    this.load()
  },

  _later(fn, ms) {
    const id = setTimeout(() => {
      if (this._alive) fn()
    }, ms)
    if (this._timers) this._timers.push(id)
    return id
  },

  onShow() {
    if (this.data.qrToken && this._qrExpireAt) {
      this._tickCountdown()
    }
    if (this._visited && this.data.id) {
      this.load(true)
    }
    this._visited = true
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  async load(silent) {
    if (!silent) this.setData({ loading: true, error: '' })
    try {
      if (!this.data.id) {
        const today = await schedule.today()
        if (!this._alive) return
        const items = Array.isArray(today) ? today : ((today && today.items) || [])
        if (!items.length) {
          this.setData({ loading: false, error: '今天没有可显示的课次' })
          return
        }
        this.setData({ id: items[0].id })
      }
      const d = (await schedule.detail(this.data.id)) || {}
      if (!this._alive) return
      const details = d.studentDetails || []
      const source = details.length ? details : (d.students || [])
      const rateWords = ['', '需加强', '待巩固', '良好', '优秀', '超棒']
      const roster = source.map((s, i) => {
        const rem = s.remainingHours != null ? Math.round(Number(s.remainingHours) * 10) / 10 : null
        const tot = s.totalHours != null ? Math.round(Number(s.totalHours) * 10) / 10 : null
        return {
          id: s.studentId != null ? s.studentId : s.id,
          name: s.realName || s.name || '学员',
          ini: String(s.realName || s.name || '学').slice(0, 1),
          att: A.attendanceText(s.attendanceStatus),
          attStatus: s.attendanceStatus != null ? s.attendanceStatus : 0,
          remainingHours: rem,
          totalHours: tot,
          lowHours: rem != null && rem <= 3,
          hasFeedback: !!s.feedbackId,
          feedbackHasFlower: !!s.feedbackHasFlower,
          hue: (i * 47 + 200) % 360,
          tilt: (i % 3 - 1) * 1.2,
          tapeL: 18 + ((i * 23) % 52),
          tapeR: (i % 3 - 1) * 2.4,
          tapeW: 46 + ((i * 11) % 21),
          tapeY: -12 + ((i * 5) % 7),
          z: (i % 2) + 1
        }
      })

      // 学生/家长端按角色精准匹配对应学员，避免班课盲取 roster[0] 串号
      let primaryStu = null
      if (this.data.role === 'student') {
        let myStuId = 0
        try {
          const ui = wx.getStorageSync('user_info') || {}
          myStuId = Number(ui.studentId) || 0
        } catch (e) {}
        if (myStuId) {
          primaryStu = roster.find((r) => Number(r.id) === myStuId) || null
        } else if (roster.length === 1) {
          primaryStu = roster[0]
        }
      } else if (this.data.role === 'parent') {
        const preferId = this._queryStudentId || getActiveChildId()
        if (preferId) {
          primaryStu = roster.find((r) => Number(r.id) === Number(preferId)) || null
        }
        if (!primaryStu && roster.length) {
          if (!Array.isArray(this._myChildIds)) {
            try {
              const kids = await parent.children()
              const arr = Array.isArray(kids) ? kids : ((kids && kids.items) || [])
              this._myChildIds = arr.map((c) => Number(c.studentId || c.id)).filter(Boolean)
            } catch (e) {
              this._myChildIds = []
            }
          }
          if (!this._alive) return
          if (this._myChildIds.length) {
            primaryStu = roster.find((r) => this._myChildIds.indexOf(Number(r.id)) !== -1) || null
          }
        }
        this._matchedStudentId = primaryStu ? Number(primaryStu.id) || 0 : 0
      } else {
        primaryStu = roster.length ? roster[0] : null
      }
      const remH = primaryStu && primaryStu.remainingHours != null ? primaryStu.remainingHours : null
      const totH = primaryStu && primaryStu.totalHours != null ? primaryStu.totalHours : null

      const hw = d.homework ? {
        id: d.homework.id,
        title: d.homework.title || '课后作业',
        deadline: d.homework.deadline ? A.mdhm(d.homework.deadline) : '',
        submittedCount: d.homework.submittedCount || 0,
        reviewedCount: d.homework.reviewedCount || 0,
        studentCount: d.homework.studentCount || 0
      } : null

      const feedbacks = (d.feedbacks || []).map((f) => {
        const r = Math.max(0, Math.min(5, Math.round(Number(f.rating) || 0)))
        const sName = f.studentName || '学员'
        const tName = f.teacherName || d.teacherName || '任课老师'
        const displayWho = this.data.role === 'teacher' ? sName : tName
        return {
          id: f.id,
          studentId: f.studentId,
          studentName: sName,
          teacherName: tName,
          ini: String(displayWho || '评').slice(0, 1),
          rating: r,
          stars: [1, 2, 3, 4, 5].map((v) => ({ v, on: v <= r })),
          rateWord: rateWords[r] || '',
          hasFlower: !!f.hasFlower,
          summary: f.summary || '',
          performance: f.performance || '',
          weakness: f.weakness || '',
          nextPlan: f.nextPlan || '',
          time: f.createdTime ? A.mdhm(f.createdTime) : ''
        }
      })

      const stNum = Number(d.status)
      // 以真实名单中的出勤/迟到人数为准，防止后端 signedCount 字段未及时同步导致「已签完仍显示未签到」
      const rosterSigned = roster.filter((r) => r.attStatus === 1 || r.attStatus === 2).length
      const cntNum = details.length ? roster.length : (d.studentCount != null ? Number(d.studentCount) : roster.length)
      const signedNum = details.length
        ? rosterSigned
        : (d.signedCount != null ? Number(d.signedCount) : rosterSigned)
      const unsignedNum = Math.max(0, cntNum - signedNum)
      const signedPct = cntNum > 0 ? Math.min(100, Math.round((signedNum / cntNum) * 100)) : 0
      const stKey = stNum === 1 ? 'wait' : (stNum === 2 ? 'live' : (stNum === 3 ? 'done' : 'void'))
      const stepIdx = stNum === 1 ? 0 : (stNum === 2 ? 1 : (stNum === 3 ? 2 : -1))
      const startDt = A.toLocal(d.startTime)
      const endDt = A.toLocal(d.endTime)
      const durMin = (startDt && endDt) ? Math.round((endDt.getTime() - startDt.getTime()) / 60000) : 0
      const durationText = durMin > 0 ? (durMin + ' 分钟') : ''

      this.setData({
        lesson: {
          id: d.id,
          s: A.hhmm(d.startTime),
          e: A.hhmm(d.endTime),
          date: A.ymd(d.startTime),
          n: d.courseName || '课程',
          subject: d.courseSubject || '',
          teacher: d.teacherName || '任课老师待定',
          r: d.location || '待定教室',
          lb: A.lessonStatusText(d.status),
          cls: A.lessonCls(d.status),
          st: stNum,
          stKey,
          stepIdx,
          durationText,
          cnt: cntNum,
          signed: signedNum,
          unsigned: unsignedNum,
          signedPct,
          remainingHours: remH,
          totalHours: totH,
          lowHours: remH != null && remH <= 3,
          homework: hw,
          note: (function () {
            const r = String(d.remark || '').trim()
            return /^[A-Z][A-Z0-9_]{5,}$/.test(r) ? '' : r
          })()
        },
        roster,
        feedbacks,
        opsNote: this.buildOpsNote(d.status, this.data.role),
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '课次加载失败' })
    }
  },

  /**
   * 操作引导文案。
   * 按钮区只呈现「此刻能做什么」，但老师/学生常常更想知道「为什么某些操作
   * 此刻不在」—— 补一行说明，把后端的真实闸门讲清楚（口径对齐
   * ScheduleService：开始仅限待上课、结束限待上课/进行中、取消禁进行中）。
   */
  buildOpsNote(status, role) {
    const isTeacher = role === 'teacher'
    if (isTeacher) {
      if (status === 1) return '开始上课后本节课进入「进行中」，将不能再挪课或取消排课。'
      if (status === 2) return '进行中的课次已锁定：不能再挪课或取消排课。'
      if (status === 3) return '本节课已结束，考勤已归档；课堂反馈仍可补充。'
      return '本节课已取消或已调整，无需再操作。'
    }
    // 学生 / 家长
    if (status === 1 || status === 2) return '请假需在开课前提交，逾期请直接联系老师。'
    if (status === 3) return '本节课已结束，考勤已归档。'
    return '本节课已取消或已调整，如有疑问请联系老师。'
  },

  startLesson() {
    if (this.data.starting) return
    this.setData({ starting: true })
    wx.showLoading({ title: '正在开课…', mask: true })
    schedule.start(this.data.id).then(() => {
      wx.hideLoading()
      this.setData({ starting: false })
      wx.showToast({ title: '已开始上课', icon: 'success' })
      this.load()
    }).catch((e) => {
      wx.hideLoading()
      this.setData({ starting: false })
      wx.showToast({ title: (e && e.message) || '开始上课失败', icon: 'none' })
    })
  },

  completeLesson() {
    if (this.data.completing || this._completingModal) return
    const l = this.data.lesson || {}
    const unsigned = Math.max(0, (l.cnt || 0) - (l.signed || 0))
    const content = unsigned > 0
      ? ('当前还有 ' + unsigned + ' 名学员未签到，结束后将自动标记缺勤，且无法再生成签到码。')
      : '本节学员已全部签到，确认结束上课并归档考勤吗？'
    this._completingModal = true
    wx.showModal({
      title: '结束本节课',
      content,
      confirmText: '确认结束',
      confirmColor: '#c7452a',
      success: (res) => {
        if (!res.confirm || this.data.completing) return
        this.setData({ completing: true })
        wx.showLoading({ title: '正在结束…', mask: true })
        // 先判定这是不是当天最后一节课，再结束——决定是否播放收工动画
        this.checkIsLastToday().catch(() => false).then((isLast) => {
          return schedule.complete(this.data.id).then(() => {
            wx.hideLoading()
            this.setData({ completing: false })
            wx.showToast({ title: '已结束上课', icon: 'success' })
            this.load()
            if (isLast) this.showLamp()
          })
        }).catch((e) => {
          wx.hideLoading()
          this.setData({ completing: false })
          wx.showToast({ title: (e && e.message) || '结束上课失败', icon: 'none' })
        })
      },
      complete: () => {
        this._completingModal = false
      }
    })
  },

  /** 今天是否还有更晚的课：只有「当天最后一节」结束才放收工动画 */
  /**
   * 这节课是不是「它自己那一天」的最后一节。
   * ⚠️ 必须按课次自身日期查，不能用 /api/schedules/today（那是「今天」）：
   * 老师完全可能在结束历史课次（补录、翻回 17 号操作），用今天查会让它永远匹配不上。
   */
  async checkIsLastToday() {
    // 只有老师本身才收工：管理员/超管看得到全机构的课，不该弹
    if (this.data.role !== 'teacher') return false
    try {
      const raw = (this.data.lesson && this.data.lesson.date) || ''
      const day = String(raw).slice(0, 10)
      if (!day || day.length < 10) return false
      const days = await schedule.calendar(day, day)
      const list = (days || []).reduce((acc, d) => acc.concat(d.schedules || []), [])
      const items = list.filter((x) => ![4, 5, 6].includes(Number(x.status)))
      if (!items.length) return false
      const latest = items.reduce((a, b) => (String(b.endTime) > String(a.endTime) ? b : a))
      return Number(latest.id) === Number(this.data.id)
    } catch (e) {
      return false
    }
  },

  /**
   * 播放收工动画。
   * 不加「一天一次」的限制——「最后一节」的身份是动态的：
   * 当天结束后又加了更晚的课，那一节结束时同样应触发。
   * 重复触发由 checkIsLastToday() 兜住（只有最晚那节才进这里）。
   */
  showLamp() {
    this._later(() => this.setData({ lampShow: true }), 420)
  },

  onLampClose() {
    this.setData({ lampShow: false })
  },

  async makeQr() {
    if (this._qrBusy) return
    // 守护：已完成(st=3)/已取消(st=4)的课次不再生成签到码。
    // 入口按钮已按状态隐藏，这里再挡一层，防止刷新弹窗、复用到别的入口时漏判。
    const st = this.data.lesson && this.data.lesson.st
    if (st === 3 || st === 4) {
      wx.showToast({
        title: st === 3 ? '本节课已结束，签到已归档' : '本节课已取消，无需签到',
        icon: 'none'
      })
      return
    }
    this._qrBusy = true
    try {
      const maxUseCount = Math.max(50, (this.data.roster || []).length * 2)
      const d = (await attendance.createQr({ scheduleId: this.data.id, expireSeconds: 300, maxUseCount })) || {}
      if (!this._alive) return
      const token = d.token || d.code || ''
      const qrText = 'teacherhub://attendance/' + token
      const fit = qrfit.fitSize(qrText, 200)
      const totalSec = Number(d.expireSeconds) || 300
      this.stopCountdown()
      // 一次 setData 同步打开弹层并预设完整 05:00，避免画布阻塞主线程导致直接跳到 4:58
      this.setData({
        qrToken: token,
        qrCodeId: d.qrCodeId || d.id || null,
        qrCourse: this.data.lesson ? this.data.lesson.n : '课程',
        qrImage: '',
        qrSize: fit.size,
        qrLeft: totalSec,
        qrLeftMin: Math.floor(totalSec / 60),
        qrLeftSec: totalSec % 60,
        qrCountdown: '05:00'
      })

      /** 离屏绘制 3x 高清二维码图，出图后再正式启动 5 分钟倒计时，彻底根治闪屏与跳秒 */
      const paint = (tag) => {
        if (!this._alive || !this.data.qrToken || this.data.qrImage) return
        try {
          drawQrcode({
            canvasId: 'qrcanvas',
            text: qrText,
            width: fit.size,
            height: fit.size,
            background: theme.qrColors().background,
            foreground: theme.qrColors().foreground,
            callback: () => {
              if (!this._alive || !this.data.qrToken) return
              wx.canvasToTempFilePath({
                canvasId: 'qrcanvas',
                x: 0,
                y: 0,
                width: fit.size,
                height: fit.size,
                destWidth: fit.size * 3,
                destHeight: fit.size * 3,
                success: (res) => {
                  if (!this._alive || !this.data.qrToken) return
                  this.setData({ qrImage: res.tempFilePath }, () => {
                    this.startCountdown(totalSec)
                  })
                },
                fail: (err2) => console.error('[lesson-detail] 二维码导出失败' + tag, err2)
              })
            }
          })
        } catch (err) {
          console.error('[lesson-detail] 二维码绘制失败' + tag, err)
        }
      }

      this._later(() => paint(''), 120)
      this._later(() => {
        if (this.data.qrToken && !this.data.qrImage) {
          paint('(重试)')
        }
      }, 650)
    } catch (e) {
      if (this._alive) wx.showToast({ title: (e && e.message) || '签到码生成失败', icon: 'none' })
    } finally {
      this._qrBusy = false
    }
  },

  /** 刷新：与 Web 端「刷新二维码」一致——重新生成并重绘 */
  refreshQr() {
    if (this.data.qrRefreshing) return
    this.setData({ qrRefreshing: true })
    this.makeQr().finally(() => this.setData({ qrRefreshing: false }))
  },

  /** 停用：与 Web 端「停用」一致——停用二维码并关闭弹窗 */
  disableQr() {
    if (this._disablingQr) return
    const id = this.data.qrCodeId
    const done = () => {
      this.closeQr()
      wx.showToast({ title: '二维码已停用', icon: 'none' })
    }
    if (!id) { done(); return }
    this._disablingQr = true
    wx.showLoading({ title: '停用中…', mask: true })
    attendance.disableQr(id).then(() => {
      wx.hideLoading()
      done()
    }).catch((e) => {
      wx.hideLoading()
      wx.showToast({ title: (e && e.message) || '停用失败', icon: 'none' })
    }).finally(() => {
      this._disablingQr = false
    })
  },

  closeQr() {
    this.stopCountdown()
    this.setData({ qrToken: '', qrLeft: 0, qrImage: '' })
  },

  /** 签到码倒计时：基于绝对过期时间戳计算，切后台回来不漂移 */
  _tickCountdown() {
    if (!this._alive || !this._qrExpireAt) return
    const left = Math.max(0, Math.round((this._qrExpireAt - Date.now()) / 1000))
    if (left <= 0) {
      this.stopCountdown()
      this.setData({ qrLeft: 0, qrLeftMin: 0, qrLeftSec: 0, qrCountdown: '00:00' })
      return
    }
    if (left === this.data.qrLeft) return
    const mm = Math.floor(left / 60)
    const ss = left % 60
    this.setData({
      qrLeft: left,
      qrLeftMin: mm,
      qrLeftSec: ss,
      qrCountdown: (mm < 10 ? '0' + mm : mm) + ':' + (ss < 10 ? '0' + ss : ss)
    })
  },

  startCountdown(sec) {
    this.stopCountdown()
    const total = Number(sec) || 300
    this._qrExpireAt = Date.now() + total * 1000
    this._tickCountdown()
    this._cdTimer = setInterval(() => this._tickCountdown(), 500)
  },

  stopCountdown() {
    if (this._cdTimer) {
      clearInterval(this._cdTimer)
      this._cdTimer = null
    }
    this._qrExpireAt = 0
  },

  onUnload() {
    this._alive = false
    this.stopCountdown()
    if (this._timers) {
      this._timers.forEach((t) => clearTimeout(t))
      this._timers = []
    }
  },

  /** 老师手动签到：POST /attendance/sign-in（与 Web 端考勤表同接口） */
  signStudent(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const id = Number(ds.id)
    const name = ds.name || '学员'
    // 已签到（出勤/迟到）不可再点
    const stu = this.data.roster.find((r) => Number(r.id) === id)
    if (stu && (stu.attStatus === 1 || stu.attStatus === 2)) {
      wx.showToast({ title: name + ' 已签到', icon: 'none' })
      return
    }
    if (!id) {
      wx.showToast({ title: '学员信息缺失，请刷新', icon: 'none' })
      return
    }
    if (this._signing) return
    this._signing = true
    wx.showToast({ title: '正在签到…', icon: 'none', duration: 800 })
    if (!attendance || typeof attendance.signIn !== 'function') {
      this._signing = false
      wx.showToast({ title: '签到接口不可用', icon: 'none' })
      return
    }
    attendance.signIn({ scheduleId: Number(this.data.id), studentId: id, status: 1 }).then(() => {
      this._signing = false
      if (!this._alive) return
      // 乐观更新：立即把该学生置为已签到，并同步重算顶部已签/未签人数与进度条
      const idx = this.data.roster.findIndex((r) => Number(r.id) === id)
      if (idx >= 0) {
        const nextRoster = this.data.roster.slice()
        nextRoster[idx] = Object.assign({}, nextRoster[idx], { attStatus: 1, att: '出勤' })
        const nextSigned = nextRoster.filter((r) => r.attStatus === 1 || r.attStatus === 2).length
        const totalCnt = (this.data.lesson && this.data.lesson.cnt) ? this.data.lesson.cnt : nextRoster.length
        const nextUnsigned = Math.max(0, totalCnt - nextSigned)
        const nextPct = totalCnt > 0 ? Math.min(100, Math.round((nextSigned / totalCnt) * 100)) : 0
        this.setData({
          ['roster[' + idx + '].attStatus']: 1,
          ['roster[' + idx + '].att']: '出勤',
          'lesson.signed': nextSigned,
          'lesson.unsigned': nextUnsigned,
          'lesson.signedPct': nextPct
        })
      }
      wx.showToast({ title: name + ' 已签到', icon: 'none' })
      this._later(() => this.load(true), 400)
    }).catch((err) => {
      this._signing = false
      console.error('[lesson-detail] 签到失败', err)
      // 失败用弹窗（toast 可能被后续加载覆盖），完整展示后端 message
      wx.showModal({
        title: '签到失败',
        content: (err && err.message) || '请稍后重试',
        showCancel: false,
        confirmText: '知道了'
      })
    })
  },

  noop() {},

  /**
   * 取消排课（教师）：自建弹层填写取消原因（必填）。
   * 不用 wx.showModal({editable:true}) —— 那是系统弹窗，与手账纸面语言割裂，
   * 且各家 ROM 的输入框行为不一致；这里复用挪课弹层的纸面样式，顺带把
   * 「取消会发生什么」讲清楚（后端会把原因同步通知学员与家长）。
   */
  cancelLesson() {
    if (this.data.role !== 'teacher') return
    if (this.data.cxSaving) return
    const d = this.data.lesson || {}
    this.setData({
      cxShow: true,
      cxReason: '',
      cxCourse: d.n || '课程',
      cxWhen: [d.date, d.s, d.e].filter(Boolean).join(' '),
      cxCnt: d.cnt || 0
    })
  },

  closeCx() {
    if (this.data.cxSaving) return
    this.setData({ cxShow: false, cxReason: '' })
  },

  onCxReason(e) { this.setData({ cxReason: e.detail.value }) },

  submitCx() {
    const d = this.data
    if (d.cxSaving) return
    const reason = String(d.cxReason || '').trim()
    if (!reason) {
      wx.showToast({ title: '请填写取消原因', icon: 'none' })
      return
    }
    this.setData({ cxSaving: true })
    // ⚠️ reason 必须是字符串：后端 CancelInput.Reason 是 [Required] string，
    //    传对象会让 $.reason 变成对象，反序列化直接报
    //    "The JSON value could not be converted to System.String"
    schedule.cancel(d.id, reason).then(() => {
      if (!this._alive) return
      this.setData({ cxSaving: false, cxShow: false })
      wx.showToast({ title: '已取消排课', icon: 'none' })
      this._later(() => wx.navigateBack(), 600)
    }).catch((e) => {
      if (!this._alive) return
      this.setData({ cxSaving: false })
      wx.showToast({ title: (e && e.message) || '取消失败', icon: 'none' })
    })
  },

  /** 挪课：弹层选新时间 + 原因（必填），提交 reschedule */
  goReschedule() {
    if (this.data.role !== 'teacher') return
    const d = this.data.lesson || {}
    const today = new Date()
    const pad = (v) => (v < 10 ? '0' + v : '' + v)
    this.setData({
      rsShow: true,
      rsCourse: d.n || '课程',
      rsDate: d.date || today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate()),
      rsStart: d.s || '10:00',
      rsEnd: d.e || '11:30',
      rsReason: ''
    })
  },

  closeRs() {
    if (this.data.rsSaving) return
    this.setData({ rsShow: false })
  },

  onRsDate(e) { this.setData({ rsDate: e.detail.value }) },
  onRsStart(e) { this.setData({ rsStart: e.detail.value }) },
  onRsEnd(e) { this.setData({ rsEnd: e.detail.value }) },
  onRsReason(e) { this.setData({ rsReason: e.detail.value }) },

  submitRs() {
    const d = this.data
    if (d.rsSaving) return
    if (!d.rsDate || !d.rsStart || !d.rsEnd) {
      wx.showToast({ title: '请选择新的上课时间', icon: 'none' })
      return
    }
    if (!d.rsReason.trim()) {
      wx.showToast({ title: '请填写调课原因', icon: 'none' })
      return
    }
    const startDt = new Date(d.rsDate.replace(/-/g, '/') + ' ' + d.rsStart)
    const endDt = new Date(d.rsDate.replace(/-/g, '/') + ' ' + d.rsEnd)
    if (isNaN(startDt.getTime()) || isNaN(endDt.getTime()) || endDt.getTime() <= startDt.getTime()) {
      wx.showToast({ title: '结束时间需晚于开始时间', icon: 'none' })
      return
    }
    this.setData({ rsSaving: true })
    // 后端契约 UTC（doc 44.1）：本地时间 → Date → toISOString
    const startIso = startDt.toISOString()
    const endIso = endDt.toISOString()
    schedule.reschedule(d.id, {
      newStartTime: startIso,
      newEndTime: endIso,
      location: d.lesson ? d.lesson.r : '',
      reason: d.rsReason.trim()
    }).then(() => {
      if (!this._alive) return
      this.setData({ rsSaving: false, rsShow: false })
      wx.showToast({ title: '已提交挪课', icon: 'none' })
      this.load()
    }).catch((e) => {
      if (!this._alive) return
      this.setData({ rsSaving: false })
      wx.showToast({ title: (e && e.message) || '挪课提交失败', icon: 'none' })
    })
  },

  goLeave() {
    wx.navigateTo({ url: '/pages/leave-apply/leave-apply?scheduleId=' + this.data.id })
  },

  goNote() {
    wx.navigateTo({ url: '/pages/lesson-note/lesson-note?id=' + this.data.id })
  },

  goHomework() {
    const hw = this.data.lesson && this.data.lesson.homework
    if (!hw || !hw.id) return
    const targetStuId = this._matchedStudentId || this._queryStudentId || getActiveChildId()
    const qs = this.data.role === 'parent' && targetStuId
      ? ('?id=' + hw.id + '&studentId=' + targetStuId)
      : ('?id=' + hw.id)
    wx.navigateTo({ url: '/pages/hw-detail/hw-detail' + qs })
  },

  goStudent(e) {
    if (this.data.role !== 'teacher') return
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/pages/student-detail/student-detail?id=' + id })
  }
})

