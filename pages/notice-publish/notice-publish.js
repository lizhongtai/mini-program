const { getRole } = require('../../utils/role')
const { notice, file } = require('../../utils/api')
const haptic = require('../../utils/haptic')
const aiIntent = require('../../utils/ai-intent')
const tabNav = require('../../utils/tab-nav')
const sk = require('../../utils/sk')
const theme = require('../../utils/theme')
const rich = require('../../utils/rich')

/** 常用教培公告快捷模板：点选一键起草 */
const TPL_LIST = [
  {
    k: 'reschedule',
    label: '调课通知',
    title: '本周课程时间调整通知',
    html: '<p>各位同学及家长好：</p><p>因教学安排微调，原定课程时间调整如下：</p><ul><li>原定时间：请填写原时间</li><li>调整后时间：请填写新时间</li><li>上课地点：原教室不变</li></ul><p>请提前安排好出行时间，如有冲突请及时联系老师请假。</p>'
  },
  {
    k: 'holiday',
    label: '放假安排',
    title: '节假日停课与复课通知',
    html: '<p>各位同学及家长好：</p><p>结合节假日安排，本阶段停课与复课时间如下：</p><ul><li>停课时间：请填写起止日期</li><li>复课时间：请填写复课日期</li></ul><p>假期请督促孩子按时复习巩固，祝大家假期愉快！</p>'
  },
  {
    k: 'homework',
    label: '作业提醒',
    title: '本周阶段作业与复习提醒',
    html: '<p>各位同学及家长好：</p><p>本周课堂重点已学习完毕，请提醒孩子按时完成以下练习：</p><ul><li>完成本次课后配套练习</li><li>整理本周错题并拍照提交</li></ul><p>请在截止时间前于「作业」页提交，老师会逐一批改反馈。</p>'
  },
  {
    k: 'activity',
    label: '活动通知',
    title: '近期班级活动 / 测验通知',
    html: '<p>各位同学及家长好：</p><p>近期将开展阶段测验 / 主题活动，具体安排如下：</p><ul><li>活动时间：请填写时间</li><li>活动地点：请填写地点</li><li>需携带物品：笔、笔记本及相关教材</li></ul><p>请提前 10 分钟到场签到。</p>'
  }
]

/**
 * 发布公告 —— 正文用微信原生 <editor>（真富文本，可划词改格式）。
 * ═══════════════════════════════════════════════════════════════════
 *
 * 上一版是「一段一个 textarea」的积木式编辑器：能加粗整段、能插图，但
 *   · 改不了半句话（没有选区）；
 *   · 打两行就要上滑才能看到第一行 —— 表单里分给正文的只有一百来像素。
 *
 * 这一版是**写作台**，版面的顺序按「拇指够得到哪儿」排：
 *   ① 顶栏：取消 ｜ 实时字数 ｜ 完成      —— 出口在右上，和所有写作 App 一致
 *   ② 稿纸：正文编辑区，吃满剩余高度      —— 键盘以上全是它，永远整块可见
 *   ③ 工具坞：紧贴键盘上沿，一行九枚      —— 拇指落点，不占正文、不换行
 *
 * 工具坞的三层结构（fmt / head / more）是这一版最要紧的改动：
 *   · 上一版把 14 枚方框按钮平铺在正文**上方**，像一块调试面板：
 *     拇指要跨过半屏去按，编辑区被压掉 85px，还没开始写就先看见一堵按钮墙；
 *   · 现在常用格式常驻一行，标题等级与低频动作收进「H」「⋯」两个同位展开层 ——
 *     **在原位换内容而不是弹浮层**：editor 是原生组件，浮层在部分机型上会被它盖住。
 *
 * 格式上限跟着阅读端走（rich-text 只认固定标签白名单）：
 * 标题 H2/H3、正文、加粗/斜体/下划线/删除线、有序/无序列表、分割线、图片。
 * 引用（blockquote）editor 的 format 不支持，只能管理端排；这里不做半个。
 */

/** 回读格式时认识的键：一个都没有 = 这次载荷不可用，别拿它去覆盖本地状态 */
const ST_KEYS = ['header', 'bold', 'italic', 'underline', 'strike', 'list']

/** 正文上限：本页自设的口径（Notice.Content 是 nvarchar(max)，后端不卡）。
 *  超了只拦发布，不拦输入 —— 边打边被截断比事后提示更让人火大。 */
const LIMIT = 800

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 「3 段 · 128 字」—— 段落数让老师知道结构，字数让老师知道篇幅 */
function statOf(text) {
  const t = String(text || '').replace(/\s+$/, '')
  const chars = t.replace(/\s/g, '').length
  const paras = t.split(/\n+/).filter((x) => x.trim()).length
  if (!chars) return '还没写'
  return paras + ' 段 · ' + chars + ' 字'
}

Page({
  data: {
    denied: false,
    templates: TPL_LIST.map((x) => ({ k: x.k, label: x.label })),
    activeTpl: '',
    title: '',
    // 正文 HTML（入库用）与它的排版预览（表单里那张卡用）
    html: '',
    preview: '',
    total: 0,
    hasText: false,
    over: false,
    limit: LIMIT,
    stat: '还没写',
    // 写作台
    edOn: false,
    styleOpen: false,
    edPct: 0,
    kbH: 0,
    // 无键盘时工具坞要自己让开 Home 指示条
    safeBottom: 0,
    // 安全区：编辑层整体让开状态栏，顶栏与胶囊同排并让出它的宽度
    navTop: 64,
    navH: 32,
    rightInset: 100,
    // 正文起点：胶囊下沿再留 15px。整页没有顶栏，第一段「工具」必须从这里起，
    // 否则会压进状态栏/胶囊那条带（微信胶囊是原生浮层，画在 webview 之上）
    topPad: 111,
    // 开局就是「正文」档：一进编辑页「正文」这颗先亮着，
    // 用户才知道这排按钮是会响应的（全灭会被当成坏了）
    st: { p: true },
    // 投放对象
    audience: [],
    targetRoles: [],
    isTop: false,
    loading: true,
    error: '',
    submitting: false,
    errText: '',
    uploading: 0
  },

  onLoad() {
    this._ctx = null
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    this._picking = false
    this._dirty = false
    this._focused = false
    const m = sk.metrics()
    // Home 指示条的高度：键盘收起时工具坞贴在屏幕底，得把这一条让出来，
    // 否则最后一行按钮正好压在系统的横条上
    let safeBottom = 0
    let winH = 0
    try {
      const w = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const sa = w && w.safeArea
      winH = (w && w.windowHeight) || 0
      if (sa && winH) safeBottom = Math.max(0, winH - sa.bottom)
    } catch (e) {}
    // 矮屏（≈SE 一代）在键盘弹起后只剩 300 出头，胶囊下沿再留 15px 会把输入框挤没：
    // 这一档收到 8px，配合 wxss 的 max-height:620 紧缩档
    const navGap = winH && winH < 700 ? 8 : 15
    this.setData({
      navTop: m.navTop, navH: m.navHeight, rightInset: m.rightInset,
      // 兜底：万一 metrics 没给 topPad，就按「胶囊下沿 + 15」自己算
      topPad: m.navTop + m.navHeight + navGap,
      safeBottom: Math.round(safeBottom)
    })
    // 键盘高度：写作台靠它把自己压在键盘上方。
    // 无论编辑层开没开都记下来 —— 从标题输入框直接点进正文时，键盘**已经是弹着的**，
    // 高度不会再变化，onKeyboardHeightChange 不会补发。只认事件、不认上次的值，
    // 这一屏就会以 kbH=0 铺满整屏，工具坞被键盘整个盖住。
    this._alive = true
    this._kbH = 0
    this._kbCb = (r) => {
      this._kbH = (r && r.height) || 0
      if (!this.data.edOn || !this._alive) return
      this.setData({ kbH: this._kbH })
    }
    if (wx.onKeyboardHeightChange) wx.onKeyboardHeightChange(this._kbCb)
    this.load()
  },

  onShow() {
    if (this.data.denied) return
    // 对话里已经拟好的文案直接落进表单；「发给谁」是人该拍板的那一步，不替用户勾
    aiIntent.greet('/pages/notice-publish/notice-publish', (it) => this.fillFromAi(it))
  },

  onUnload() {
    this._alive = false
    if (this._kbCb && wx.offKeyboardHeightChange) wx.offKeyboardHeightChange(this._kbCb)
    if (this._kbTimer) { clearTimeout(this._kbTimer); this._kbTimer = null }
    if (this._fmtTimer) { clearTimeout(this._fmtTimer); this._fmtTimer = null }
    if (this._backTimer) { clearTimeout(this._backTimer); this._backTimer = null }
  },

  onPullDownRefresh() {
    if (this.data.denied || this.data.edOn) { wx.stopPullDownRefresh(); return }
    this.load().finally(() => wx.stopPullDownRefresh())
  },

  /* ---------- 投放对象 ---------- */

  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const res = await notice.audienceOptions()
      const arr = Array.isArray(res) ? res : ((res && (res.items || res.options)) || [])
      const audience = arr.map((x) => {
        if (typeof x === 'string' || typeof x === 'number') {
          return { code: x, label: String(x), desc: '', allowed: true, sel: true }
        }
        // 后端给的是 roleCode（NoticeAudienceOptionDto）。这里以前只翻 value/code/role/id
        // 四个名字，一个都对不上 → code 恒为 undefined → 整排选项被 filter 掉，
        // 页面永远显示「暂无可选对象」，且 targetRoles 为空、按下去只报「选一下发给谁」。
        const code = x.roleCode != null ? x.roleCode
          : (x.value != null ? x.value
            : (x.code != null ? x.code : (x.role != null ? x.role : x.id)))
        const allowed = x.allowed !== false
        return {
          code,
          label: x.roleName || x.label || x.name || x.text || String(code != null ? code : ''),
          desc: x.description || '',
          allowed,
          // 老师投不了「老师」：默认勾选听后端的 defaultSelected，不再前端一律全选
          sel: allowed && (x.defaultSelected != null ? !!x.defaultSelected : true)
        }
      }).filter((x) => x.code !== undefined && x.code !== null)

      this.setData({
        audience,
        targetRoles: audience.filter((a) => a.sel).map((a) => a.code),
        loading: false
      })
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '投放对象加载失败' })
    }
  },

  retry() { this.load() },

  toggleAud(e) {
    const code = String(e.currentTarget.dataset.code)
    const hit = this.data.audience.filter((a) => String(a.code) === code)[0]
    if (!hit) return
    if (!hit.allowed) {
      this.setData({ errText: hit.label + '不在你的投放范围里' + (hit.desc ? '（' + hit.desc + '）' : '') })
      return
    }
    const audience = this.data.audience.map((a) =>
      String(a.code) === code ? Object.assign({}, a, { sel: !a.sel }) : a)
    this.setData({
      audience,
      targetRoles: audience.filter((a) => a.sel).map((a) => a.code),
      errText: ''
    })
  },

  /* ---------- 写作台开关 ---------- */

  openEditor() {
    if (this.data.edOn) return
    // 每次打开都是一次新的编辑器实例：标记「这次要灌一次内容」，
    // 免得 bindready 再触发时把用户正在写的东西冲掉
    this._needInit = true
    // 聚焦态：改格式必须有光标，但不再用 toast 拦人 ——
    // 没聚焦时点工具会自动把光标落回去（见 fmt）
    this._focused = false
    this._dirty = false
    // 用「上一次已知的键盘高度」开局：键盘已经弹着时，第一帧就落在正确位置，
    // 不会先铺满整屏再跳上去
    this.setData({ edOn: true, styleOpen: false, kbH: this._kbH || 0, st: { p: true }, errText: '' })
    // 兜底：万一键盘根本没弹起来（外接键盘、聚焦被系统拒），上面那个「沿用上次高度」
    // 会让整层浮在半空、底下露出表单。350ms 后仍没聚焦就把底边放回屏幕底。
    if (this._kbTimer) clearTimeout(this._kbTimer)
    this._kbTimer = setTimeout(() => {
      if (this._alive && this.data.edOn && !this._focused && this.data.kbH) this.setData({ kbH: 0 })
    }, 350)
  },

  /** 取消：这次写的一律丢掉。真动过才问 —— 空手退出不该被弹窗拦一道 */
  cancelEditor() {
    if (!this._dirty) { this.closeSheet(); return }
    wx.showModal({
      title: '放弃这次修改？',
      content: '正文还没存进表单，退出后这次写的内容就没了。',
      confirmText: '放弃',
      cancelText: '继续写',
      confirmColor: theme.token('red'),
      success: (r) => { if (r.confirm) this.closeSheet() }
    })
  },

  /** 完成：把编辑器里的内容取回来，落成 HTML + 预览 */
  doneEditor() {
    if (this._up) { wx.showToast({ title: '图片还在上传，传完再点完成', icon: 'none' }); return }
    const ctx = this._ctx
    if (!ctx) { wx.showToast({ title: '编辑器还没就绪，稍等一下', icon: 'none' }); return }
    ctx.getContents({
      success: (r) => {
        this.commit((r && r.html) || '', (r && r.text) || '')
        this.closeSheet()
      },
      fail: () => wx.showToast({ title: '没读到正文，再点一次完成', icon: 'none' })
    })
  },

  closeSheet() {
    if (this._kbTimer) { clearTimeout(this._kbTimer); this._kbTimer = null }
    if (this._fmtTimer) { clearTimeout(this._fmtTimer); this._fmtTimer = null }
    if (this._ctx) {
      try { this._ctx.blur() } catch (e) {}
    }
    // 编辑器随 wx:if 一起销毁，下一次打开重新 ready、重新取 ctx
    this._ctx = null
    this._dirty = false
    wx.hideKeyboard({ complete: () => {} })
    this.setData({ edOn: false, styleOpen: false, kbH: 0, st: {} })
    // 编辑期间的 input 已经把 total/hasText 改成了「草稿」的值；
    // 取消时表单里那张卡还留着草稿的字数 —— 按已存的 html 重算一遍收口
    this.refreshStat()
  },

  /** 按「已存进表单的 html」重算字数/段数：取消、关闭、提交后都走这里（支持纯图片公告） */
  refreshStat() {
    const html = this.data.html || ''
    const text = rich.toText(html).replace(/\s+$/, '')
    const chars = text.replace(/\s/g, '').length
    const hasImg = /<img\b/i.test(html)
    this.setData({
      total: chars,
      edPct: Math.min(100, Math.round((chars / LIMIT) * 100)),
      over: chars > LIMIT,
      hasText: !!text.trim() || hasImg,
      stat: text.trim() ? statOf(text) : (hasImg ? '含图片内容' : '')
    })
  },

  /** 入库 HTML 与预览一起换：预览走 rich.toRichText，和阅读端同一张样式表 */
  commit(html, text) {
    const clean = rich.sanitizeHtml(html)
    const t = String(text || rich.toText(clean)).replace(/\s+$/, '')
    const chars = t.replace(/\s/g, '').length
    const hasImg = /<img\b/i.test(clean)
    this.setData({
      html: clean,
      preview: rich.toRichText(clean),
      total: chars,
      edPct: Math.min(100, Math.round((chars / LIMIT) * 100)),
      over: chars > LIMIT,
      hasText: !!t.trim() || hasImg,
      stat: t.trim() ? statOf(t) : (hasImg ? '含图片内容' : '')
    })
  },

  /* ---------- 编辑器事件 ---------- */

  onEdReady() {
    this.createSelectorQuery().select('#rich').context((res) => {
      this._ctx = (res && res.context) || null
      if (!this._ctx) return
      if (this._needInit) {
        this._needInit = false
        // 从已存的内容续写；没有就是空白页
        if (this.data.html) this._ctx.setContents({ html: this.data.html })
        // 上一次编辑时图片传完得晚、编辑器已经关了 —— 这里补插回去，别让老师白等
        const pend = this._pending || []
        this._pending = []
        pend.forEach((src) => this._ctx.insertImage({ src }))
      }
    }).exec()
  },

  onEdFocus() { this._focused = true },

  onEdBlur() { this._focused = false },

  onEdInput(e) {
    this._dirty = true
    const text = ((e && e.detail) || {}).text || ''
    const t = String(text).replace(/\s+$/, '')
    const chars = t.replace(/\s/g, '').length
    // 只更新计数与状态，不回写 html：每敲一个字就 setData 一大串 HTML 会拖慢输入
    this.setData({
      total: chars,
      edPct: Math.min(100, Math.round((chars / LIMIT) * 100)),
      over: chars > LIMIT,
      hasText: !!t.trim(),
      stat: statOf(t)
    })
  },

  toggleStylePanel() {
    haptic.light()
    this.setData({ styleOpen: !this.data.styleOpen })
  },

  hideEdKeyboard() {
    haptic.light()
    if (this._ctx) {
      try { this._ctx.blur() } catch (e) {}
    }
    wx.hideKeyboard({ complete: () => {} })
  },

  /**
   * 光标/选区样式变了 → 工具栏高亮跟着校准（这一层只负责「跟着光标走」）。
   *
   * ⚠ detail 就是**格式对象本身**，不是 { formats }：
   *   官方示例写的是 onStatusChange(e){ const formats = e.detail }。
   *   两种形状都认，老基础库万一包了一层也不会再瞎。
   *
   * ⚠ 空载荷必须忽略：某些情况下它会带着一个空对象来（比如刚 format 完、
   *   或者选区还没落定）。按「空 = 全是默认值」处理的话，会把 setHeading 刚点亮的
   *   高亮当场擦掉 —— 表现就是「点了按钮，闪一下又灭了」。
   */
  onEdStatus(e) {
    const d = (e && e.detail) || {}
    const f = (d.formats && typeof d.formats === 'object') ? d.formats : d
    if (!f || !ST_KEYS.some((k) => f[k] !== undefined)) return
    const hd = String(f.header || '').toUpperCase()
    this.setData({
      st: {
        h2: hd === 'H2',
        h3: hd === 'H3',
        p: !hd,
        bold: !!f.bold,
        italic: !!f.italic,
        underline: !!f.underline,
        strike: !!f.strike,
        ul: f.list === 'bullet',
        ol: f.list === 'ordered'
      }
    })
  },

  /**
   * 工具栏（14 枚全部平铺，没有展开层，所以这里只剩「执行」一种动作）。
   *
   * 官方文档：**对已经应用同样式的选区再设一次 = 取消样式**，
   * 所以每个按钮只做「设成这个值」，切换语义交给编辑器自己。
   * 「正文」是唯一的例外：它要把当前标题等级取消，得先把等级读出来再设一遍。
   */
  fmt(e) {
    const n = e.currentTarget.dataset.n
    const ctx = this._ctx
    if (!ctx) return
    haptic.light()

    // 撤销/重做/插图不依赖光标；改格式必须先有光标。
    // 判据是「此刻是否聚焦」而不是「这辈子聚焦过」：用户手动收起键盘后
    // 再点加粗，若按「聚焦过没有」判就会直接下单，但选区已经没了，format 静默失效。
    if (n !== 'undo' && n !== 'redo' && n !== 'img' && !this._focused) {
      try { ctx.focus() } catch (err) {}
      // focus 之后选区要等一帧才回来，紧接着 format 会打在旧位置上
      if (this._fmtTimer) clearTimeout(this._fmtTimer)
      this._fmtTimer = setTimeout(() => {
        if (this._alive && this._ctx === ctx) this.applyFmt(ctx, n)
      }, 60)
      return
    }
    this.applyFmt(ctx, n)
  },

  /**
   * 格式状态**本地立即翻**，不等 bindstatuschange。
   *
   * 只挂事件的问题：那个事件不是每个基础库都会准时给（有的要等光标动一下），
   * 于是「点了大标，按钮不亮」—— 用户没法确认自己按成功了。
   * 这里的赋值是**乐观更新**：先按我们刚下发的动作把开关翻过去，
   * 真实的回读（onEdStatus）到了会整体覆盖，所以不会长期漂移。
   */
  patchSt(patch) {
    this.setData({ st: Object.assign({}, this.data.st, patch) })
  },

  /** 标题三级是互斥的：设一档就要把另外两档清掉 */
  markHeading(level) {
    this.patchSt({ h2: level === 'H2', h3: level === 'H3', p: !level })
  },

  applyFmt(ctx, n) {
    const st = this.data.st || {}
    try {
      switch (n) {
        case 'undo': ctx.undo(); break
        case 'redo': ctx.redo(); break
        case 'bold':
        case 'italic':
        case 'underline':
        case 'strike':
          ctx.format(n)
          this.patchSt({ [n]: !st[n] })
          break
        case 'h2': {
          // 已经是 H2 就再设一次 = 取消，退回正文
          const to = st.h2 ? '' : 'H2'
          ctx.format('header', 'H2')
          this.markHeading(to)
          break
        }
        case 'h3': {
          const to = st.h3 ? '' : 'H3'
          ctx.format('header', 'H3')
          this.markHeading(to)
          break
        }
        case 'p':
          // 已经是正文就没得取消；有标题等级就把它按回段落
          if (st.h2) { ctx.format('header', 'H2'); this.markHeading('') }
          else if (st.h3) { ctx.format('header', 'H3'); this.markHeading('') }
          break
        case 'ul':
          ctx.format('list', 'bullet')
          this.patchSt({ ul: !st.ul, ol: false })
          break
        case 'ol':
          ctx.format('list', 'ordered')
          this.patchSt({ ol: !st.ol, ul: false })
          break
        case 'hr': ctx.insertDivider(); break
        case 'clear':
          ctx.removeFormat()
          this.patchSt({
            h2: false, h3: false, p: true,
            bold: false, italic: false, underline: false, strike: false,
            ul: false, ol: false
          })
          break
        case 'img': this.pickImage(); break
        default: break
      }
    } catch (err) {
      wx.showToast({ title: '这次没改上，再点一次', icon: 'none' })
    }
  },

  /* ---------- 图片 ---------- */

  pickImage() {
    if (this._picking) return
    this._picking = true
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      success: (r) => {
        const f = (r.tempFiles || [])[0]
        const path = f && (f.tempFilePath || f.filePath)
        if (!path) { this._picking = false; return }
        this._up = (this._up || 0) + 1
        this.setData({ uploading: this._up })
        wx.showLoading({ title: '上传中', mask: true })
        // 正文图片发布后改不了，所以存 fileUrl（永久裸链）；
        // viewUrl 是 2 小时预签名，第二天就是裂图
        file.upload(path).then((res) => {
          const url = res && (res.fileUrl || res.url)
          if (!url) throw new Error('没拿到图片地址')
          if (!this._alive) return
          this._dirty = true
          this._syncLeaveAlert(true)
          if (this._ctx) this._ctx.insertImage({ src: url })
          else {
            // 编辑器已经关了：先记下来，下次打开时补插（否则这张图就静默丢了）
            this._pending = (this._pending || []).concat([url])
            wx.showToast({ title: '图片传好了，下次打开正文会补上', icon: 'none' })
          }
        }).catch((err) => {
          if (this._alive) wx.showToast({ title: (err && err.message) || '图片没传上，再试一次', icon: 'none' })
        }).finally(() => {
          this._up = Math.max(0, (this._up || 1) - 1)
          if (this._alive) this.setData({ uploading: this._up })
          wx.hideLoading()
          this._picking = false
        })
      },
      fail: () => { this._picking = false }
    })
  },

  /* ---------- AI 预填 ---------- */

  fillFromAi(it) {
    const p = it.params || {}
    const patch = {}
    if (p.title) patch.title = p.title
    if (p.content) {
      // 对话里给的是整串纯文本：按换行切成段落，别整坨塞进一个 <p>
      const lines = String(p.content).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
      const html = lines.map((x) => '<p>' + esc(x) + '</p>').join('')
      const text = lines.join('\n')
      const chars = text.replace(/\s/g, '').length
      patch.html = html
      patch.preview = rich.toRichText(html)
      patch.total = chars
      patch.over = chars > LIMIT
      patch.edPct = Math.min(100, Math.round((chars / LIMIT) * 100))
      patch.hasText = !!text.trim()
      patch.stat = statOf(text)
    }
    if (!Object.keys(patch).length) return false
    this._syncLeaveAlert(true)
    this.setData(patch)
    return true
  },

  toggleTop() {
    haptic.light()
    this.setData({ isTop: !this.data.isTop })
  },

  _syncLeaveAlert(dirty) {
    try {
      if (dirty && !this._leaveAlertOn) {
        this._leaveAlertOn = true
        wx.enableAlertBeforeUnload({ message: '通知草稿尚未发布，确定离开吗？' })
      } else if (!dirty && this._leaveAlertOn) {
        this._leaveAlertOn = false
        wx.disableAlertBeforeUnload()
      }
    } catch (e) {}
  },

  onTitle(e) {
    const val = e.detail.value
    this.setData({ title: val, errText: '' })
    if (val && val.trim()) this._syncLeaveAlert(true)
  },

  applyTpl(e) {
    const k = e.currentTarget.dataset.k
    const tpl = TPL_LIST.find((x) => x.k === k)
    if (!tpl) return
    haptic.light()
    const doApply = () => {
      this.setData({ title: tpl.title, activeTpl: tpl.k, errText: '' })
      this.commit(tpl.html, '')
    }
    if ((this.data.title || '').trim() || this.data.hasText) {
      wx.showModal({
        title: '套用「' + tpl.label + '」模板？',
        content: '会替换当前已填写的标题和正文内容。',
        confirmText: '套用',
        confirmColor: theme.token('red'),
        success: (r) => { if (r.confirm) doApply() }
      })
      return
    }
    doApply()
  },

  /* ---------- 发布 ---------- */

  submit() {
    const d = this.data
    if (d.submitting) return
    const fail = (msg) => {
      haptic.heavy()
      this.setData({ errText: msg })
      wx.showToast({ title: msg, icon: 'none' })
    }
    if (!(d.title || '').trim()) { fail('给公告起个标题'); return }
    if (!d.hasText) { fail('公告正文还没写'); return }
    if (d.over) { fail('正文 ' + d.total + ' 字，超了 ' + (d.total - d.limit) + ' 字'); return }
    if (d.uploading > 0) { fail('还有图片在上传，传完就能发了'); return }
    if (!d.targetRoles.length) { fail('选一下发给谁'); return }

    const content = rich.sanitizeHtml(d.html)
    if (!content) { fail('公告正文还没写'); return }

    this.setData({ submitting: true, errText: '' })
    notice.publish({
      title: d.title.trim(),
      content,
      targetRoles: d.targetRoles,
      isTop: d.isTop
    }).then(() => {
      if (!this._alive) return
      haptic.medium()
      this._syncLeaveAlert(false)
      wx.showToast({ title: '公告已发布', icon: 'success' })
      this._backTimer = setTimeout(() => {
        if (this._alive) wx.navigateBack()
      }, 700)
    }).catch((e) => {
      if (!this._alive) return
      haptic.heavy()
      this.setData({ submitting: false })
      wx.showToast({ title: (e && e.message) || '发布失败', icon: 'none' })
    })
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
