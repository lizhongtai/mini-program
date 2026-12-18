const sk = require('../../utils/sk')
const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const { schedule, study } = require('../../utils/api')
const tabNav = require('../../utils/tab-nav')
const A = require('../../utils/adapter')
const theme = require('../../utils/theme')

/**
 * 课后反馈（v6 · 轻手账充实骨架 + 三级页无模板重构）
 * ═══════════════════════════════════════════════════════════════════
 * ① 二级页面（mode === 'pick'）：选课次 —— 完成率仪表盘 + 全部/待写/已写筛选 + 带学生头像的课次卡
 * ② 三级页面（mode === 'edit'）：写反馈 —— 课程进度总览 + 学员快跳索引栏 + 手账格纸书写区（无任何模板）
 * ③ 返回逻辑：二级进三级时点左上角「‹ 返回」或页内「‹ 返回选课」稳定回到二级选课页，不再误跳「我的」
 */

const LOOKBACK_DAYS = 30
const PAGE = 100
const MAX_PAGES = 6
const DONE_KEEP = 5

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const VERDICT = { 5: '非常出色', 4: '表现优秀', 3: '表现良好', 2: '需努力', 1: '待加强' }
const PTS_MAP = { 5: '+1 分', 4: '+0.5 分', 3: '0 分', 2: '-0.5 分', 1: '-1 分' }
const PTS_CLS = { 5: 'pos', 4: 'pos', 3: 'zero', 2: 'neg', 1: 'neg' }

const pad2 = (n) => (n < 10 ? '0' + n : '' + n)
const mdOf = (d) => pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
const ymdOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
const hmOf = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes())

function newestByStudent(recs) {
  const map = {}
  ;(recs || []).forEach((r) => {
    if (!r || r.studentId == null) return
    const cur = map[r.studentId]
    if (!cur || (r.id || 0) > (cur.id || 0)) map[r.studentId] = r
  })
  return map
}

function attOf(s, startTime) {
  const st = s && s.attendanceStatus
  if (st === 1) return { t: '出勤', c: '' }
  if (st === 2) {
    const a = A.toLocal(s.signInTime)
    const b = A.toLocal(startTime)
    const min = a && b ? Math.max(0, Math.round((a.getTime() - b.getTime()) / 60000)) : 0
    return { t: min ? '迟到 ' + min + ' 分' : '迟到', c: 'late' }
  }
  if (st === 3) return { t: '请假', c: 'off' }
  if (st === 4) return { t: '缺勤', c: 'late' }
  return null
}

function filledExtCount(n) {
  let c = 0
  if ((n.performance || '').trim()) c++
  if ((n.weakness || '').trim()) c++
  if ((n.nextPlan || '').trim()) c++
  return c
}

Page({
  data: {
    denied: false,
    mode: 'pick',
    directEntry: false,
    loading: true,
    error: '',

    /* ---------- ① 选课次 ---------- */
    today: { md: '', wd: '' },
    stat: { todo: 0, done: 0, total: 0, pct: 0 },
    filter: 'all', // all | todo | done
    courses: [],
    todo: [],
    done: [],
    doneShown: [],
    doneMore: 0,
    moreOpen: false,

    /* ---------- ② 写反馈（无模板） ---------- */
    picked: null,
    roster: [],
    notes: [],
    stars: [1, 2, 3, 4, 5],
    charCounts: [],
    extCounts: [],
    editStat: { done: 0, todo: 0, avg: '—', pct: 0 },
    activeStuIdx: 0,
    prefilled: false,
    saving: false,
    navTop: 44,
    navBarH: 44,
    scrollIntoStu: ''
  },

  onLoad(q) {
    this._alive = true
    this._editSeq = 0
    this._draft = {}
    this._fieldDraft = {}
    try {
      const m = sk.metrics ? sk.metrics() : null
      const sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
      const stH = (m && m.statusBarHeight) || sys.statusBarHeight || 44
      const barH = (m && m.navBarHeight) || 44
      this.setData({ navTop: stH, navBarH: barH })
    } catch (e) {}
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    const id = q && q.id ? Number(q.id) : null
    this._directEntry = Boolean(id)
    if (this._directEntry) this.setData({ directEntry: true })
    if (id) this.startEdit(id)
    else this.loadCandidates()
  },

  onUnload() {
    this._alive = false
    if (this._backTimer) {
      clearTimeout(this._backTimer)
      this._backTimer = null
    }
  },

  onPullDownRefresh() {
    if (this.data.denied) { wx.stopPullDownRefresh(); return }
    const p = this.data.mode === 'edit' && this.data.picked
      ? this.startEdit(this.data.picked.id)
      : this.loadCandidates()
    Promise.resolve(p).finally(() => wx.stopPullDownRefresh())
  },

  retry() {
    if (this.data.mode === 'edit' && this.data.picked) return this.startEdit(this.data.picked.id)
    return this.loadCandidates()
  },

  goHome() {
    tabNav.go('/pages/home/home')
  },

  setFilter(e) {
    const f = e.currentTarget.dataset.f || 'all'
    if (f === this.data.filter) return
    haptic.light()
    this.setData({ filter: f })
  },

  /* ══════════════════ ① 选课次 ══════════════════ */

  async loadCandidates() {
    this._draft = {}
    this._fieldDraft = {}
    this.setData({ mode: 'pick', loading: true, error: '', picked: null })
    try {
      const now = new Date()
      const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - LOOKBACK_DAYS)
      const to = ymdOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))

      const [raws, recs] = await Promise.all([
        this.pullSchedules(ymdOf(since), to),
        this.pullRecords(since)
      ])

      const written = {}
      recs.forEach((r) => {
        if (!r || r.scheduleId == null || r.studentId == null) return
        if (!written[r.scheduleId]) written[r.scheduleId] = {}
        written[r.scheduleId][r.studentId] = 1
      })

      const limit = Date.now() + 60 * 60 * 1000
      const list = raws
        .filter((x) => x && (x.studentCount || (x.students || []).length))
        .filter((x) => x.status !== 4 && x.status !== 6)
        .filter((x) => {
          const d = A.toLocal(x.startTime)
          return d && d.getTime() <= limit
        })
        .sort((a, b) => {
          const da = A.toLocal(a.startTime)
          const db = A.toLocal(b.startTime)
          return (db ? db.getTime() : 0) - (da ? da.getTime() : 0)
        })
        .map((x) => {
          const d = A.toLocal(x.startTime) || now
          const count = x.studentCount || (x.students || []).length
          const wrote = Object.keys(written[x.id] || {}).length
          const namesArr = (x.students || [])
            .map((s) => s.realName || s.name)
            .filter(Boolean)
          const avList = namesArr.slice(0, 3).map((nm) => ({ ch: String(nm).slice(0, 1), name: nm }))
          const avMore = Math.max(0, count - avList.length)
          return {
            id: x.id,
            course: x.courseName || '课程',
            room: x.location || '',
            md: mdOf(d),
            wd: WD[d.getDay()],
            hm: hmOf(d),
            count,
            wrote,
            done: count > 0 && wrote >= count,
            names: namesArr.slice(0, 3).join('、'),
            avList,
            avMore
          }
        })

      const todo = list.filter((x) => !x.done)
      const done = list.filter((x) => x.done)
      const courses = []
      list.forEach((x) => {
        if (x.course && courses.indexOf(x.course) < 0) courses.push(x.course)
      })

      this.setData({
        today: { md: mdOf(now), wd: WD[now.getDay()] },
        stat: {
          todo: todo.length,
          done: done.length,
          total: list.length,
          pct: list.length ? Math.round((done.length * 100) / list.length) : 0
        },
        courses: courses.length <= 2 ? courses : [courses.length + ' 门课程'],
        todo,
        done,
        doneShown: done.slice(0, DONE_KEEP),
        doneMore: Math.max(0, done.length - DONE_KEEP),
        moreOpen: false,
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '读取课次失败' })
    }
  },

  async pullSchedules(from, to) {
    const out = []
    for (let p = 1; p <= MAX_PAGES; p++) {
      const r = await schedule.list({ page: p, pageSize: PAGE, from, to })
      const items = (r && r.items) || []
      out.push.apply(out, items)
      if (items.length < PAGE) break
    }
    return out
  },

  async pullRecords(since) {
    const out = []
    for (let p = 1; p <= MAX_PAGES; p++) {
      const r = await study.list({ page: p, pageSize: PAGE }, { loading: false })
      const items = (r && r.items) || []
      out.push.apply(out, items)
      if (items.length < PAGE) break
      const oldest = A.toLocal(items[items.length - 1].createdTime)
      if (oldest && oldest.getTime() < since.getTime()) break
    }
    return out
  },

  toggleMore() {
    const open = !this.data.moreOpen
    this.setData({
      moreOpen: open,
      doneShown: open ? this.data.done : this.data.done.slice(0, DONE_KEEP)
    })
  },

  pick(e) {
    haptic.light()
    const id = Number(e.currentTarget.dataset.id)
    if (id) this.startEdit(id)
  },

  /** 顶部返回键：处于三级编辑页时优先回到二级选课页，不再直接跳出到「我的」 */
  onNavBack() {
    if (this.data.mode === 'edit' && !this._directEntry) {
      this.changePick()
      return
    }
    const stack = getCurrentPages()
    if (stack.length > 1) wx.navigateBack()
    else tabNav.go('/pages/home/home')
  },

  /** page-container 左滑返回 / 安卓物理返回键拦截：三级页退回二级选课页，不再直接跳回「我的」 */
  onEditContainerLeave() {
    if (this.data.mode !== 'edit') return
    if (this._directEntry) {
      const stack = getCurrentPages()
      if (stack.length > 1) wx.navigateBack()
      else tabNav.go('/pages/home/home')
      return
    }
    this._editSeq++
    this._draft = {}
    this._fieldDraft = {}
    this._syncLeaveAlert(false)
    this.setData({ mode: 'pick', picked: null, roster: [], notes: [], charCounts: [], extCounts: [] })
    if (!this.data.todo.length && !this.data.done.length) {
      this.loadCandidates()
    }
  },

  changePick() {
    const hasSummaryDraft = Object.keys(this._draft || {}).some((k) => {
      const i = Number(k)
      const n = this.data.notes[i]
      return n && String(this._draft[k] || '') !== String(n.summary || '')
    })
    const hasFieldDraft = Object.keys(this._fieldDraft || {}).some((k) => {
      const i = Number(k)
      const n = this.data.notes[i]
      const fd = this._fieldDraft[k] || {}
      return n && Object.keys(fd).some((f) => String(fd[f] || '') !== String(n[f] || ''))
    })
    const hasUnsaved = hasSummaryDraft || hasFieldDraft
    const doSwitch = () => {
      this._editSeq++
      this._draft = {}
      this._fieldDraft = {}
      this._syncLeaveAlert(false)
      if (this._directEntry) {
        const stack = getCurrentPages()
        if (stack.length > 1) wx.navigateBack()
        else tabNav.go('/pages/home/home')
        return
      }
      this.setData({ mode: 'pick', picked: null, roster: [], notes: [], charCounts: [], extCounts: [] })
      if (!this.data.todo.length && !this.data.done.length) this.loadCandidates()
    }
    if (hasUnsaved) {
      wx.showModal({
        title: '放弃未保存的反馈？',
        content: '刚才写的内容还没保存，返回上一级后将被清空。',
        confirmText: '放弃并返回',
        confirmColor: theme.token('red'),
        success: (r) => { if (r.confirm) doSwitch() }
      })
      return
    }
    doSwitch()
  },

  /* ══════════════════ ② 写反馈 ══════════════════ */

  async startEdit(id) {
    const seq = ++this._editSeq
    this._draft = {}
    this._fieldDraft = {}
    this.setData({ mode: 'edit', loading: true, error: '' })
    try {
      const d = (await schedule.detail(id)) || {}
      if (!this._alive || seq !== this._editSeq) return
      const details = d.studentDetails || []
      const source = details.length ? details : (d.students || [])

      let recs = []
      try {
        const r = await study.list({ scheduleId: id, page: 1, pageSize: PAGE }, { loading: false })
        recs = (r && r.items) || []
      } catch (e) {
        recs = []
      }
      if (!this._alive || seq !== this._editSeq) return
      const byStu = newestByStudent(recs)

      const roster = source.map((s) => {
        const sid = s.studentId != null ? s.studentId : s.id
        const name = s.realName || s.name || '学员'
        const att = attOf(s, d.startTime)
        return {
          id: sid,
          name,
          ini: String(name).slice(0, 1),
          att: att ? att.t : '',
          attCls: att ? att.c : ''
        }
      })

      const notes = roster.map((s) => {
        const r = byStu[s.id]
        const rating = (r && r.rating) || 5
        const performance = (r && r.performance) || ''
        const weakness = (r && r.weakness) || ''
        const nextPlan = (r && r.nextPlan) || ''
        return {
          stuId: s.id,
          rating,
          verdict: VERDICT[rating] || '非常出色',
          ptsText: PTS_MAP[rating] || '+1 分',
          ptsCls: PTS_CLS[rating] || 'pos',
          hasFlower: !!(r && r.hasFlower),
          summary: (r && r.summary) || '',
          recordId: r ? r.id : null,
          open: !r,
          detailOpen: Boolean(performance || weakness || nextPlan),
          performance,
          weakness,
          nextPlan,
          tags: ((r && r.tags) || []).map((t) => t.id)
        }
      })

      // 如果全班都写过了，默认展开第一位方便直接查看/修改
      if (notes.length && notes.every((n) => !n.open)) {
        notes[0].open = true
      }

      const start = A.toLocal(d.startTime) || new Date()
      const firstOpen = Math.max(0, notes.findIndex((n) => n.open))

      this.setData({
        picked: {
          id,
          course: d.courseName || '课程',
          ini: String(d.courseName || '课').slice(0, 1),
          md: mdOf(start),
          wd: WD[start.getDay()],
          hm: hmOf(start),
          room: d.location || '',
          count: roster.length
        },
        roster,
        notes,
        activeStuIdx: firstOpen,
        charCounts: notes.map((n) => (n.summary || '').length),
        extCounts: notes.map((n) => filledExtCount(n)),
        editStat: this.statOfNotes(notes),
        prefilled: recs.length > 0,
        loading: false
      })
    } catch (e) {
      if (!this._alive || seq !== this._editSeq) return
      this.setData({ loading: false, error: (e && e.message) || '课次加载失败' })
    }
  },

  async _runPool(items, limit, worker) {
    let idx = 0
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) {
        const curIdx = idx++
        await worker(items[curIdx], curIdx)
      }
    })
    await Promise.all(runners)
  },

  _syncLeaveAlert(dirty) {
    try {
      if (dirty && !this._leaveAlertOn) {
        this._leaveAlertOn = true
        wx.enableAlertBeforeUnload({ message: '课后反馈尚未保存，确定离开吗？' })
      } else if (!dirty && this._leaveAlertOn) {
        this._leaveAlertOn = false
        wx.disableAlertBeforeUnload()
      }
    } catch (e) {}
  },

  /* ---------- 草稿 ---------- */

  mergeDraft(notes, i) {
    const v = this._draft[i]
    if (v === undefined) return notes
    const out = notes.slice()
    out[i] = Object.assign({}, out[i], { summary: v })
    return out
  },

  peekMergedNotes() {
    let out = this.data.notes.slice()
    Object.keys(this._draft || {}).forEach((k) => {
      const i = Number(k)
      if (out[i]) out = this.mergeDraft(out, i)
    })
    Object.keys(this._fieldDraft || {}).forEach((k) => {
      const i = Number(k)
      if (out[i]) out[i] = Object.assign({}, out[i], this._fieldDraft[k])
    })
    return out
  },

  mergeAll() {
    const out = this.peekMergedNotes()
    this._draft = {}
    this._fieldDraft = {}
    return out
  },

  /* ---------- 学员快跳 / 卡片展开 / 补充维度 ---------- */

  focusStudent(e) {
    const i = Number(e.currentTarget.dataset.idx)
    if (!this.data.notes[i]) return
    haptic.light()
    const notes = this.mergeAll()
    notes[i] = Object.assign({}, notes[i], { open: true })
    this.setData({
      notes,
      activeStuIdx: i,
      charCounts: notes.map((n) => (n.summary || '').length),
      extCounts: notes.map((n) => filledExtCount(n)),
      editStat: this.statOfNotes(notes)
    })
  },

  stepStudent(e) {
    const delta = Number(e.currentTarget.dataset.delta || 0)
    const next = (this.data.activeStuIdx || 0) + delta
    if (next < 0 || next >= (this.data.roster || []).length) return
    this.focusStudent({ currentTarget: { dataset: { idx: next } } })
  },

  toggleCard(e) {
    const i = Number(e.currentTarget.dataset.idx)
    if (!this.data.notes[i]) return
    haptic.light()
    const notes = this.mergeAll()
    const nextOpen = !notes[i].open
    notes[i] = Object.assign({}, notes[i], { open: nextOpen })
    this.setData({
      notes,
      activeStuIdx: nextOpen ? i : this.data.activeStuIdx,
      charCounts: notes.map((n) => (n.summary || '').length),
      extCounts: notes.map((n) => filledExtCount(n)),
      editStat: this.statOfNotes(notes)
    })
  },

  toggleDetail(e) {
    const i = Number(e.currentTarget.dataset.idx)
    if (!this.data.notes[i]) return
    haptic.light()
    const notes = this.mergeAll()
    notes[i] = Object.assign({}, notes[i], { detailOpen: !notes[i].detailOpen })
    this.setData({
      notes,
      charCounts: notes.map((n) => (n.summary || '').length),
      extCounts: notes.map((n) => filledExtCount(n)),
      editStat: this.statOfNotes(notes)
    })
  },

  statOfNotes(list) {
    const arr = list || this.data.notes
    const wrote = arr.filter((n) => (n.summary || '').trim())
    const sum = wrote.reduce((a, n) => a + (n.rating || 0), 0)
    return {
      done: wrote.length,
      todo: arr.length - wrote.length,
      avg: wrote.length ? (sum / wrote.length).toFixed(1) : '—',
      pct: arr.length ? Math.round((wrote.length * 100) / arr.length) : 0
    }
  },

  /* ---------- 星级与小红花 ---------- */

  pickRating(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const v = Number(e.currentTarget.dataset.v)
    haptic.light()
    const notes = this.mergeAll()
    notes[i] = Object.assign({}, notes[i], {
      rating: v,
      verdict: VERDICT[v] || '',
      ptsText: PTS_MAP[v] || '0 分',
      ptsCls: PTS_CLS[v] || 'zero'
    })
    this.setData({
      notes,
      charCounts: notes.map((n) => (n.summary || '').length),
      editStat: this.statOfNotes(notes)
    })
  },

  toggleFlower(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const notes = this.mergeAll()
    if (!notes[i]) return
    const next = !notes[i].hasFlower
    haptic.light()
    notes[i] = Object.assign({}, notes[i], { hasFlower: next })
    this.setData({ notes })
  },

  /* ---------- 输入 ---------- */

  onNote(e) {
    this._syncLeaveAlert(true)
    const i = Number(e.currentTarget.dataset.idx)
    const v = e.detail.value || ''
    this._draft[i] = v
    const merged = this.peekMergedNotes()
    const patch = {}
    patch['charCounts[' + i + ']'] = v.length
    patch.editStat = this.statOfNotes(merged)
    this.setData(patch)
  },

  onField(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const field = e.currentTarget.dataset.field
    if (!field || !this.data.notes[i]) return
    if (!this._fieldDraft) this._fieldDraft = {}
    if (!this._fieldDraft[i]) this._fieldDraft[i] = {}
    this._fieldDraft[i][field] = e.detail.value || ''
    this._syncLeaveAlert(true)
    const merged = this.peekMergedNotes()
    const patch = {}
    patch['extCounts[' + i + ']'] = filledExtCount(merged[i])
    this.setData(patch)
  },

  /* ---------- 保存 ---------- */

  async saveAll() {
    const d = this.data
    if (d.saving || !d.picked) return

    const notes = this.mergeAll()
    const targets = []
    notes.forEach((n, i) => { if ((n.summary || '').trim()) targets.push(i) })

    if (!targets.length) {
      wx.showToast({ title: '还没有写任何反馈', icon: 'none' })
      return
    }

    this.setData({ saving: true, notes, editStat: this.statOfNotes(notes) })
    wx.showLoading({ title: '保存中…', mask: true })

    const failed = []
    try {
      await this._runPool(targets, 4, async (i) => {
        try {
          await this.persist(notes[i], d.roster[i], d.picked.id)
        } catch (e) {
          failed.push(d.roster[i].name)
        }
      })
      if (failed.length < targets.length) await this.refreshRecords()
    } finally {
      wx.hideLoading()
    }
    if (!this._alive) return

    if (failed.length) {
      haptic.heavy()
      this.setData({ saving: false })
      wx.showModal({
        title: '部分反馈保存失败',
        content: failed.join('、') + ' 的反馈未保存成功，请重试。',
        showCancel: false
      })
      return
    }
    this._syncLeaveAlert(false)
    haptic.medium()
    wx.showToast({ title: '已同步给 ' + targets.length + ' 位家长', icon: 'none' })
    this._backTimer = setTimeout(() => {
      if (!this._alive) return
      if (!this._directEntry) {
        this._draft = {}
        this._fieldDraft = {}
        this.setData({ saving: false, mode: 'pick', picked: null, roster: [], notes: [], charCounts: [], extCounts: [] })
        this.loadCandidates()
      } else {
        wx.navigateBack()
      }
    }, 700)
  },

  async persist(note, stu, scheduleId) {
    const text = (note.summary || '').trim()
    const payload = {
      studentId: stu.id,
      scheduleId,
      summary: text,
      performance: (note.performance || '').trim(),
      weakness: (note.weakness || '').trim(),
      nextPlan: (note.nextPlan || '').trim(),
      rating: Number(note.rating) || 5,
      hasFlower: !!note.hasFlower,
      tagIds: note.tags || []
    }
    if (note.recordId) {
      await study.update(note.recordId, payload)
    } else {
      await study.create(payload)
    }
  },

  async refreshRecords() {
    try {
      const r = await study.list(
        { scheduleId: this.data.picked.id, page: 1, pageSize: PAGE },
        { loading: false }
      )
      const byStu = newestByStudent((r && r.items) || [])
      const notes = this.data.notes.map((n) => {
        const rec = byStu[n.stuId]
        if (!rec) return n
        return Object.assign({}, n, {
          recordId: rec.id,
          hasFlower: !!rec.hasFlower,
          performance: rec.performance || '',
          weakness: rec.weakness || '',
          nextPlan: rec.nextPlan || '',
          tags: (rec.tags || []).map((t) => t.id)
        })
      })
      this.setData({ notes, extCounts: notes.map((n) => filledExtCount(n)) })
    } catch (e) {}
  }
})
