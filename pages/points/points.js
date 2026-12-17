const { getRole } = require('../../utils/role')
/**
 * 积分管理页面
 * 里程表进位计数器遵循 Motion Prompt #1-253 · MIT License (c) 2026 Lorenzo Cabra · https://github.com/cabralorenzo/bencho
 */
const haptic = require('../../utils/haptic')
const { points, file } = require('../../utils/api')
const tabNav = require('../../utils/tab-nav')
const A = require('../../utils/adapter')

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function fmtNum(v, withPlus) {
  const n = Math.round((Number(v) || 0) * 10) / 10
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1)
  return withPlus && n > 0 ? '+' + s : s
}

function fmtShortTime(raw) {
  if (!raw) return ''
  const d = A.toLocal(raw)
  if (!d) return String(raw).slice(5, 16).replace('T', ' ')
  const pad = (x) => (x < 10 ? '0' + x : '' + x)
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
}

function fmtLessonSlot(start, end) {
  if (!start) return ''
  const s = A.toLocal(start)
  if (!s) return ''
  const pad = (x) => (x < 10 ? '0' + x : '' + x)
  const datePart = (s.getMonth() + 1) + '月' + s.getDate() + '日 ' + WEEKDAYS[s.getDay()]
  const timePart = pad(s.getHours()) + ':' + pad(s.getMinutes())
  if (end) {
    const e = A.toLocal(end)
    if (e) {
      return datePart + ' ' + timePart + '–' + pad(e.getHours()) + ':' + pad(e.getMinutes())
    }
  }
  return datePart + ' ' + timePart
}

function srcTagClass(sourceType) {
  if (sourceType === 1) return 'info'
  if (sourceType === 2) return 'ok'
  if (sourceType === 3) return 'bad'
  if (sourceType === 4) return 'warn'
  return ''
}

function genderMeta(g) {
  const n = Number(g)
  if (n === 1) return { cls: 'male', label: '男' }
  if (n === 2) return { cls: 'female', label: '女' }
  return { cls: 'neutral', label: '' }
}

function enrichRecord(r) {
  const gm = genderMeta(r.studentGender)
  const rating = Number(r.rating) || 0
  const clampedRating = rating > 0 ? Math.min(5, Math.max(1, rating)) : 0
  const srcTag = srcTagClass(r.sourceType)
  return Object.assign({}, r, {
    initial: String(r.studentName || '学').slice(0, 1),
    genderClass: gm.cls,
    srcTag,
    srcBar: srcTag || 'info',
    deltaText: fmtNum(r.points, true),
    balanceText: fmtNum(r.balanceAfter, false),
    timeText: fmtShortTime(r.createdTime),
    lessonSlot: fmtLessonSlot(r.lessonStartTime, r.lessonEndTime),
    ratingStars: clampedRating > 0 ? '★'.repeat(clampedRating) : '',
    ratingDim: clampedRating > 0 ? '★'.repeat(5 - clampedRating) : ''
  })
}

Page({
  data: {
    denied: false,
    tab: 0,
    tabs: ['学员积分', '全部明细'],
    tabCounts: [null, null],
    statusFilter: 'all',
    statusFilters: [
      { v: 'all', t: '全部学员' },
      { v: 'redeemable', t: '可兑礼物' },
      { v: 'near', t: '即将达标' },
      { v: 'negative', t: '负分关注' }
    ],
    sourceFilter: 0,
    sourceFilters: [
      { v: 0, t: '全部' },
      { v: 1, t: '课后反馈' },
      { v: 23, t: '手动调分' },
      { v: 4, t: '兑换礼物' }
    ],
    loading: true,
    error: '',
    submitting: false,
    threshold: 30,
    keyword: '',
    overview: {
      totalStudents: 0,
      redeemableCount: 0,
      totalPoints: 0,
      totalPointsText: '0',
      totalRedeemedCount: 0
    },
    items: [],
    displayItems: [],
    allRecords: [],

    // 弹层 1：单学员纯明细
    ledgerOpen: false,
    ledgerLoading: false,
    ledger: null,

    // 弹层 2：里程表进位计数器（-5.0 ~ +5.0，步长 0.5）
    adjustOpen: false,
    activeStudent: null,
    adjustDelta: 0.5,
    adjustDeltaText: '+0.5',
    adjustDeltaAbs: '0.5',
    adjustAfterText: '0.5',
    adjustRemark: '',
    odDigits: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    odSign: '+',
    odIntIndex: 0,
    odDecIndex: 5,
    odPress: 0,
    odFast: false,

    // 弹层 3：兑换礼物
    redeemOpen: false,
    redeemAfterText: '0',
    giftName: '',
    hasSigned: false
  },

  onLoad() {
    this._alive = true
    this._reqId = 0
    this._ledgerSeq = 0
    this._signTimer = null
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    this.loadCurrent()
  },

  onUnload() {
    this._alive = false
    this.stopOdHold()
    if (this._signTimer) {
      clearTimeout(this._signTimer)
      this._signTimer = null
    }
  },

  onPullDownRefresh() {
    if (this.data.denied) { wx.stopPullDownRefresh(); return }
    this.loadCurrent().finally(() => wx.stopPullDownRefresh())
  },

  noop() {},

  retry() {
    this.loadCurrent()
  },

  switchTab(e) {
    const tab = Number(e.currentTarget.dataset.i)
    if (tab === this.data.tab) return
    haptic.light && haptic.light()
    this.setData({ tab })
    this.loadCurrent()
  },

  onStatusFilter(e) {
    const v = e.currentTarget.dataset.v
    if (v === this.data.statusFilter) return
    haptic.light && haptic.light()
    this.setData({ statusFilter: v }, () => this.applyStatusFilter())
  },

  computeFilteredItems(all, f, threshold) {
    const list = all || []
    if (f === 'redeemable') {
      return list.filter((x) => x.canRedeem)
    }
    if (f === 'near') {
      return list.filter((x) => !x.canRedeem && (x.totalPoints || 0) >= Math.max(0, threshold - 10))
    }
    if (f === 'negative') {
      return list.filter((x) => (x.totalPoints || 0) < 0)
    }
    return list
  },

  applyStatusFilter() {
    const out = this.computeFilteredItems(this.data.items, this.data.statusFilter, this.data.threshold || 30)
    this.setData({ displayItems: out })
  },

  onSourceFilter(e) {
    const v = Number(e.currentTarget.dataset.v)
    if (v === this.data.sourceFilter) return
    haptic.light && haptic.light()
    this.setData({ sourceFilter: v })
    this.loadAllRecords()
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value || '' })
  },

  onSearch() {
    this.loadCurrent()
  },

  clearKeyword() {
    this.setData({ keyword: '' })
    this.loadCurrent()
  },

  loadCurrent() {
    if (this.data.tab === 1) {
      return this.loadAllRecords()
    }
    return this.loadOverview()
  },

  async loadOverview() {
    const reqId = ++this._reqId
    this.setData({ loading: true, error: '' })
    try {
      const res = await points.overview({
        keyword: this.data.keyword.trim() || undefined
      })
      if (!this._alive || reqId !== this._reqId) return
      const threshold = res.redeemThreshold || 30
      const list = (res.items || []).map((x) => {
        const gm = genderMeta(x.gender)
        const curCap = Math.max(0, Math.min(x.totalPoints || 0, threshold))
        return Object.assign({}, x, {
          initial: String(x.realName || '学').slice(0, 1),
          genderClass: gm.cls,
          genderLabel: gm.label,
          totalText: fmtNum(x.totalPoints, false),
          feedbackText: fmtNum(x.feedbackPoints, true),
          manualText: fmtNum(x.manualPoints, true),
          progressText: fmtNum(curCap, false) + '/' + threshold,
          lastTimeText: fmtShortTime(x.lastChangeTime)
        })
      })
      const counts = this.data.tabCounts.slice()
      counts[0] = res.totalStudents || 0
      const displayItems = this.computeFilteredItems(list, this.data.statusFilter, threshold)
      this.setData({
        threshold,
        overview: {
          totalStudents: res.totalStudents || 0,
          redeemableCount: res.redeemableCount || 0,
          totalPoints: res.totalPoints || 0,
          totalPointsText: fmtNum(res.totalPoints || 0, false),
          totalRedeemedCount: res.totalRedeemedCount || 0
        },
        tabCounts: counts,
        items: list,
        displayItems,
        loading: false
      })
      if (counts[1] == null) {
        points.allRecords({
          keyword: this.data.keyword.trim() || undefined,
          sourceType: this.data.sourceFilter || undefined,
          page: 1,
          pageSize: 1
        }).then((r) => {
          if (!this._alive) return
          const nextCounts = this.data.tabCounts.slice()
          nextCounts[1] = (r && typeof r.total === 'number') ? r.total : ((r && r.items && r.items.length) || 0)
          this.setData({ tabCounts: nextCounts })
        }).catch(() => {})
      }
    } catch (err) {
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ loading: false, error: (err && err.message) || '加载积分失败' })
    }
  },

  async loadAllRecords() {
    const reqId = ++this._reqId
    this.setData({ loading: true, error: '' })
    try {
      const res = await points.allRecords({
        keyword: this.data.keyword.trim() || undefined,
        sourceType: this.data.sourceFilter || undefined,
        page: 1,
        pageSize: 100
      })
      if (!this._alive || reqId !== this._reqId) return
      const list = (res.items || []).map(enrichRecord)
      const counts = this.data.tabCounts.slice()
      counts[1] = res.total || list.length
      this.setData({
        allRecords: list,
        tabCounts: counts,
        loading: false
      })
    } catch (err) {
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ loading: false, error: (err && err.message) || '加载积分明细失败' })
    }
  },

  findItem(studentId) {
    return (this.data.items || []).find((x) => String(x.studentId) === String(studentId)) || null
  },

  closeModals() {
    this.stopOdHold()
    this.setData({ ledgerOpen: false, adjustOpen: false, redeemOpen: false })
  },

  // ── 单学员积分明细（纯查看） ───────────────────────────────────────────────
  async openLedger(e) {
    const id = e.currentTarget.dataset.id
    const stu = this.findItem(id)
    haptic.light && haptic.light()
    this.setData({
      ledgerOpen: true,
      ledgerLoading: true,
      activeStudent: stu,
      ledger: null
    })
    await this.fetchLedger(id, stu)
  },

  async fetchLedger(studentId, stuFallback) {
    const seq = ++this._ledgerSeq
    this.setData({ ledgerLoading: true })
    try {
      const res = await points.records(studentId, { page: 1, pageSize: 100 })
      if (!this._alive || seq !== this._ledgerSeq) return
      const gm = stuFallback ? { cls: stuFallback.genderClass } : genderMeta(res.gender)
      const enriched = Object.assign({}, res, {
        initial: String(res.realName || '学').slice(0, 1),
        genderClass: gm.cls,
        totalText: fmtNum(res.totalPoints, false),
        items: (res.items || []).map(enrichRecord)
      })
      this.setData({ ledger: enriched })
    } catch (err) {
      if (!this._alive || seq !== this._ledgerSeq) return
      wx.showToast({ title: (err && err.message) || '加载明细失败', icon: 'none' })
    } finally {
      if (this._alive && seq === this._ledgerSeq) {
        this.setData({ ledgerLoading: false })
      }
    }
  },

  previewSig(e) {
    const url = e.currentTarget.dataset.url
    if (url) wx.previewImage({ urls: [url], current: url })
  },

  // ── 手动调分：Motion Prompt #1-253 里程表进位计数器（-5.0 ~ +5.0，步长 0.5） ──
  openAdjust(e) {
    const stu = this.findItem(e.currentTarget.dataset.id)
    if (!stu) return
    haptic.light && haptic.light()
    this.stopOdHold()
    const initDelta = 0.5
    this.setData({
      ledgerOpen: false,
      redeemOpen: false,
      adjustOpen: true,
      activeStudent: stu,
      adjustRemark: '',
      odPress: 0,
      odFast: false
    })
    this.applyOdValue(initDelta, stu.totalPoints || 0, false)
  },

  applyOdValue(nextVal, basePoints, isFast) {
    const clamped = Math.max(-5, Math.min(5, Math.round(nextVal * 2) / 2))
    const abs10 = Math.round(Math.abs(clamped) * 10)
    const intIdx = Math.floor(abs10 / 10)
    const decIdx = abs10 % 10
    const curBase = typeof basePoints === 'number' ? basePoints : ((this.data.activeStudent && this.data.activeStudent.totalPoints) || 0)
    const after = Math.round((curBase + clamped) * 10) / 10
    this.setData({
      adjustDelta: clamped,
      adjustDeltaText: fmtNum(clamped, true),
      adjustDeltaAbs: fmtNum(Math.abs(clamped), false),
      adjustAfterText: fmtNum(after, false),
      odSign: clamped > 0 ? '+' : clamped < 0 ? '−' : '',
      odIntIndex: intIdx,
      odDecIndex: decIdx,
      odFast: !!isFast
    })
  },

  stepOdometer(dir, isFast) {
    const next = Math.round((this.data.adjustDelta + dir * 0.5) * 10) / 10
    if (next < -5 || next > 5) {
      this.stopOdHold()
      return
    }
    haptic.light && haptic.light()
    this.applyOdValue(next, undefined, isFast)
  },

  onOdTouchStart(e) {
    const dir = Number(e.currentTarget.dataset.dir)
    if (dir !== 1 && dir !== -1) return
    if ((dir === -1 && this.data.adjustDelta <= -5) || (dir === 1 && this.data.adjustDelta >= 5)) return
    this.stopOdHold()
    this._odDir = dir
    this._odStart = Date.now()
    this.setData({ odPress: dir })
    this.stepOdometer(dir, false)

    // 380 ms 后开始连发，先每 90 ms 一次，按住满 900 ms 后每 55 ms 一次
    this._odDelayTimer = setTimeout(() => {
      if (this._odDir !== dir) return
      const runLoop = () => {
        if (this._odDir !== dir) return
        const held = Date.now() - this._odStart
        const interval = held > 900 ? 55 : 90
        this.stepOdometer(dir, true)
        if (this._odDir === dir) {
          this._odRepeatTimer = setTimeout(runLoop, interval)
        }
      }
      runLoop()
    }, 380)
  },

  onOdTouchEnd() {
    this.stopOdHold()
  },

  stopOdHold() {
    this._odDir = 0
    if (this._odDelayTimer) {
      clearTimeout(this._odDelayTimer)
      this._odDelayTimer = null
    }
    if (this._odRepeatTimer) {
      clearTimeout(this._odRepeatTimer)
      this._odRepeatTimer = null
    }
    if (this.data.odPress !== 0 || this.data.odFast) {
      this.setData({ odPress: 0, odFast: false })
    }
  },

  onAdjustRemark(e) {
    this.setData({ adjustRemark: e.detail.value || '' })
  },

  async submitAdjust() {
    if (this.data.submitting) return
    const stu = this.data.activeStudent
    const delta = Math.round(this.data.adjustDelta * 10) / 10
    if (delta === 0) {
      return wx.showToast({ title: '请拨动计数器选择非 0 分值', icon: 'none' })
    }
    if (Math.abs(delta) > 5) {
      return wx.showToast({ title: '单次加减分不能超过 ±5 分', icon: 'none' })
    }
    const remark = (this.data.adjustRemark || '').trim()
    if (!remark) {
      return wx.showToast({ title: '请输入加减分备注', icon: 'none' })
    }
    this.setData({ submitting: true })
    try {
      await points.adjust({ studentId: stu.studentId, points: delta, remark })
      haptic.medium && haptic.medium()
      wx.showToast({ title: delta > 0 ? '加分成功' : '扣分成功', icon: 'success' })
      this.setData({ adjustOpen: false })
      await this.loadCurrent()
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },

  // ── 兑换礼物（扣 30 分 + 学生手写签名） ──────────────────────────────────────
  openRedeem(e) {
    const stu = this.findItem(e.currentTarget.dataset.id)
    if (!stu) return
    const threshold = this.data.threshold
    if ((stu.totalPoints || 0) < threshold) {
      const diff = fmtNum(threshold - (stu.totalPoints || 0), false)
      return wx.showToast({ title: '积分不足 ' + threshold + ' 分，还差 ' + diff + ' 分', icon: 'none' })
    }
    haptic.light && haptic.light()
    this.setData(
      {
        ledgerOpen: false,
        adjustOpen: false,
        redeemOpen: true,
        activeStudent: stu,
        redeemAfterText: fmtNum((stu.totalPoints || 0) - threshold, false),
        giftName: '',
        hasSigned: false
      },
      () => {
        if (this._signTimer) clearTimeout(this._signTimer)
        this._signTimer = setTimeout(() => {
          this._signTimer = null
          if (this._alive) this.initSignCanvas()
        }, 120)
      }
    )
  },

  onGiftName(e) {
    this.setData({ giftName: e.detail.value || '' })
  },

  initSignCanvas() {
    const query = wx.createSelectorQuery().in(this)
    query.select('#studentSignCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return
      const canvas = res[0].node
      const dpr = wx.getSystemInfoSync().pixelRatio || 2
      canvas.width = Math.round(res[0].width * dpr)
      canvas.height = Math.round(res[0].height * dpr)
      const ctx = canvas.getContext('2d')
      ctx.scale(dpr, dpr)
      ctx.fillStyle = '#f5efe3'
      ctx.fillRect(0, 0, res[0].width, res[0].height)
      ctx.strokeStyle = '#1B2A6B'
      ctx.lineWidth = 3.2
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      this._signCanvas = canvas
      this._signCtx = ctx
      this._signSize = { w: res[0].width, h: res[0].height }
    })
  },

  clearSignCanvas() {
    if (this._signCtx && this._signSize) {
      this._signCtx.fillStyle = '#f5efe3'
      this._signCtx.fillRect(0, 0, this._signSize.w, this._signSize.h)
      this._signCtx.strokeStyle = '#1B2A6B'
    }
    this.setData({ hasSigned: false })
  },

  onSignStart(e) {
    if (!this._signCtx || !e.touches || !e.touches[0]) return
    const t = e.touches[0]
    this._signCtx.beginPath()
    this._signCtx.moveTo(t.x, t.y)
    this._lastPt = { x: t.x, y: t.y }
    if (!this.data.hasSigned) this.setData({ hasSigned: true })
  },

  onSignMove(e) {
    if (!this._signCtx || !e.touches || !e.touches[0]) return
    const t = e.touches[0]
    const last = this._lastPt || t
    const midX = (last.x + t.x) / 2
    const midY = (last.y + t.y) / 2
    this._signCtx.quadraticCurveTo(last.x, last.y, midX, midY)
    this._signCtx.stroke()
    this._signCtx.beginPath()
    this._signCtx.moveTo(midX, midY)
    this._lastPt = { x: t.x, y: t.y }
  },

  onSignEnd() {
    this._lastPt = null
  },

  exportSignTempFile() {
    return new Promise((resolve, reject) => {
      if (!this._signCanvas) return reject(new Error('签名画板未就绪'))
      wx.canvasToTempFilePath({
        canvas: this._signCanvas,
        fileType: 'png',
        quality: 0.9,
        success: (res) => resolve(res.tempFilePath),
        fail: reject
      })
    })
  },

  async submitRedeem() {
    if (this.data.submitting) return
    if (!this.data.hasSigned) {
      return wx.showToast({ title: '请让学生先手写签名确认', icon: 'none' })
    }
    const stu = this.data.activeStudent
    this.setData({ submitting: true })
    try {
      const tempPath = await this.exportSignTempFile()
      let signatureUrl = ''
      try {
        const uploaded = await file.upload(tempPath)
        signatureUrl = (uploaded && (uploaded.viewUrl || uploaded.url)) || ''
      } catch (uploadErr) {
        const fs = wx.getFileSystemManager()
        const b64 = fs.readFileSync(tempPath, 'base64')
        signatureUrl = 'data:image/png;base64,' + b64
      }
      if (!signatureUrl) {
        throw new Error('签名保存失败，请重试')
      }

      await points.redeem({
        studentId: stu.studentId,
        giftName: (this.data.giftName || '').trim() || undefined,
        signatureUrl
      })
      haptic.medium && haptic.medium()
      wx.showToast({ title: '兑换成功，已扣 ' + this.data.threshold + ' 分', icon: 'success' })
      this.setData({ redeemOpen: false })
      await this.loadCurrent()
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '兑换失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
