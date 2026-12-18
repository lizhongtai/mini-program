/**
 * 方案 D 旗舰终版 · 精工镂空黄铜压纸夹 + 一体化活页索引盒
 * 1:1 复刻 HTML 交互动效 + 真实课次三态精准映射 + WXS 60fps 丝滑指针跟随
 */
const haptic = require('../../utils/haptic')
const theme = require('../../utils/theme')

/**
 * 严格按真实课次状态判断左侧空仓状态（绝不拿装饰配色 tagClass 当状态！）：
 *  - live     : 进行中（lessonSt === 2 或文案含「进行 / 上课中」）
 *  - done     : 已完成（lessonSt === 3 或文案含「完成 / 结束 / 已上 / 结课」）
 *  - upcoming : 待上课（其余所有未开课 / 已排课状态）
 */
function inferBayStatus(c) {
  if (!c) return 'upcoming'
  const st = Number(c.lessonSt || 0)
  const txt = String(c.tagText || '')
  const bPre = String(c.bPre || '')
  if (st === 2 || /进行|上课中/.test(txt)) return 'live'
  if (st === 3 || /完成|结束|已上|结课/.test(txt) || bPre.indexOf('已结束') !== -1) return 'done'
  return 'upcoming'
}

function statusLabelOf(bayStatus) {
  if (bayStatus === 'live') return '进行中'
  if (bayStatus === 'done') return '已完成'
  return '待上课'
}

Component({
  properties: {
    cards: {
      type: Array,
      value: [],
      observer(v) {
        const arr = Array.isArray(v) ? v : []
        if (!this._attached) {
          this._pending = arr
          return
        }
        const ids = arr.map((c) => String(c.id)).join(',')
        if (ids && ids === this._ids) {
          this.refreshCards(arr)
          return
        }
        this.build(arr)
      }
    }
  },

  data: {
    isDark: false,
    list: [],
    activeIdx: 0,
    activeCard: {},
    isDense: false,
    scrollIntoId: '',
    canScrollUp: false,
    canScrollDown: false,
    runnerY: 28,
    runnerInstant: true,
    runnerState: { y: 28, instant: true, seq: 0 },
    // 供 WXS 60fps 渲染层计算指针位置
    slotPitch: 44,
    slotH: 39,
    padTop: 4,
    trayH: 238,
    shifting: false,
    armLifted: false,
    armGlint: false,
    cardAnim: '',
    cardDragging: false,
    cardDragStyle: '',
    diag: ''
  },

  pageLifetimes: {
    show() {
      this._animLock = false
      this.syncTheme()
      if (this.data.list.length) {
        this.measureMetricsAndRunner(true)
      }
    }
  },

  lifetimes: {
    attached() {
      this._attached = true
      this.syncTheme()
      if (theme && typeof theme.subscribe === 'function') {
        this._unsubTheme = theme.subscribe(() => this.syncTheme())
      }
      const pending = this._pending != null ? this._pending : this.data.cards
      this._pending = null
      this.build(pending)
    },
    ready() {
      if ((this.data.list || []).length !== (this.data.cards || []).length) {
        this.build(this.data.cards || [])
      } else if (this.data.list.length) {
        setTimeout(() => this.measureMetricsAndRunner(true), 60)
      }
    },
    detached() {
      this._attached = false
      this.clearTimers()
      if (this._unsubTheme) {
        this._unsubTheme()
        this._unsubTheme = null
      }
    }
  },

  methods: {
    syncTheme() {
      const dark = !!(theme && typeof theme.isDark === 'function' && theme.isDark())
      if (dark !== this.data.isDark) {
        this.setData({ isDark: dark })
      }
    },

    clearTimers() {
      clearTimeout(this._t1)
      clearTimeout(this._t2)
      clearTimeout(this._t3)
      clearTimeout(this._tMeasure)
    },

    syncCards(cards) {
      const arr = Array.isArray(cards) ? cards : (this.data.cards || [])
      const ids = arr.map((c) => String(c.id)).join(',')
      if (ids !== this._ids) {
        this.build(arr)
      } else {
        this.refreshCards(arr)
      }
    },

    normalizeList(cards) {
      return (cards || []).map((c, idx) => {
        const bayStatus = inferBayStatus(c)
        const totalCells = Math.max(0, Math.min(8, Number(c.progCells) || 0))
        const filledCells = totalCells
          ? Math.max(0, Math.min(totalCells, Math.round(((Number(c.progW) || 0) / 100) * totalCells)))
          : 0
        const progCellList = []
        for (let i = 0; i < totalCells; i++) {
          progCellList.push({ idx: i, on: i < filledCells })
        }
        return Object.assign({}, c, {
          bayStatus,
          bayLabel: statusLabelOf(bayStatus),
          idxNo: idx + 1 < 10 ? '0' + (idx + 1) : String(idx + 1),
          progCellList
        })
      })
    },

    refreshCards(cards) {
      const list = this.normalizeList(cards)
      if (!list.length) return
      const idx = Math.min(this.data.activeIdx || 0, list.length - 1)
      this.setData({
        list,
        activeIdx: idx,
        activeCard: list[idx]
      })
    },

    build(cards) {
      this.clearTimers()
      this._animLock = false
      const list = this.normalizeList(cards)
      this._ids = list.map((c) => String(c.id)).join(',')

      // 默认优先定位到「进行中」课程，其次第一个「待上课」，否则第 1 节
      let initIdx = list.findIndex((c) => c.bayStatus === 'live')
      if (initIdx < 0) initIdx = list.findIndex((c) => c.bayStatus === 'upcoming')
      if (initIdx < 0) initIdx = 0

      this.setData({
        list,
        activeIdx: initIdx,
        activeCard: list[initIdx] || {},
        isDense: list.length > 5,
        scrollIntoId: list.length > 5 ? 'bay-' + initIdx : '',
        canScrollUp: false,
        canScrollDown: list.length > 5,
        shifting: false,
        armLifted: false,
        armGlint: false,
        cardAnim: '',
        diag: list.length ? '' : '今天暂无排课'
      }, () => {
        this._tMeasure = setTimeout(() => this.measureMetricsAndRunner(true), 60)
      })
    },

    /** 一次性量出容器高度、单槽高度与步距，并精确对齐中轴双翼黄铜滑块 */
    measureMetricsAndRunner(instant) {
      const list = this.data.list || []
      if (!list.length) return
      const idx = this.data.activeIdx
      const q = this.createSelectorQuery()
      q.select('.bay-tray').boundingClientRect()
      q.select('#bay-' + idx).boundingClientRect()
      q.select('#bay-0').boundingClientRect()
      if (list.length > 1) q.select('#bay-1').boundingClientRect()
      q.exec((res) => {
        if (!res || !res[0] || !res[1]) return
        const tray = res[0]
        const slot = res[1]
        const slot0 = res[2]
        const slot1 = res[3]
        const trayH = Math.round(tray.height || 238)
        const slotH = Number((slot.height || 39).toFixed(1))
        const pitch = (slot0 && slot1)
          ? Number(Math.max(slotH, slot1.top - slot0.top).toFixed(1))
          : Number((slotH + 5).toFixed(1))
        const padTop = 4

        let y = (slot.top - tray.top) + slot.height / 2 - 14
        const minY = 6
        const maxY = Math.max(minY, trayH - 34)
        y = Math.max(minY, Math.min(maxY, y))

        this._trayH = trayH
        this._runnerSeq = (this._runnerSeq || 0) + 1
        const finalY = Number(y.toFixed(1))
        this.setData({
          trayH,
          slotH,
          slotPitch: pitch,
          padTop,
          runnerInstant: !!instant,
          runnerY: finalY,
          runnerState: { y: finalY, instant: !!instant, seq: this._runnerSeq }
        })
      })
    },

    /** 仅在上下遮罩状态翻转时低频更新，绝不在滚动中触发任何 DOM 查询或频繁 setData */
    onBayScrollState(e) {
      const d = e && e.detail ? e.detail : {}
      const top = d.scrollTop || 0
      const sh = d.scrollHeight || 0
      const ch = this._trayH || this.data.trayH || 238
      const up = top > 4
      const down = sh > 0 ? (sh - ch - top) > 4 : false
      if (up !== this.data.canScrollUp || down !== this.data.canScrollDown) {
        this.setData({ canScrollUp: up, canScrollDown: down })
      }
    },

    onSlotTap(e) {
      const idx = Number(e.currentTarget.dataset.idx)
      this.selectCourse(idx)
    },

    onClampTap() {
      const n = (this.data.list || []).length
      if (n <= 1) return
      this.selectCourse((this.data.activeIdx + 1) % n)
    },

    /** 单段单次翻页联动：直接切至目标课卡并只播放一次同向滑入，彻底杜绝「先退再进」的双页视觉 */
    selectCourse(newIdx, dir) {
      const list = this.data.list || []
      if (newIdx < 0 || newIdx >= list.length) return
      if (newIdx === this.data.activeIdx) return
      if (this._animLock) return

      this.clearTimers()
      this._animLock = true
      const moveUp = dir ? (dir === 'up') : (newIdx > this.data.activeIdx)
      try { haptic.tap && haptic.tap() } catch (e) {}

      // 单拍切卡 (0ms)：立刻切换目标课卡，仅做一次顺滑单向进场（220ms），不再有离场+进场两段翻页
      this.setData({
        activeIdx: newIdx,
        activeCard: list[newIdx],
        scrollIntoId: list.length > 5 ? 'bay-' + newIdx : '',
        shifting: true,
        armGlint: false,
        armLifted: true,
        cardDragging: false,
        cardDragStyle: '',
        cardAnim: moveUp ? 'slide-in-from-down' : 'slide-in-from-up'
      }, () => {
        this.measureMetricsAndRunner(false)
      })

      // 压纸夹轻落扫光 (230ms)：卡片已到位静止，仅收合压纸夹
      this._t1 = setTimeout(() => {
        this.setData({
          armLifted: false,
          armGlint: true
        })
      }, 230)

      // 解锁收尾 (330ms)：终态与静止态完全一致，无二次跳动
      this._t2 = setTimeout(() => {
        this._animLock = false
        this.setData({
          shifting: false,
          cardAnim: ''
        })
      }, 330)
    },

    onCardTouchStart(e) {
      const t = e.touches && e.touches[0]
      this._touchY = t ? t.clientY : 0
      this._touchX = t ? t.clientX : 0
      this._lastOffset = 0
      this._swiped = false
      this._isVertical = false
    },

    /** catchtouchmove 阻止冒泡，彻底避免下拉卡片时触发整页下拉刷新，并提供纵向阻尼跟手 */
    onCardTouchMove(e) {
      if (this._animLock || !this._touchY) return
      const t = e.touches && e.touches[0]
      if (!t) return
      const dy = t.clientY - this._touchY
      const dx = t.clientX - this._touchX
      if (!this._isVertical) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return
        if (Math.abs(dy) >= Math.abs(dx)) this._isVertical = true
        else return
      }
      const list = this.data.list || []
      const atTop = this.data.activeIdx <= 0
      const atBottom = this.data.activeIdx >= list.length - 1
      const hitEdge = (dy > 0 && atTop) || (dy < 0 && atBottom)
      const damp = hitEdge ? 0.18 : 0.42
      const raw = dy * damp
      const maxPull = hitEdge ? 14 : 34
      const offset = Math.max(-maxPull, Math.min(maxPull, Math.round(raw)))
      if (Math.abs(offset - (this._lastOffset || 0)) < 2) return
      this._lastOffset = offset
      this.setData({
        cardDragging: true,
        cardDragStyle: 'transform:translate3d(0,' + offset + 'px,0);'
      })
    },

    onCardTouchEnd(e) {
      const t = e.changedTouches && e.changedTouches[0]
      const startY = this._touchY
      const startX = this._touchX
      this._touchY = 0
      this._lastOffset = 0
      const wasDragging = this.data.cardDragging

      if (!t || !startY) {
        if (wasDragging) this.setData({ cardDragging: false, cardDragStyle: '' })
        return
      }
      const dy = t.clientY - startY
      const dx = t.clientX - startX
      const list = this.data.list || []

      if (Math.abs(dy) >= 24 && Math.abs(dy) > Math.abs(dx)) {
        this._swiped = true
        const dir = dy < 0 ? 'up' : 'down'
        const next = dir === 'up'
          ? Math.min(list.length - 1, this.data.activeIdx + 1)
          : Math.max(0, this.data.activeIdx - 1)
        if (next !== this.data.activeIdx) {
          this.selectCourse(next, dir)
          return
        }
        // 到顶/到底轻触回弹反馈
        try { haptic.light && haptic.light() } catch (err) {}
      }
      if (wasDragging) {
        this.setData({ cardDragging: false, cardDragStyle: '' })
      }
    },

    onCardTap() {
      if (this._swiped) {
        this._swiped = false
        return
      }
      this.openDetail()
    },

    onStripTap() {
      this.openDetail()
    },

    openDetail() {
      const card = this.data.activeCard
      if (!card || !card.id) return
      this.triggerEvent('carddetail', { id: card.id, lessonId: card.lessonId })
    },

    onAct(e) {
      const ds = e.currentTarget.dataset || {}
      this.triggerEvent('cardaction', { id: ds.id, ai: Number(ds.ai) })
    }
  }
})
