const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const { homework } = require('../../utils/api')
const A = require('../../utils/adapter')

const QUICK_COMMENTS = ['完成认真', '书写工整', '思路清晰', '记得订正']
const two = (n) => (n < 10 ? '0' + n : String(n))

function mimeKind(mime, name) {
  const m = (mime || '').toLowerCase()
  const n = (name || '').toLowerCase()
  if (m.indexOf('image') === 0 || /\.(png|jpe?g|gif|webp|bmp)$/.test(n)) return 'image'
  if (m.indexOf('video') === 0 || /\.(mp4|mov|m4v|avi|3gp)$/.test(n)) return 'video'
  if (m.indexOf('audio') === 0 || /\.(mp3|m4a|aac|wav|amr)$/.test(n)) return 'audio'
  return 'file'
}

/** 字节数 → 可读大小 */
function fmtSize(n) {
  const v = Number(n) || 0
  if (v < 1024) return v + ' B'
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB'
  return (v / 1024 / 1024).toFixed(1) + ' MB'
}

/** 截止倒计时文案：截止时间 - 现在 */
function countdownText(iso) {
  if (!iso) return ''
  // 后端是 UTC（带 Z）：直接交给 new Date 解析，getTime() 已是绝对时刻；
  // 手工 replace('T',' ')+换斜杠会丢掉 Z，deadline 会整体偏 8 小时
  const dl = A.toLocal(iso)
  if (!dl || isNaN(dl.getTime())) return ''
  const diff = dl.getTime() - Date.now()
  if (diff <= 0) return '已过期'
  const h = Math.floor(diff / 3600000)
  if (h < 1) return '剩 ' + Math.max(1, Math.floor(diff / 60000)) + ' 分钟'
  if (h < 48) return '剩 ' + h + ' 小时'
  return '剩 ' + Math.floor(h / 24) + ' 天'
}

function clockText(iso) {
  const d = A.toLocal(iso)
  if (!d || isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  return sameDay ? A.hhmm(iso) : A.mdhm(iso)
}

function mapFile(f) {
  return {
    id: f.id,
    name: f.fileName || '附件',
    url: f.viewUrl || f.fileUrl,
    type: mimeKind(f.mimeType, f.fileName),
    size: fmtSize(f.size)
  }
}

function fileSummary(files) {
  const c = { image: 0, video: 0, audio: 0, file: 0 }
  files.forEach((f) => { c[f.type] = (c[f.type] || 0) + 1 })
  const parts = []
  if (c.image) parts.push(c.image + ' 张图')
  if (c.video) parts.push(c.video + ' 段视频')
  if (c.audio) parts.push(c.audio + ' 段录音')
  if (c.file) parts.push(c.file + ' 个文件')
  return parts.length ? parts.join(' · ') : '无附件'
}

function buildQuick(comment) {
  const c = comment || ''
  return QUICK_COMMENTS.map((t) => ({ t, on: c.indexOf(t) >= 0 }))
}

const RATE_WORDS = ['还没评', '要加油', '需订正', '合格', '不错', '太棒了']

/** 1–5 星；旧数据若是百分制，按满分折算，避免出现 90 颗星 */
function starsOf(score, max) {
  if (score === null || score === undefined || score === '') return 0
  const s = Number(score)
  if (!isFinite(s)) return 0
  const m = Number(max)
  // 1–5 直接当星数（新数据满分就是 5，旧作业也按 1–5 星存）；更大的旧分数才折算
  const n = s >= 1 && s <= 5
    ? Math.round(s)
    : (m > 5 ? Math.round((s / m) * 5) : Math.round(s))
  return Math.max(0, Math.min(5, n))
}

function rateView(n) {
  const v = Math.max(0, Math.min(5, Math.round(Number(n) || 0)))
  return {
    rateList: [1, 2, 3, 4, 5].map((x) => ({ v: x, on: x <= v })),
    rateWord: RATE_WORDS[v]
  }
}

function nextPending(queue, from) {
  for (let i = from + 1; i < queue.length; i++) if (!queue[i].reviewed) return i
  for (let i = 0; i < queue.length; i++) if (!queue[i].reviewed && i !== from) return i
  return -1
}

Page({
  data: {
    role: 'student',
    id: null,
    loading: true,
    error: '',
    hw: null,
    req: '',
    mySubmission: null,
    content: '',
    files: [],
    submitting: false,
    recording: false,
    playingId: 0,

    // 老师：批改工作台
    queue: [],
    cur: null,
    curIdx: -1,
    curPos: 0,
    pendingCount: 0,
    total: 0,
    missing: [],
    missingText: '',
    missWhen: '',
    scoreOn: true,
    maxScore: null,
    rating: 0,
    rateList: rateView(0).rateList,
    rateWord: rateView(0).rateWord,
    comment: '',
    quickList: buildQuick(''),
    ctaText: '',
    saving: false
  },

  onLoad(q) {
    this._alive = true
    this._reqId = 0
    this._uploadingCount = 0
    this._drafts = {}
    this.setData({
      role: getRole() || 'student',
      id: q && q.id ? Number(q.id) : null
    })
    this.load()
  },

  onHide() {
    this.stopAudio()
    if (this._rec && this.data.recording) {
      try { this._rec.stop() } catch (e) {}
    }
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  onUnload() {
    this._alive = false
    this.stopAudio()
    if (this._rec && this.data.recording) {
      try { this._rec.stop() } catch (e) {}
    }
    this._rec = null
    if (this._stampTimer) { clearTimeout(this._stampTimer); this._stampTimer = null }
    if (this._flipTimer) { clearTimeout(this._flipTimer); this._flipTimer = null }
    if (this._uploadingCount > 0) {
      this._uploadingCount = 0
      try { wx.hideLoading() } catch (e) {}
    }
  },

  async load() {
    const reqId = ++this._reqId
    const prevSub = this.data.cur ? this.data.cur.submissionId : 0
    this._drafts = {}
    this.setData({ loading: true, error: '' })
    try {
      if (!this.data.id) {
        const res = this.data.role === 'teacher'
          ? await homework.list({ page: 1, pageSize: 1 })
          : await homework.todo({})
        if (!this._alive || reqId !== this._reqId) return
        const items = (res && res.items) || []
        if (!items.length) {
          this.setData({ loading: false, error: '没有可显示的作业' })
          return
        }
        this.setData({ id: items[0].id })
      }
      const d = (await homework.detail(this.data.id)) || {}
      if (!this._alive || reqId !== this._reqId) return
      const isTeacher = this.data.role === 'teacher'
      const hw = A.toHomework(d, this.data.role)
      const cd = countdownText(d.deadline)
      // 学生/家长看自己的截止倒计时；老师的倒计时只挂在「还没交」那条提醒上
      const hwView = Object.assign({}, hw, {
        countdown: !isTeacher && (d.myStatus || 0) < 2 ? cd : ''
      })

      if (!isTeacher) {
        const sub = d.mySubmission
        const stars = sub ? starsOf(sub.score, d.maxScore) : 0
        this.setData({
          hw: hwView,
          req: d.content || '',
          mySubmission: sub ? {
            content: sub.content || '',
            time: A.ymdhm(sub.submitTime),
            score: sub.score,
            rating: stars,
            stars: rateView(stars).rateList,
            rateWord: RATE_WORDS[stars],
            hasReview: (sub.score !== null && sub.score !== undefined) || !!sub.comment,
            comment: sub.comment || '',
            files: (sub.files || []).map(mapFile)
          } : null,
          loading: false
        })
        return
      }

      const subs = (await homework.submissions(this.data.id)) || []
      if (!this._alive || reqId !== this._reqId) return
      const view = this.buildTeacher(d, hw, subs, cd)
      let idx = -1
      if (prevSub) idx = view.queue.findIndex((item) => item.submissionId === prevSub)
      if (idx < 0) idx = view.queue.findIndex((item) => !item.reviewed)
      if (idx < 0) idx = 0

      this.setData({
        hw: hwView,
        req: d.content || '',
        mySubmission: null,
        loading: false,
        scoreOn: d.scoreEnabled !== false,
        maxScore: d.maxScore !== null && d.maxScore !== undefined ? d.maxScore : null,
        total: view.total,
        missing: view.missing,
        missingText: view.missingText,
        missWhen: view.missWhen
      })
      this.applyCurrent(view.queue, idx)
    } catch (e) {
      if (!this._alive || reqId !== this._reqId) return
      this.setData({ loading: false, error: (e && e.message) || '作业加载失败' })
    }
  },

  buildTeacher(d, hw, subs, cd) {
    const rows = subs.filter((s) => s && s.id > 0 && s.status >= 2)
    rows.sort((a, b) => {
      const ta = A.toLocal(a.submitTime)
      const tb = A.toLocal(b.submitTime)
      return (ta ? ta.getTime() : 0) - (tb ? tb.getTime() : 0)
    })

    const queue = rows.map((s, i) => {
      const files = (s.files || []).map(mapFile)
      const name = s.studentName || '学员'
      return {
        submissionId: s.id,
        studentId: s.studentId,
        name,
        short: name.length > 4 ? name.slice(0, 4) + '…' : name,
        no: two(i + 1),
        reviewed: s.status >= 3,
        time: clockText(s.submitTime),
        late: !!s.isLate,
        content: s.content || '',
        files,
        imgs: files.filter((f) => f.type === 'image'),
        others: files.filter((f) => f.type !== 'image'),
        fileLabel: fileSummary(files),
        score: s.score !== null && s.score !== undefined ? s.score : null,
        comment: s.comment || ''
      }
    })

    const roster = Array.isArray(d.students) && d.students.length ? d.students : null
    const missing = roster
      ? roster.filter((s) => (s.status || 1) < 2).map((s) => ({
        id: s.studentId,
        name: s.realName || '学员'
      }))
      : subs.filter((s) => s && !(s.id > 0 && s.status >= 2)).map((s) => ({
        id: s.studentId,
        name: s.studentName || '学员'
      }))

    let missWhen = '未设截止'
    if (cd === '已过期') missWhen = '已过截止'
    else if (cd) missWhen = cd + '截止'
    else if (hw.dl && hw.dl !== '未设置') missWhen = hw.dl + ' 截止'

    return {
      queue,
      missing,
      missingText: missing.length
        ? missing[0].name + (missing.length > 1 ? ' 等 ' + missing.length + ' 人' : '')
        : '',
      missWhen,
      total: roster ? roster.length : (hw.total || queue.length + missing.length)
    }
  },

  applyCurrent(queue, idx) {
    const cur = queue.length && idx >= 0 && idx < queue.length ? queue[idx] : null
    const pendingCount = queue.filter((item) => !item.reviewed).length
    const nextIdx = cur ? nextPending(queue, idx) : -1
    const draft = cur && this._drafts ? this._drafts[String(cur.submissionId)] : null
    const rating = draft ? draft.rating : (cur ? starsOf(cur.score, this.data.maxScore) : 0)
    const rate = rateView(rating)
    const comment = draft ? draft.comment : (cur ? cur.comment || '' : '')

    let ctaText = ''
    if (cur) {
      const verb = cur.reviewed ? '保存修改' : '保存批改'
      if (nextIdx >= 0) ctaText = verb + ' · 下一份（' + queue[nextIdx].short + '）'
      else ctaText = cur.reviewed ? verb : verb + ' · 完成'
    }

    this.setData({
      queue,
      cur,
      curIdx: cur ? idx : -1,
      curPos: cur ? idx + 1 : 0,
      pendingCount,
      ctaText,
      rating,
      rateList: rate.rateList,
      rateWord: rate.rateWord,
      comment,
      quickList: buildQuick(comment)
    })
  },

  pickQueue(e) {
    if (this.data.saving) return
    const i = Number(e.currentTarget.dataset.i)
    if (!(i >= 0) || i === this.data.curIdx) return
    haptic.light()
    this.stopAudio()
    this.triggerSheetFlip()
    this.applyCurrent(this.data.queue, i)
  },

  /** WXS 左右滑屏切学员提交 */
  swipeQueue(e) {
    if (this.data.saving) return
    const q = this.data.queue || []
    if (q.length <= 1) return
    const dir = (e && e.dir) || 0
    const nextIdx = this.data.curIdx + dir
    if (nextIdx < 0 || nextIdx >= q.length) return
    haptic.light()
    this.stopAudio()
    this.triggerSheetFlip()
    this.applyCurrent(q, nextIdx)
  },

  triggerSheetFlip() {
    clearTimeout(this._flipTimer)
    this.setData({ sheetFlip: false })
    this._flipTimer = setTimeout(() => {
      this._flipTimer = null
      if (this._alive) this.setData({ sheetFlip: true })
    }, 16)
  },

  rememberDraft(rating, comment) {
    const cur = this.data.cur
    if (!cur) return
    this._drafts = this._drafts || {}
    this._drafts[String(cur.submissionId)] = { rating, comment }
  },

  pickStar(e) {
    const n = Number(e.currentTarget.dataset.n)
    if (!(n >= 1 && n <= 5)) return
    haptic.light()
    // 再点同一颗星 = 撤销评价，留一个不改评语也能清空的出口
    const rating = this.data.rating === n ? 0 : n
    const rate = rateView(rating)
    this.setData({ rating, rateList: rate.rateList, rateWord: rate.rateWord })
    this.rememberDraft(rating, this.data.comment)
  },

  onComment(e) {
    const v = e.detail.value
    this.setData({ comment: v, quickList: buildQuick(v) })
    this.rememberDraft(this.data.rating, v)
  },

  useQuick(e) {
    const t = e.currentTarget.dataset.t
    if (!t) return
    haptic.light()
    let c = this.data.comment || ''
    if (c.indexOf(t) >= 0) {
      c = c.split(t).join('')
        .replace(/[；;]{2,}/g, '；')
        .replace(/^[；;。\s]+/, '')
        .replace(/[；;\s]+$/, '')
    } else {
      const base = c.trim().replace(/[；;。\s]+$/, '')
      c = base ? base + '；' + t + '。' : t + '。'
    }
    if (c.length > 300) c = c.slice(0, 300)
    this.setData({ comment: c, quickList: buildQuick(c) })
    this.rememberDraft(this.data.rating, c)
  },

  async saveReview() {
    const d = this.data
    const cur = d.cur
    if (!cur || d.saving) return

    const score = Number(d.rating) > 0 ? Number(d.rating) : null
    const comment = (d.comment || '').trim()
    this.setData({ saving: true })
    try {
      await homework.review(cur.submissionId, { score, comment: comment || null })
      if (this._drafts) delete this._drafts[String(cur.submissionId)]

      // 服务端已写回，本地同步队列状态即可；下拉刷新再从服务端取一次
      const queue = d.queue.map((item) => item.submissionId === cur.submissionId
        ? Object.assign({}, item, { reviewed: true, score, comment })
        : item)
      const from = queue.findIndex((item) => item.submissionId === cur.submissionId)
      const next = nextPending(queue, from)
      const target = next >= 0 ? next : from
      const allDone = !cur.reviewed && queue.every((item) => item.reviewed)

      this.setData({ saving: false, stampHit: false })
      this.applyCurrent(queue, target)
      haptic.medium()
      if (this._stampTimer) clearTimeout(this._stampTimer)
      this._stampTimer = setTimeout(() => {
        if (this._alive) this.setData({ stampHit: true })
      }, 16)
      wx.showToast({ title: allDone ? '全部批完了' : '已保存', icon: 'none' })
    } catch (e) {
      haptic.heavy()
      this.setData({ saving: false })
      wx.showToast({ title: (e && e.message) || '批改失败', icon: 'none' })
    }
  },

  /* ---------- 学生 / 家长：作答与提交 ---------- */
  onContent(e) { this.setData({ content: e.detail.value }) },

  addMedia() {
    wx.chooseMedia({
      count: 6,
      mediaType: ['image', 'video'],
      success: (r) => {
        (r.tempFiles || []).forEach((f) => this.upload(f.tempFilePath, f.fileType === 'video' ? 'video' : 'image'))
      }
    })
  },

  recordStart() {
    if (this.data.recording) return
    const rec = wx.getRecorderManager()
    this._rec = rec
    rec.onStop((r) => {
      if (!this._alive) return
      this.setData({ recording: false })
      if (r && r.tempFilePath) this.upload(r.tempFilePath, 'audio')
    })
    rec.onError(() => {
      if (!this._alive) return
      this.setData({ recording: false })
      wx.showToast({ title: '录音失败', icon: 'none' })
    })
    rec.start({ duration: 60000, format: 'mp3' })
    this.setData({ recording: true })
  },

  toggleRecord() {
    if (this.data.recording) this.recordStop()
    else this.recordStart()
  },

  recordStop() {
    if (this._rec) this._rec.stop()
  },

  upload(path, kind) {
    this._uploadingCount = (this._uploadingCount || 0) + 1
    if (this._uploadingCount === 1) wx.showLoading({ title: '上传中', mask: true })
    homework.uploadFile(path, null, { loading: false })
      .then((f) => {
        if (!this._alive) return
        const files = this.data.files.concat([{
          id: f && f.id,
          name: (f && f.fileName) || '附件',
          url: (f && (f.viewUrl || f.fileUrl)) || path,
          type: kind,
          size: fmtSize(f && f.size)
        }])
        this.setData({ files })
      })
      .catch((e) => {
        if (this._alive) wx.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
      })
      .finally(() => {
        this._uploadingCount = Math.max(0, (this._uploadingCount || 1) - 1)
        if (this._uploadingCount === 0) {
          try { wx.hideLoading() } catch (e) {}
        }
      })
  },

  removeFile(e) {
    const i = Number(e.currentTarget.dataset.i)
    const files = this.data.files.slice()
    files.splice(i, 1)
    this.setData({ files })
  },

  async submit() {
    const d = this.data
    if (d.submitting) return
    if (this._uploadingCount > 0) {
      wx.showToast({ title: '附件还在上传中，请稍候', icon: 'none' })
      return
    }
    if (!d.content.trim() && !d.files.length) {
      wx.showToast({ title: '写点内容或加个附件', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    try {
      await homework.submit(d.id, {
        content: d.content.trim(),
        fileIds: d.files.map((f) => f.id).filter(Boolean)
      })
      this.setData({ submitting: false })
      wx.showToast({ title: '已提交', icon: 'none' })
      this.load()
    } catch (e) {
      this.setData({ submitting: false })
      wx.showToast({ title: (e && e.message) || '提交失败', icon: 'none' })
    }
  },

  /* ---------- 附件预览（图/影/音） ---------- */
  previewOne(e) {
    const { url, type, name, fid } = e.currentTarget.dataset
    if (!url) return
    if (type === 'image') {
      // 只在当前这份提交里翻页，避免把不同学员的作业混在一起
      const pool = []
      const src = (this.data.cur && this.data.cur.files) ||
        (this.data.mySubmission && this.data.mySubmission.files) || []
      src.forEach((f) => { if (f.type === 'image' && f.url) pool.push(f.url) })
      wx.previewImage({ urls: pool.length ? pool : [url], current: url, fail: () => this.failHint() })
      return
    }
    if (type === 'video') {
      if (wx.previewMedia) {
        wx.previewMedia({ sources: [{ url, type: 'video' }], fail: () => this.failHint() })
      } else {
        wx.showToast({ title: '当前微信版本不支持视频预览', icon: 'none' })
      }
      return
    }
    if (type === 'audio') {
      this.playAudio(url, Number(fid) || 0)
      return
    }
    wx.showModal({
      title: '无法预览的文件',
      content: (name || '文件') + '，可复制链接后在浏览器打开',
      confirmText: '复制链接',
      cancelText: '知道了',
      success: (r) => {
        if (r.confirm) wx.setClipboardData({ data: url })
      }
    })
  },

  failHint() {
    wx.showToast({ title: '链接可能已过期，下拉刷新后重试', icon: 'none' })
  },

  stopAudio() {
    if (this._audio) {
      this._audio.destroy()
      this._audio = null
    }
    if (this.data.playingId) this.setData({ playingId: 0 })
  },

  playAudio(url, id) {
    if (this._audio) {
      this._audio.destroy()
      this._audio = null
      if (this.data.playingId === id) {
        this.setData({ playingId: 0 })
        return
      }
    }
    const a = wx.createInnerAudioContext()
    a.src = url
    a.play()
    this._audio = a
    this.setData({ playingId: id })
    a.onEnded(() => this.stopAudio())
    a.onError(() => {
      this.stopAudio()
      if (this._alive) wx.showToast({ title: '音频播放失败', icon: 'none' })
    })
  }
})
