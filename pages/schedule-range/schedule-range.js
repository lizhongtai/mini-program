const { schedule, student } = require('../../utils/api')
const haptic = require('../../utils/haptic')
const A = require('../../utils/adapter')

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/**
 * 统计头副标题的区间文案。
 * 同年省略年份（10.17 — 10.23），跨年才写全（2025.12.28 — 2026.01.03）。
 * 原因：`.hero-l` 在 375pt 下只有约 103px（右侧三段微型统计各占 ≈60px），
 *      带年份的写法约 110px，必然折成两行、把统计头顶高 16px。
 */
function rangeSubText(from, to) {
  if (!from || !to) return '不限时间'
  const a = String(from).split('-')
  const b = String(to).split('-')
  const md = (p) => p[1] + '.' + p[2]
  if (a.length === 3 && b.length === 3 && a[0] === b[0]) {
    return md(a) + ' — ' + md(b)
  }
  return String(from).replace(/-/g, '.') + ' — ' + String(to).replace(/-/g, '.')
}

Page({
  /**
   * 请求序号：只让「最新一次」load 的结果落地。
   * 连续点范围（近一周 → 近一月 → 全部）时会有多个请求同时在飞，
   * 先发的慢请求可能后回，把列表和**统计头**覆盖成上一个范围的数据
   * —— 表现就是「按钮已经切到近一月，上面的统计数字还是近一周的」。
   */
  _loadSeq: 0,

  toggleFiltFold() {
    haptic.light()
    this.setData({ filtFold: !this.data.filtFold })
  },

  data: {
    filtFold: false,
    range: 'week',        // week / month / quarter / all / custom
    status: '',           // '' 全部 / '1' 待上课 / '2' 进行中 / '3' 已完成 / '4' 已取消
    studentId: '',        // '' 全部学员 / 具体学员 id
    students: [],         // 学员选项 [{ id, name }]
    ranges: [
      { k: 'week', t: '近一周', sub: '7 天' },
      { k: 'month', t: '近一月', sub: '30 天' },
      { k: 'quarter', t: '近三月', sub: '90 天' },
      { k: 'all', t: '全部', sub: '不限' }
    ],
    statuses: [
      { v: '', t: '全部状态', c: '' },
      { v: '1', t: '待上课', c: 's' },
      { v: '2', t: '进行中', c: 'o' },
      { v: '3', t: '已完成', c: 'g' },
      { v: '4', t: '已取消', c: 'r' }
    ],
    from: '',
    to: '',
    groups: [],
    total: 0,
    hero: { count: 0, done: 0, upcoming: 0 },
    rangeLabel: '近一周',
    rangeSub: '',
    /** 筛选面板头部：当前条件一句话摘要 + 是否偏离默认（决定「重置」按钮显不显示） */
    filtSummary: '近一周 · 全部状态',
    hasFilter: false,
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

  /**
   * 范围快捷：**从今天往前回看**
   *   近一周 = 今天−6 天 ~ 今天（含今天共 7 天）
   *   近一月 = 今天−29 天 ~ 今天（30 天）
   *   近三月 = 今天−89 天 ~ 今天（90 天）
   *   全部   = 不限
   *
   * ⚠️ 旧实现是 from=今天、to=今天+N（**往后**看未来），与"近"的语义相反：
   * 老师打开这个页面是想回顾已经上过哪些课、有没有漏反馈，
   * 往后看只能看到还没发生的排课，等于把"历史"过滤掉了。
   */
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

  /** 计算筛选摘要 + 「重置」按钮显隐（纯函数，便于合并进单次 setData） */
  _filterMeta(over) {
    const d = Object.assign({}, this.data, over || {})
    const RT = { week: '近一周', month: '近一月', quarter: '近三月', all: '全部', custom: '自定义' }
    const st = d.statuses.find((x) => x.v === d.status)
    const stu = d.students.find((x) => String(x.id) === String(d.studentId))
    const parts = [RT[d.range] || '全部']
    parts.push(st && st.v ? st.t : '全部状态')
    if (stu) parts.push(stu.name)
    else if (d.studentId) parts.push('指定学员')
    return {
      filtSummary: parts.join(' · '),
      hasFilter: d.range !== 'week' || !!d.status || !!d.studentId
    }
  },

  /** 一键回到默认视图：近一周 · 全部状态 · 全部学员 */
  resetFilter() {
    haptic.light()
    const today = new Date()
    const to = A.iso(today)
    const from = A.iso(A.addDays(today, -6))
    const meta = this._filterMeta({ range: 'week', status: '', studentId: '' })
    this.setData(Object.assign({ range: 'week', from, to, status: '', studentId: '' }, meta))
    this.load()
  },

  /** 拉取学员列表（老师/管理员才有数据；学生/家长返回空数组则不显示该筛选行） */
  async loadStudents() {
    try {
      const r = await student.options()
      if (!this._alive) return
      const opts = Array.isArray(r) ? r : ((r && r.items) || [])
      const students = opts.map((s) => ({ id: s.id, name: s.realName || s.name || '学员' }))
      this.setData(Object.assign({ students }, this._filterMeta({ students })))
    } catch (e) {
      // 学员列表加载失败不阻断课表加载
    }
  },

  /** 选学员：再点同一学员取消筛选 */
  pickStudent(e) {
    haptic.light()
    const id = e.currentTarget.dataset.id
    this.setData({ studentId: id === this.data.studentId ? '' : id })
    this.load()
  },

  onFrom(e) {
    this.setData({ from: e.detail.value, range: 'custom' })
    this.load()
  },

  onTo(e) {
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
    // 领一个序号；只有序号仍是最新的那次才允许 setData（见 Page 上的 _loadSeq 注释）
    const seq = this._loadSeq + 1
    this._loadSeq = seq
    this.setData(Object.assign({ loading: true, error: '' }, meta))
    try {
      const query = { page: 1, pageSize: 200 }
      if (from) query.from = from
      // ⚠️ 后端 BuildScheduleQueryAsync 用的是 `s.StartTime < query.To`（**排他**）：
      // 直接把「止」传成今天，会把今天 00:00 之后开始的课全部排除在外，
      // 「近一周」看上去就少了最近一天。所以请求时把终点推到次日 00:00，
      // 界面上的「止」仍显示用户选的那一天（data.to 不参与计算）。
      if (to) query.to = A.iso(A.addDays(new Date(to.replace(/-/g, '/')), 1))
      if (status) query.status = Number(status)
      if (studentId) query.studentId = studentId
      const r = await schedule.list(query)
      // 迟到的旧响应：直接丢弃，连 loading 都不碰（那是新请求的状态）
      if (!this._alive || seq !== this._loadSeq) return
      const items = ((r && (r.items || r.list)) || []).map(A.toLesson)
      // 按日期分组（升序），组头带「周几」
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
          return {
            d,
            dnum: ok ? String(dt.getDate()).padStart(2, '0') : '--',
            dwd: ok ? WD[dt.getDay()] : '',
            // 短日期：26.9.10（两位年 + 点分 + 月日不补零），周几另行展示
            dfull: ok
              ? String(dt.getFullYear()).slice(-2) + '.' + (dt.getMonth() + 1) + '.' + dt.getDate()
              : d,
            dLabel: d + ' · ' + (ok ? WD[dt.getDay()] : ''),
            items: map[d].sort((a, b) => (a.s < b.s ? -1 : 1))
          }
        })
      // 派生：统计头（由同一批 items 汇总，不额外请求）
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
      // 旧请求的失败同样不能覆盖新请求的状态
      if (!this._alive || seq !== this._loadSeq) return
      this.setData({ loading: false, error: (e && e.message) || '课程加载失败' })
    }
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + id })
  }
})
