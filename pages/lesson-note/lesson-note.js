const haptic = require('../../utils/haptic')
const { schedule, study } = require('../../utils/api')
const A = require('../../utils/adapter')
const theme = require('../../utils/theme')

/**
 * 课后反馈
 * ═══════════════════════════════════════════════════════════════════
 *
 * 两屏：
 *   ① 选课 —— 档案袋封头给结论（待写 N / 已写 N / 完成%），下面按
 *      「待写 / 已写」两组分开列。上一版只是一叠一样的卡，进来不知道
 *      先干什么、还欠几节。
 *   ② 写反馈 —— **所有学员平铺在一页里，想写谁写谁**。
 *      不做「一人一屏 + 上一位/写下一位」：那等于替老师排了顺序，
 *      而真实场景是「今天只有张三有问题，先写他；李四没来，不写」。
 *      写过的卡片先收起，把版面留给还没写的；点一下能重新展开。
 *
 * 「已写 / 待写」的判定口径（前端算，不动后端契约）：
 *   拉近 30 天的学习记录，按 scheduleId 聚合出「这节课写了哪几个学员」。
 *   写满全班 → 已写；一条没有或只写了几个 → 待写。
 *
 * 回填与覆盖：
 *   后端 class-record 是**纯 insert**，同一节课存两次就在学员档案里多一条。
 *   所以进入课次时先把已有反馈读回来（按 id 最大的一条），有 recordId 的走
 *   PUT 覆盖，没有的才新建；新建成功后立刻重拉一次把 recordId 补上，
 *   否则连点两次保存还是会多处一条。
 *
 * 草稿（this._draft[i]）：
 *   卡片一多就有多个 textarea。它是受控组件，每敲一个字就 setData 回写
 *   会把光标顶走；所以输入只记在 _draft[i] 里，只在保存 / 点星星 / 点短语 /
 *   收起这张卡时才合并回 notes。
 */

/** 候选课次回看窗口：太老的课不该出现在「写反馈」列表里 */
const LOOKBACK_DAYS = 30

/** 接口的 pageSize 上限是 100（后端 Take 会钳制），要更多只能翻页 */
const PAGE = 100
const MAX_PAGES = 6

/** 已写默认只露 3 条，其余折起来 —— 待写才是这一页的主角 */
const DONE_KEEP = 3

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 星级右边那句结论：光看星星数不出程度 */
const VERDICT = { 5: '很棒', 4: '不错', 3: '一般', 2: '待改进', 1: '需关注' }

/**
 * 快捷短语。老师打字慢，这是整屏最省时间的一处：
 * 点两下就有一条像样的评语，不用从零想。
 */
const CHIP_GROUPS = [
  { k: '表现', items: ['认真专注', '进步明显', '作业完成好', '思路清晰'] },
  // 每条都要在 375 宽里和标签列并排一行放得下 —— 4 条挤成 3+1 行比不写还难看
  { k: '建议', items: ['加强练习', '容易分心', '计算细心', '复习上次'] }
]

const pad2 = (n) => (n < 10 ? '0' + n : '' + n)

const mdOf = (d) => pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())

/** 本地日期 → yyyy-MM-dd（给 /api/schedules 的 from/to 用） */
const ymdOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())

const hmOf = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes())

/** 短语条的选中态：判据只有一个 —— 评语里有没有这个词 */
function buildChips(text) {
  const t = text || ''
  return CHIP_GROUPS.map((g) => ({
    k: g.k,
    items: g.items.map((w) => ({ w, on: t.indexOf(w) >= 0 }))
  }))
}

/**
 * 同一课次同一学员可能已经有多条（旧版每次保存都 insert）。
 * 取 id 最大的那条来编辑 —— 结果必须确定，不能看接口返回顺序。
 */
function newestByStudent(recs) {
  const map = {}
  ;(recs || []).forEach((r) => {
    if (!r || r.studentId == null) return
    const cur = map[r.studentId]
    if (!cur || (r.id || 0) > (cur.id || 0)) map[r.studentId] = r
  })
  return map
}

/**
 * 出勤章：签到状态本身没意义，老师要的是「今天这个人来没来、晚没晚」。
 * 迟到分钟数 = 签到时间 − 上课时间。
 */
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

Page({
  data: {
    mode: 'pick',        // pick = 选课次；edit = 写这一节
    loading: true,
    error: '',

    /* ---------- ① 选课 ---------- */
    today: { md: '', wd: '' },
    stat: { todo: 0, done: 0, total: 0, pct: 0 },
    courses: [],
    todo: [],
    done: [],
    doneShown: [],
    doneMore: 0,
    moreOpen: false,

    /* ---------- ② 写反馈 ---------- */
    picked: null,
    roster: [],
    notes: [],           // 每人一条：{ stuId, rating, verdict, summary, recordId, open, last, ... }
    stars: [1, 2, 3, 4, 5],
    chipGroups: [],      // 每人一份短语表
    charCounts: [],      // 每人一份字数
    editStat: { done: 0, todo: 0, avg: '—' },
    prefilled: false,
    saving: false
  },

  onLoad(q) {
    this._alive = true
    this._editSeq = 0
    this._draft = {}
    const id = q && q.id ? Number(q.id) : null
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
    const p = this.data.mode === 'edit' && this.data.picked
      ? this.startEdit(this.data.picked.id)
      : this.loadCandidates()
    Promise.resolve(p).finally(() => wx.stopPullDownRefresh())
  },

  /** 重试：按当前所处的模式重来一次（不要无脑回列表） */
  retry() {
    if (this.data.mode === 'edit' && this.data.picked) return this.startEdit(this.data.picked.id)
    return this.loadCandidates()
  },

  /* ══════════════════ ① 选课次 ══════════════════ */

  async loadCandidates() {
    this._draft = {}
    this.setData({ mode: 'pick', loading: true, error: '', picked: null })
    try {
      const now = new Date()
      const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - LOOKBACK_DAYS)
      // /api/schedules 的 to 是**排他**的（StartTime < to），所以「到今天」要传明天
      const to = ymdOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))

      // 课次与记录并行拉：两边都是翻页接口，串行会白白多等一个来回
      const [raws, recs] = await Promise.all([
        this.pullSchedules(ymdOf(since), to),
        this.pullRecords(since)
      ])

      // 每节课写了哪几个学员（去重：重复档案只算一个人）
      const written = {}
      recs.forEach((r) => {
        if (!r || r.scheduleId == null || r.studentId == null) return
        if (!written[r.scheduleId]) written[r.scheduleId] = {}
        written[r.scheduleId][r.studentId] = 1
      })

      const limit = Date.now() + 60 * 60 * 1000   // 还没开始的课不写反馈（提前一小时算「马上上」）
      const list = raws
        .filter((x) => x && (x.studentCount || (x.students || []).length))
        .filter((x) => x.status !== 4 && x.status !== 6)   // 4 已取消 / 6 已请假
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
          const names = (x.students || [])
            .map((s) => s.realName || s.name)
            .filter(Boolean)
          return {
            id: x.id,
            course: x.courseName || '课程',
            md: mdOf(d),
            wd: WD[d.getDay()],
            hm: hmOf(d),
            count,
            wrote,
            // 写满全班才算写完：只写了两个就退出，这节课还得提醒他
            done: count > 0 && wrote >= count,
            names: names.slice(0, 3).join('、')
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
        // 标签位只放得下一枚：一门课就写课名，多门课写「N 门课」。
        // 硬塞两门会把标签挤成两行，封头白白高 40px；只写第一门又会让人
        // 以为「这 30 天只带了一门课」。
        courses: courses.length <= 1 ? courses : [courses.length + ' 门课'],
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

  /** 课次：pageSize 上限 100，超过就翻页（30 天正常只有一两页） */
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

  /**
   * 学习记录：接口按 CreatedTime 倒序返回，所以翻到「一条比窗口起点还早」
   * 就可以停 —— 再往后只会更早。带上限兜底，防止超管视角拉全机构失控。
   */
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
    const id = Number(e.currentTarget.dataset.id)
    if (id) this.startEdit(id)
  },

  /** 回到列表换一节：有未保存草稿时先二次确认，避免误点丢字 */
  changePick() {
    const hasUnsaved = Object.keys(this._draft || {}).some((k) => {
      const i = Number(k)
      const n = this.data.notes[i]
      return n && String(this._draft[k] || '') !== String(n.summary || '')
    })
    const doSwitch = () => {
      this._editSeq++
      this._draft = {}
      this.setData({ mode: 'pick', picked: null, roster: [], notes: [], chipGroups: [], charCounts: [] })
      if (!this.data.todo.length && !this.data.done.length) this.loadCandidates()
    }
    if (hasUnsaved) {
      wx.showModal({
        title: '放弃未保存的反馈？',
        content: '刚才写的内容还没保存，切换课次后将被清空。',
        confirmText: '放弃并切换',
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
    this.setData({ mode: 'edit', loading: true, error: '' })
    try {
      const d = (await schedule.detail(id)) || {}
      if (!this._alive || seq !== this._editSeq) return
      const details = d.studentDetails || []
      const source = details.length ? details : (d.students || [])

      // 回填：这节课已经写过的反馈
      let recs = []
      try {
        const r = await study.list({ scheduleId: id, page: 1, pageSize: PAGE }, { loading: false })
        recs = (r && r.items) || []
      } catch (e) {
        recs = []   // 回填失败不挡写：最多是这次再存一条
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
        const rating = (r && r.rating) || 4
        return {
          stuId: s.id,
          rating,
          verdict: VERDICT[rating] || '',
          summary: (r && r.summary) || '',
          recordId: r ? r.id : null,
          // 写过的人先收起：版面留给还没写的，点一下能重新展开
          open: !r,
          // 这几栏管理端可能写过，原样带回去 —— PUT 是整体覆盖，不带就等于清空
          performance: (r && r.performance) || '',
          weakness: (r && r.weakness) || '',
          nextPlan: (r && r.nextPlan) || '',
          tags: ((r && r.tags) || []).map((t) => t.id),
          last: null
        }
      })

      const start = A.toLocal(d.startTime) || new Date()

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
        chipGroups: notes.map((n) => buildChips(n.summary)),
        charCounts: notes.map((n) => (n.summary || '').length),
        editStat: this.statOfNotes(notes),
        prefilled: recs.length > 0,
        loading: false
      })

      this.loadLastForAll(seq)
    } catch (e) {
      if (!this._alive || seq !== this._editSeq) return
      this.setData({ loading: false, error: (e && e.message) || '课次加载失败' })
    }
  },

  /**
   * 每位学员的历史反馈（「沿用上次」用）。
   * 要排除**当前课次自己的记录** —— 否则「沿用上次」变成把刚写的抄一遍。
   */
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

  async loadLastForAll(seq) {
    if (!this.data.picked) return
    const cur = this.data.picked.id
    await this._runPool(this.data.roster, 4, async (s, i) => {
      try {
        const r = await study.list({ studentId: s.id, page: 1, pageSize: 5 }, { loading: false })
        if (!this._alive || seq !== this._editSeq || !this.data.picked || this.data.picked.id !== cur) return
        if (!this.data.notes[i]) return
        const items = ((r && r.items) || []).filter((x) => x && x.scheduleId !== cur)
        const hit = items[0]
        if (!hit || !(hit.summary || '').trim()) return
        const t = A.toLocal(hit.createdTime)
        const patch = {}
        patch['notes[' + i + '].last'] = { md: t ? mdOf(t) : '', text: hit.summary.trim() }
        this.setData(patch)
      } catch (e) { /* 历史拿不到就不显示入口，不挡写 */ }
    })
  },

  /* ---------- 草稿 ---------- */

  /** 把某一位的草稿并回 notes，返回新数组（不改 this.data） */
  mergeDraft(notes, i) {
    const v = this._draft[i]
    if (v === undefined) return notes
    const out = notes.slice()
    out[i] = Object.assign({}, out[i], { summary: v })
    return out
  },

  /** 只读合并所有草稿用于统计：不删除任何 _draft，彻底避免多学员连续输入丢草稿 */
  peekMergedNotes() {
    let out = this.data.notes
    Object.keys(this._draft).forEach((k) => {
      const i = Number(k)
      if (out[i]) out = this.mergeDraft(out, i)
    })
    return out
  },

  /**
   * 全部草稿并回并清空 _draft（仅在调用方立即 setData({ notes }) 时使用）。
   */
  mergeAll() {
    const out = this.peekMergedNotes()
    this._draft = {}
    return out
  },

  /** 取当前编辑值（优先草稿） */
  textOf(i) {
    const v = this._draft[i]
    return v !== undefined ? v : ((this.data.notes[i] && this.data.notes[i].summary) || '')
  },

  /* ---------- 卡片展开 / 收起 ---------- */

  toggleCard(e) {
    const i = Number(e.currentTarget.dataset.idx)
    if (!this.data.notes[i]) return
    const notes = this.mergeAll()
    notes[i] = Object.assign({}, notes[i], { open: !notes[i].open })
    this.setData({
      notes,
      charCounts: notes.map((n) => (n.summary || '').length),
      chipGroups: notes.map((n) => buildChips(n.summary)),
      editStat: this.statOfNotes(notes)
    })
  },

  /** 封头 KPI：已写 / 待写 / 均分（均分只算写过的） */
  statOfNotes(list) {
    const arr = list || this.data.notes
    const wrote = arr.filter((n) => (n.summary || '').trim())
    const sum = wrote.reduce((a, n) => a + (n.rating || 0), 0)
    return {
      done: wrote.length,
      todo: arr.length - wrote.length,
      avg: wrote.length ? (sum / wrote.length).toFixed(1) : '—'
    }
  },

  /* ---------- 星级 ---------- */

  pickRating(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const v = Number(e.currentTarget.dataset.v)
    const notes = this.mergeAll()
    notes[i] = Object.assign({}, notes[i], { rating: v, verdict: VERDICT[v] || '' })
    this.setData({
      notes,
      charCounts: notes.map((n) => (n.summary || '').length),
      editStat: this.statOfNotes(notes)
    })
  },

  /* ---------- 输入 ---------- */

  onNote(e) {
    this._syncLeaveAlert(true)
    const i = Number(e.currentTarget.dataset.idx)
    const v = e.detail.value || ''
    // 只记草稿，不回写 notes：每敲一个字就重设 value 会把光标顶到末尾。
    // 但字数、短语高亮、封头统计要跟着动，所以只按路径更新「这一位」的字段。
    this._draft[i] = v
    // 使用只读合并计算统计，绝不删除其他学员的未落盘草稿
    const merged = this.peekMergedNotes()
    const patch = {}
    patch['charCounts[' + i + ']'] = v.length
    patch['chipGroups[' + i + ']'] = buildChips(v)
    patch.editStat = this.statOfNotes(merged)
    this.setData(patch)
  },

  /* ---------- 快捷短语 ---------- */

  tapChip(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const w = e.currentTarget.dataset.w
    const notes = this.mergeAll()
    const cur = notes[i].summary || ''
    const on = cur.indexOf(w) >= 0
    let next

    if (on) {
      // 取消：按逗号逐段比对，只删掉我们加的那一段，手打的内容不动
      const segs = cur.split(/[，,]/)
      const left = []
      let hit = false
      segs.forEach((s) => {
        if (!hit && s.trim() === w) { hit = true; return }
        left.push(s)
      })
      next = left.join('，').replace(/^[，,\s]+/, '').replace(/[，,\s]+$/, '')
    } else {
      const base = cur.replace(/[，,\s]+$/, '')
      next = base ? base + '，' + w : w
      if (next.length > 300) {
        wx.showToast({ title: '已达到 300 字上限', icon: 'none' })
        return
      }
    }

    notes[i] = Object.assign({}, notes[i], { summary: next, open: true })
    this.setData({
      notes,
      charCounts: notes.map((n) => (n.summary || '').length),
      chipGroups: notes.map((n) => buildChips(n.summary)),
      editStat: this.statOfNotes(notes)
    })
  },

  /* ---------- 沿用上次 ---------- */

  reuse(e) {
    const i = Number(e.currentTarget.dataset.idx)
    const note = this.data.notes[i]
    const last = note && note.last
    if (!last || !last.text) {
      wx.showToast({ title: '这位学员还没有历史反馈', icon: 'none' })
      return
    }
    const apply = () => {
      const notes = this.mergeAll()
      notes[i] = Object.assign({}, notes[i], { summary: last.text, open: true })
      this.setData({
        notes,
        charCounts: notes.map((n) => (n.summary || '').length),
        chipGroups: notes.map((n) => buildChips(n.summary)),
        editStat: this.statOfNotes(notes)
      })
    }
    // 已经写了一半再点「沿用」＝覆盖，先问一句
    if ((this.textOf(i) || '').trim()) {
      wx.showModal({
        title: '覆盖现在的内容？',
        content: '会换成 ' + (last.md ? last.md + ' ' : '') + '那次写的反馈',
        confirmText: '覆盖',
        // 原生弹层不吃 CSS 变量，必须由 JS 取当前主题下的真实色值
        confirmColor: theme.token('red'),
        success: (r) => { if (r.confirm) apply() }
      })
    } else {
      apply()
    }
  },

  /* ---------- 保存 ---------- */

  /**
   * 只保存「写了内容」的学员。
   * 不要求全班都写 —— 今天张三有问题就只写张三，李四没来就不写。
   * 一条都没写时才拦，因为那叫误触，不叫选择。
   */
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
      // 只要有成功的就补一次 recordId，免得下次保存又 insert 一条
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
      if (this._alive) wx.navigateBack()
    }, 700)
  },

  async persist(note, stu, scheduleId) {
    const text = (note.summary || '').trim()
    if (note.recordId) {
      // 已有档案 → 覆盖，不然学员档案里会多出一条重复的课堂反馈
      await study.update(note.recordId, {
        studentId: stu.id,
        scheduleId,
        summary: text,
        performance: note.performance || '',
        weakness: note.weakness || '',
        nextPlan: note.nextPlan || '',
        rating: note.rating,
        tagIds: note.tags || []
      })
    } else {
      await study.classRecord(scheduleId, {
        studentIds: [stu.id],
        summary: text,
        performance: '',
        weakness: '',
        nextPlan: '',
        rating: note.rating
      })
    }
  },

  /**
   * 新建之后把 recordId 补上。
   * class-record 只返回条数、不返回新 id，所以重拉一次按学员对；
   * 不补的话第二次点保存会再 insert 一条 —— 库里那些重复档案就是这么来的。
   */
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
          // 只补元数据，不动 summary —— 老师可能已经改了还没保存
          performance: rec.performance || '',
          weakness: rec.weakness || '',
          nextPlan: rec.nextPlan || '',
          tags: (rec.tags || []).map((t) => t.id)
        })
      })
      this.setData({ notes })
    } catch (e) { /* 补不上最多是下次再建一条，不打断保存流程 */ }
  }
})
