/**
 * 微信式折叠叠卡 · 回退版 + _order 层位模型（2026-10-18）
 *
 * 手势（第一版形态，皇上圣裁保留）：
 *   · 手势绑 .deck 容器；纵向拖动跟手 + 视差 + 阻尼 + 上飞翻页
 *
 * 层位模型（本轮升级，修复「换位瞬间跳变」）：
 *   · this._order = 层位权威源（_order[0] = 顶卡 id）；wx:for 列表 = 节点池，顺序恒定
 *   · 所有层位变化（换位/翻页）只按 _order 重写各卡 style —— 节点永不被移动，
 *     .dc 类样式的 spring transition 自然生效（list 重排会移动 wx:for 节点、中断 transition，
 *     这就是此前「换位瞬间跳变」的根因）
 *
 * 点击交互（对齐原型 + 皇上指令）：
 *   · 点下层卡下半部分（标签条，capture 意图标记）→ 松手必平滑换位，绝不翻页
 *   · 点顶卡任何非按钮位置（轻点，|d| < 翻页阈值）→ onEnd 瞬间直接打开课程详情
 *     （不等 tap、不播回弹 —— 移除「先划走再弹详情」）
 *   · 带力度的拖动 → 翻页（与详情互斥）
 */
const STRIDE_D = 52
const haptic = require('../../utils/haptic')

function screenScale() {
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    return (info.windowWidth || 375) / 392
  } catch (e) {
    return 375 / 392
  }
}

Component({
  properties: {
    cards: {
      type: Array,
      value: [],
      observer(v) {
        const arr = Array.isArray(v) ? v : []
        if (!this._attached) { this._pending = arr; return }
        // 内容（顺序 + id）未变时**不重建**：否则页面每次 setData(cards)
        // 都会把 _order 重置、顶卡跳回第一张 —— 表现为「翻着翻着突然卡住/跳回」
        const ids = arr.map((c) => String(c.id)).join(',')
        if (ids && ids === this._ids) return
        this.build(arr)
      }
    }
  },

  data: {
    list: [],
    diag: '',
    deckH: 268,
    orderStr: '',
    stepPx: STRIDE_D,
    layoutState: null,
    canPrev: false,   // 首页「上一张」置灰
    canNext: true,    // 末页「下一张」置灰
  },

  /** 页面回到前台：释放可能残留的翻页锁（否则切走再回来点按钮「没反应」） */
  pageLifetimes: {
    show() {
      this._busy = false
      if (this._order && this._order.length) this.layout(false)
    },
    hide() {
      this._clearTimers()
      this._busy = false
    }
  },

  lifetimes: {
    attached() {
      this._attached = true
      const pending = this._pending != null ? this._pending : this.data.cards
      this._pending = null
      this.build(pending)
    },
    ready() {
      const cards = this.data.cards || []
      const list = this.data.list || []
      if (list.length !== cards.length) {
        this.build(cards)
      }
    },
    detached() {
      this._attached = false
      this._clearTimers()
    }
  },

  methods: {
    _clearTimers() {
      clearTimeout(this._dealTimer)
      clearTimeout(this._flipTimer)
      clearTimeout(this._unlockTimer)
      clearTimeout(this._fitTimer)
      clearTimeout(this._topTimer)
    },

    safeRun(tag, fn) {
      try {
        return fn()
      } catch (e) {
        this._err = tag + ':' + ((e && e.message) || 'unknown')
        console.error('[sk-deck] ' + this._err)
        try { this._busy = false; this.layout(false) } catch (e2) {}
        this.setData({ diag: this._err })
        return undefined
      }
    },

    syncCards(cards) {
      const arr = Array.isArray(cards) ? cards : (this.data.cards || [])
      if ((this.data.list || []).length !== arr.length) {
        this.build(arr)
      }
    },

    /* ---------- 布局（_order 权威源） ---------- */
    build(cards) {
      const arr = cards || []
      this._step = STRIDE_D * screenScale()
      this._busy = false
      this._dragging = false
      this._moved = false
      this._lastFrame = 0
      // 节点池：顺序恒定，永不重排
      const list = arr.map((c) => Object.assign({}, c, {
        style: this.tagStyle('transition:none;' + this.posStyle(0)),
        top: false,
        lift: false,
        hit: false
      }))
      // 层位权威源：_order[0] = 顶卡 id
      this._order = arr.map((c) => String(c.id))
      this._allIds = arr.map((c) => String(c.id))   // 原始顺序，用于「3 / 8」位置文案
      this._ids = this._allIds.join(',')            // 内容指纹：observer 据此判断是否需重建
      // 高度先按估算值占位（避免首帧塌陷），随后 measureFit() 用**实测卡高 + 实测翻页行高**
      // 精算一次 —— 卡片高度随内容变化（有无按钮/几行文字），固定常量必然留下空白或压住翻页行
      const VIS = Math.min(arr.length, 4)
      // hint 行已移出 .deck 触摸区（独立兄弟节点），高度只含卡片区
      const deckH = arr.length
        ? Math.round((this._cardH || 186) + (VIS - 1) * this._step)
        : 212
      const posMap = {}
      for (let i = 0; i < list.length; i++) {
        const pos = this.posOf(list[i].id)
        posMap[String(list[i].id)] = pos
        list[i].top = pos === 0
      }
      this._posMap = posMap
      this._seq = (this._seq || 0) + 1
      const initMode = arr.length > 1 ? 'deal-pre' : 'snap'
      this.setData({
        list,
        deckH,
        diag: '',
        orderStr: this._order.join(','),
        stepPx: this._step || STRIDE_D,
        canPrev: arr.length > 1,
        canNext: arr.length > 1,
        layoutState: {
          seq: this._seq,
          order: this._order.slice(),
          step: this._step || STRIDE_D,
          mode: initMode,
          instantId: ''
        }
      })
      // 开场发牌扇开动画：先收束到顶部起手帧，再错峰平滑扇开到各自层位
      if (arr.length > 1) {
        clearTimeout(this._dealTimer)
        this._dealTimer = setTimeout(() => this.safeRun('deal', () => {
          if (!this._attached) return
          this.layout(true, { mode: 'deal' })
        }), 36)
      }
      // 等一帧渲染完成再实测（setData 后立即查询会拿到旧布局）
      clearTimeout(this._fitTimer)
      this._fitTimer = setTimeout(() => this.measureFit(), 80)
    },

    posOf(id) {
      return this._order.indexOf(String(id))
    },

    posStyle(pos) {
      const step = this._step || STRIDE_D
      const rot = pos ? (pos % 2 ? 0.4 : -0.4) : 0
      return 'z-index:' + (100 - pos) + ';' +
        'transform:translate3d(0px,' + (pos * step).toFixed(1) + 'px,0px) rotate(' + rot + 'deg) scale(' + (1 - pos * 0.012) + ');' +
        'opacity:' + (pos > 3 ? 0 : 1) + ';'
    },

    tagStyle(str) {
      // 不再拼接 --t 时间戳：CSS 未引用它，而每帧变化的尾串会让 diff 永远判定“有变化”，
      // 白白抬高 setData 的数据量与样式重算次数
      return str
    },

    /** 按 _order 通知 WXS 单一权威源重排全部卡片 —— 节点永不动，无样式打架 */
    layout(anim, extra) {
      const patch = {}
      const posMap = {}
      const list = this.data.list || []
      for (let i = 0; i < list.length; i++) {
        const pos = this.posOf(list[i].id)
        posMap[String(list[i].id)] = pos
        patch['list[' + i + '].top'] = pos === 0
      }
      this._posMap = posMap
      this._seq = (this._seq || 0) + 1
      patch.orderStr = this._order.join(',')
      patch.stepPx = this._step || STRIDE_D
      patch.layoutState = Object.assign({
        seq: this._seq,
        order: this._order.slice(),
        step: this._step || STRIDE_D,
        mode: anim ? 'anim' : 'snap',
        instantId: ''
      }, extra || {})
      this.setData(patch)
    },

    /** 顶卡（_order[0]）在节点池中的索引 */
    /** 同步翻页按钮可用态与位置文案（首页禁用上一张、末页禁用下一张） */
    /**
     * 同步位置文案与按钮态
     * · 循环翻页：除「只有 1 节」外按钮恒可用（不置灰、不卡住）
     * · 位置按顶卡在**原始顺序**中的索引计算，循环回首节时显示 1 / N
     */
    updateNav() {
      const n = this._order.length
      this.setData({
        canPrev: n > 1,
        canNext: n > 1
      })
    },

    /**
     * 实测顶卡高度 + 翻页行高度，按「可见层数」精算卡组高度。
     * 卡片高度会随内容变化（有无签到按钮、课程名是否换行），写死常量必然出现
     * 「底部大空白」或「翻页行被压住」；实测后两者都消除。
     */
    measureFit() {
      if (!this._attached || !this.data.list || !this.data.list.length) return
      const q = this.createSelectorQuery ? this.createSelectorQuery() : null
      if (!q) return
      q.select('.dc').boundingClientRect()
      q.exec((res) => {
        if (!this._attached) return
        const cardH = res && res[0] && res[0].height
        if (!cardH) return
        const n = this.data.list.length
        const VIS = Math.min(n, 4)
        const step = this._step || STRIDE_D
        // hint 行已移出容器，deckH 只需容纳卡片区
        const h = Math.round(cardH + (VIS - 1) * step)
        this._cardH = cardH
        if (Math.abs(h - this.data.deckH) > 1) this.setData({ deckH: h })
      })
    },

    topIdx() {
      const topId = String(this._order[0])
      return this.data.list.findIndex((c) => String(c.id) === topId)
    },

    /* ---------- 翻页（WXS 已完成顶卡抛飞，逻辑层安全轮转并通知 WXS 归位） ---------- */
    onWxsCommit(e) {
      this._wxsSwipedAt = Date.now()
      const dir = (e && e.dir) || 1
      const flyId = (e && e.flyId) || String(this._order[0] || '')
      this._commitFlip(dir, flyId, true)
    },

    onWxsBounce() {
      this._wxsSwipedAt = Date.now()
      haptic.light()
    },

    _commitFlip(dir, flyId, alreadyFlying) {
      if (this._busy || this._order.length <= 1) return
      this._busy = true
      haptic.light()
      clearTimeout(this._flipTimer)
      clearTimeout(this._unlockTimer)

      if (dir > 0) {
        // 右滑 / 下一张：原版右飞淡出 → 轮转落底保持透明 → 24ms 后淡入，其余卡弹性推进
        if (!alreadyFlying) {
          this._seq = (this._seq || 0) + 1
          this.setData({
            layoutState: {
              seq: this._seq,
              order: this._order.slice(),
              step: this._step || STRIDE_D,
              mode: 'fly-next',
              flyId: flyId
            }
          })
        }
        this._flipTimer = setTimeout(() => this.safeRun('flip-next', () => {
          if (!this._order.length) { this._busy = false; return }
          this._order.push(this._order.shift())
          const backId = String(this._order[this._order.length - 1] || '')
          this.layout(true, { mode: 'bottom-hide', instantId: backId })
          this.updateNav()
          this._flipTimer = setTimeout(() => this.safeRun('flip-next-in', () => {
            this.layout(true, { fadeInId: backId })
            this._busy = false
          }), 28)
        }), 250)
      } else {
        // 左滑 / 上一张：与原版 prev() 完全一致 —— 末卡直接升顶，全叠卡顺滑弹性重排
        this._order.unshift(this._order.pop())
        const enterId = String(this._order[0] || '')
        if (alreadyFlying) {
          const patch = { orderStr: this._order.join(',') }
          const list = this.data.list || []
          for (let i = 0; i < list.length; i++) {
            patch['list[' + i + '].top'] = String(list[i].id) === enterId
          }
          this.setData(patch)
          this.updateNav()
          this._flipTimer = setTimeout(() => this.safeRun('flip-prev-done', () => {
            this.layout(false)
            this._busy = false
          }), 520)
        } else {
          this.layout(true)
          this.updateNav()
          this._flipTimer = setTimeout(() => { this._busy = false }, 520)
        }
      }

      this._unlockTimer = setTimeout(() => { this._busy = false }, 550)
    },

    next() {
      if (this._order.length <= 1) return
      this._commitFlip(1, String(this._order[0] || ''), false)
    },

    prev() {
      if (this._order.length <= 1) return
      this._commitFlip(-1, String(this._order[0] || ''), false)
    },

    /* ---------- 点击 ---------- */
    onPrevCard() {
      this.prev()
    },

    onNextCard() {
      this.next()
    },

    onCardTap(e) {
      if (this._moved || this._tapHandled) return
      if (this._wxsSwipedAt && Date.now() - this._wxsSwipedAt < 260) return
      // 下层卡的可见部分只有露条（strip 捕获换位），主体被上层覆盖——
      // 能点到主体的一定是顶卡，data-id 逻辑保持简单
      const id = String(e.currentTarget.dataset.id)
      const idx = this.posOf(id)
      if (idx > 0) {
        this.bringToTop(idx)
        return
      }
      // 顶卡轻点：按 _order[0] 取**当前顶卡**再开详情
      // （此前用 list[0] 是节点池第一个元素，与层位无关 → 无论翻到哪张都打开第一节课）
      const topId = String(this._order[0] || '')
      const card = this.data.list.find((c) => String(c.id) === topId) || this.data.list[0]
      if (!card) return
      haptic.light()
      this.triggerEvent('carddetail', { id: card.id, lessonId: card.lessonId })
    },

    /** 抽到顶：_order 重排 + layout(true) —— WXS 平滑换位 */
    bringToTop(idx) {
      if (this._busy) return
      if (idx <= 0 || idx >= this._order.length) return
      this._busy = true
      haptic.light()
      this.safeRun('top', () => {
        const id = this._order.splice(idx, 1)[0]
        this._order.unshift(id)
        this.layout(true)
        clearTimeout(this._topTimer)
        this._topTimer = setTimeout(() => { this._busy = false }, 420)
      })
    },

    onAct(e) {
      const now = Date.now()
      if (now - (this._lastActAt || 0) < 350) return
      this._lastActAt = now
      haptic.light()
      const { id, ai } = e.currentTarget.dataset
      this.triggerEvent('cardaction', { id, ai: Number(ai) })
    }
  }
})
