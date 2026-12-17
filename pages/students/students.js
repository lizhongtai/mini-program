const { getRole } = require('../../utils/role')
const tabNav = require('../../utils/tab-nav')
const { student } = require('../../utils/api')
const aiIntent = require('../../utils/ai-intent')
const A = require('../../utils/adapter')

Page({
  data: {
    denied: false,
    keyword: '',
    list: [],
    total: 0,
    loading: true,
    searching: false,
    capped: false,
    error: ''
  },

  onLoad() {
    this._alive = true
    this._reqSeq = 0
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    this.load()
  },

  onUnload() {
    this._alive = false
  },

  onShow() {
    if (this.data.denied) return
    aiIntent.greet('/pages/students/students', (it) => this.filterFromAi(it))
  },

  /**
   * 学员没有 id 级解析器，能带过来的只有名字 —— 那就把名字填进搜索框，列表自然只剩那一个。
   * @returns {boolean} 真筛了才免掉公共层那句提示
   */
  filterFromAi(it) {
    const name = String((it.params || {}).student || (it.fields || {})['学员'] || '').trim()
    if (!name) return false
    this.setData({ keyword: name })
    this.load()
    return true
  },

  onPullDownRefresh() {
    if (this.data.denied) { wx.stopPullDownRefresh(); return }
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  async load() {
    const seq = ++this._reqSeq
    this.setData({ loading: true, error: '' })
    const kw = this.data.keyword.trim()
    try {
      const r = await student.list({ page: 1, pageSize: 50, keyword: kw })
      if (!this._alive || seq !== this._reqSeq) return
      const items = (r && r.items) || []
      this.setData({
        list: items.map((it, i) => Object.assign(A.toStudentCell(it, i), {
          ini: String((it && (it.realName || it.name)) || '学').slice(0, 1),
          hue: (i * 47 + 200) % 360,      // 照片底色：每人独立色相
          tilt: (i % 3 - 1) * 1.2,        // 张贴倾斜 ±1.2°（外扩≤2px，不越边线）
          tapeL: 18 + ((i * 23) % 52),    // 胶带横向位置 18%~70%
          tapeR: (i % 3 - 1) * 2.4,       // 胶带角度 = 卡角 × 2（随卡走）
          tapeW: 46 + ((i * 11) % 21),    // 胶带宽度 46~66px
          tapeY: -12 + ((i * 5) % 7),     // 胶带纵向 -12~-6px
          z: (i % 2) + 1                  // 叠贴层级：右列轻压左列
        })),
        total: (r && r.total) || items.length,
        // 空列表有两种成因，页面上必须是两句话：搜不到要给「清空」，真没人要给盼头
        searching: !items.length && !!kw,
        capped: items.length >= 50,
        loading: false
      })
    } catch (e) {
      if (!this._alive || seq !== this._reqSeq) return
      this.setData({ loading: false, error: (e && e.message) || '学员加载失败' })
    }
  },

  retry() { this.load() },

  onKeyword(e) { this.setData({ keyword: e.detail.value }) },
  onSearch() { this.load() },

  clearKeyword() {
    this.setData({ keyword: '' })
    this.load()
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: '/pages/student-detail/student-detail?id=' + id })
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
