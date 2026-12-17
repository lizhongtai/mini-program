const { schedule, student, parent } = require('../../utils/api')
const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const A = require('../../utils/adapter')

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function rangeSubText(from, to) {
  if (!from || !to) return '不限时间'
  const a = String(from).split('-')
  const b = String(to).split('-')
  const md = (p) => Number(p[1]) + '月' + Number(p[2]) + '日'
  if (a.length === 3 && b.length === 3 && a[0] === b[0]) {
    return md(a) + ' — ' + md(b)
  }
  return String(from).replace(/-/g, '.') + ' — ' + String(to).replace(/-/g, '.')
}

/** 统一课次状态语义，与课表页三色体系保持一致 */
function statusMeta(st) {
  if (st === 2) return { skin: 'live', label: '进行中' }
  if (st === 1) return { skin: 'wait', label: '待上课' }
  if (st === 3) return { skin: 'done', label: '已完成' }
  return { skin: 'void', label: '已取消' }
}

Page({
  _loadSeq: 0,

  data: {
    filtFold: true,
    range: 'week',        // week / month / quarter / all / custom
    status: '',           // '' 全部 / '1' 待上课 / '2' 进行中 / '3' 已完成 / '4' 已取消
    studentId: '',        // '' 全部学员 / 具体学员 id
    students: [],         // 学员选项 [{ id, name }]
    ranges: [
      { k: 'week', t: '近一周', sub: '7天' },
      { k: 'month', t: '近一月', sub: '30天' },
      { k: 'quarter', t: '近三月', sub: '90天' },
      { k: 'all', t: '全部', sub: '不限' }
    ],
    statuses: [
      { v: '', t: '全部状态', c: '' },
      { v: '1', t: '待上课', c: 'wait' },
      { v: '2', t: '进行中', c: 'live' },
      { v: '3', t: '已完成', c: 'done' },
      { v: '4', t: '已取消', c: 'void' }
    ],
    from: '',
    to: '',
    groups: [],
    total: 0,
    hero: { count: 0, done: 0, upcoming: 0 },
    rangeLabel: '近一周',
    rangeSub: '',
    filtSummary: '全部状态',
    hasFilter: false,
    activeFilterCount: 0,
    loading: true,
    error: ''
  },

  onLoad() {
    this._alive = true
    this.applyRange('week')
    this.loadStudents()
  },

  onShow() {
    if (this._visited) this.load()
    this._visited = true
  },

  onUnload() {
    this._alive = false
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  toggleFiltFold() {
    haptic.light()
    this.setData({ filtFold: !this.data.filtFold })
  },

  applyRange(k) {
    const today = new Date()
    const to = A.iso(today)
    let from = ''
    if (k === 'week') from = A.iso(A.addDays(today, -6))
    else if (k === 'month') from = A.iso(A.addDays(today, -29))
    else if (k === 'quarter') from = A.iso(A.addDays(today, -89))
    this.setData({ range: k, from, to: k === 'all' ? '' : to })
    this.load()
  },

  pickRange(e) {
    const k = e.currentTarget.dataset.k
    if (k === this.data.range) return
    haptic.light()
    this.applyRange(k)
  },

  pickStatus(e) {
    const v = e.currentTarget.dataset.v
    if (v === this.data.status) return
    haptic.light()
    this.setData({ status: v })
    this.load()
  },

  _filterMeta(over) {
    const d = Object.assign({}, this.data, over || {})
    const st = d.statuses.find((x) => x.v === d.status)
    const stu = d.students.find((x) => String(x.id) === String(d.studentId))
    const parts = []
    let activeFilterCount = 0

    if (st && st.v) {
      parts.push(st.t)
      activeFilterCount++
    }
    if (stu) {
      parts.push(stu.name)
      activeFilterCount++
    } else if (d.studentId) {
      parts.push('指定学员')
      activeFilterCount++
    }
    if (d.range === 'custom') {
      parts.push('自定义日期')
      activeFilterCount++
    }

    return {
      filtSummary: parts.length ? parts.join(' · ') : '状态 / 学员 / 日期',
      activeFilterCount,
      hasFilter: d.range !== 'week' || !!d.status || !!d.studentId
    }
  },

  resetFilter() {
    haptic.light()
    const today = new Date()
    const to = A.iso(today)
    const from = A.iso(A.addDays(today, -6))
    const meta = this._filterMeta({ range: 'week', status: '', studentId: '' })
    this.setData(Object.assign({ range: 'week', from, to, status: '', studentId: '' }, meta))
    this.load()
  },

  async loadStudents() {
    const role = getRole() || 'student'
    if (role !== 'teacher' && role !== 'parent') {
      this.setData(Object.assign({ students: [] }, this._filterMeta({ students: [] })))
      return
    }
    try {
      let students = []
      if (role === 'teacher') {
        const r = await student.options()
        if (!this._alive) return
        const opts = Array.isArray(r) ? r : ((r && r.items) || [])
        students = opts.map((s) => ({ id: s.id, name: s.realName || s.name || '学员' }))
      } else {
        const r = await parent.children()
        if (!this._alive) return
        const arr = Array.isArray(r) ? r : ((r && r.items) || [])
        students = arr.map((c) => ({ id: c.studentId || c.id, name: c.realName || c.name || '孩子' })).filter((x) => x.id)
      }
      this.setData(Object.assign({ students }, this._filterMeta({ students })))
    } catch (e) {
      // 学员列表加载失败不阻断课表加载
    }
  },

  pickStudent(e) {
    haptic.light()
    const id = e.currentTarget.dataset.id
    this.setData({ studentId: id === this.data.studentId ? '' : id })
    this.load()
  },

  onFrom(e) {
    haptic.light()
    this.setData({ from: e.detail.value, range: 'custom' })
    this.load()
  },

  onTo(e) {
    haptic.light()
    this.setData({ to: e.detail.value, range: 'custom' })
    this.load()
  },

  async load() {
    const { from, to, status, studentId } = this.data
    const meta = this._filterMeta()
    if (from && to && from > to) {
      this.setData(Object.assign({ loading: false, error: '开始日期不能晚于结束日期' }, meta))
      return
    }
    const seq = this._loadSeq + 1
    this._loadSeq = seq
    this.setData(Object.assign({ loading: true, error: '' }, meta))
    try {
      const query = { page: 1, pageSize: 200 }
      if (from) query.from = from
      if (to) query.to = A.iso(A.addDays(new Date(to.replace(/-/g, '/')), 1))
      if (status) query.status = Number(status)
      if (studentId) query.studentId = studentId
      const r = await schedule.list(query)
      if (!this._alive || seq !== this._loadSeq) return

      const todayIso = A.iso(new Date())
      const thisYear = new Date().getFullYear()
      const items = ((r && (r.items || r.list)) || []).map((raw) => {
        const it = A.toLesson(raw)
        const sm = statusMeta(it.st)
        return Object.assign({}, it, {
          skin: sm.skin,
          lb: it.lb || sm.label,
          roomText: it.r || '教室待定',
          whoText: it.p || ''
        })
      })

      const map = {}
      items.forEach((it) => {
        const d = it.d || ''
        if (!map[d]) map[d] = []
        map[d].push(it)
      })

      const groups = Object.keys(map)
        .sort()
        .map((d) => {
          const dt = new Date(d.replace(/-/g, '/'))
          const ok = !isNaN(dt.getTime())
          const y = ok ? dt.getFullYear() : thisYear
          const dateText = ok
            ? (y !== thisYear ? y + '年' : '') + (dt.getMonth() + 1) + '月' + dt.getDate() + '日'
            : d
          return {
            d,
            isToday: d === todayIso,
            dateText,
            dwd: ok ? WD[dt.getDay()] : '',
            items: map[d].sort((a, b) => (a.s < b.s ? -1 : 1))
          }
        })

      const hero = {
        count: items.length,
        done: items.filter((it) => it.st === 3).length,
        upcoming: items.filter((it) => it.st === 1 || it.st === 2).length
      }
      const RANGE_T = { week: '近一周', month: '近一月', quarter: '近三月', all: '全部课程', custom: '自定义范围' }
      const rangeLabel = RANGE_T[this.data.range] || '全部课程'
      const rangeSub = rangeSubText(this.data.from, this.data.to)
      this.setData({ groups, total: items.length, hero, rangeLabel, rangeSub, loading: false })
    } catch (e) {
      if (!this._alive || seq !== this._loadSeq) return
      this.setData({ loading: false, error: (e && e.message) || '课程加载失败' })
    }
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    haptic.light()
    wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + id })
  }
})
