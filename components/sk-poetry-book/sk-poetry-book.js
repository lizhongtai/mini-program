const theme = require('../../utils/theme')
const haptic = require('../../utils/haptic')
const { poetry } = require('../../utils/api')
const { renderImpactButton } = require('../../utils/sakuga-impact')

/**
 * 每日一句 · 经典圆球复古扭蛋机（Gachapon） + Motion Prompt #1-266 冲击按钮
 * · 14 颗带半透明纸卷细节与球面高光的 2D 真实圆壁物理碰撞胶囊
 * · 机械棘轮旋钮（手势顺时针拧动 / 轻点丝滑连转一整圈）+ 机械计数器
 * · 一镜到底抛物线出蛋放大 → 冲击按钮（压扁蓄力 → 松手反色歪斜 + 冲击星/烟团/晶片/「砰！」/颤动弧/烟圈/对勾）→ 签卡丝滑弹涌
 * · 配色 100% 动态取自 utils/theme.js，零硬编码色
 */

const FALLBACK_QUOTES = [
  { sentence: '慢慢来，谁还没有一个努力的过程。', author: '', name: '每日一句' },
  { sentence: '把今天过好，明天自然会顺着光走来。', author: '', name: '手账拾光' },
  { sentence: '所有的美好，都在认真生活的路途中。', author: '', name: '每日一句' },
  { sentence: '不必慌张，花有花期，人有时运。', author: '', name: '每日一句' },
  { sentence: '保持热爱，奔赴下一场山海。', author: '', name: '网络' },
  { sentence: '哪怕微光点点，也能照亮脚下的路。', author: '', name: '每日一句' },
  { sentence: '心有所期，忙而不茫。', author: '', name: '每日一句' },
  { sentence: '认真讲好每一堂课，本身就是最温柔的坚持。', author: '', name: '手账拾光' },
  { sentence: '日子是自己的，温柔一点，再勇敢一点。', author: '', name: '每日一句' },
  { sentence: '你走过的每一步，都在悄悄开花。', author: '', name: '手账拾光' }
]

const EGG_COLORS = ['red', 'yellow', 'blue', 'green', 'peach', 'sky', 'mint']
const LUCK_META = [
  { tag: '今日幸运蛋', stamp: '吉' },
  { tag: '灵感彩蛋', stamp: '灵' },
  { tag: '好心情签', stamp: '悦' },
  { tag: '温柔拾光', stamp: '暖' },
  { tag: '上上好签', stamp: '运' },
  { tag: '星光盲盒', stamp: '光' }
]
const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const IMPACT_W = 340
const IMPACT_H = 240
// 按钮右侧有 6px 实心投影，中心微调 -3px 让“按钮+投影”视觉整体绝对水平居中
const IMPACT_BX = 167
const IMPACT_BY = 146

function todayParts() {
  const d = new Date()
  return {
    todayStr: (d.getMonth() + 1) + '月' + d.getDate() + '日',
    todayWeek: WEEK_NAMES[d.getDay()]
  }
}

function buildQuoteView(item) {
  const text = (item && item.sentence) ? String(item.sentence).trim() : FALLBACK_QUOTES[0].sentence
  const who = (item && item.author) ? String(item.author).trim() : ''
  const from = (item && item.name) ? String(item.name).trim() : ''
  let source = ''
  if (who && from && who !== from) source = '— ' + who + ' · ' + from
  else if (who) source = '— ' + who
  else if (from) source = '— ' + from
  return { text, source }
}

function mixRgb(hexA, hexB, r) {
  const expand = (h) => {
    const s = String(h || '').replace('#', '')
    return s.length === 3 ? (s[0] + s[0] + s[1] + s[1] + s[2] + s[2]) : s.padEnd(6, '0')
  }
  const parse = (h) => {
    const full = expand(h)
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
  }
  const a = parse(hexA)
  const b = parse(hexB)
  const rr = Math.round(a[0] + (b[0] - a[0]) * r)
  const gg = Math.round(a[1] + (b[1] - a[1]) * r)
  const bb = Math.round(a[2] + (b[2] - a[2]) * r)
  return 'rgb(' + rr + ',' + gg + ',' + bb + ')'
}

Component({
  data: Object.assign({
    visible: false,
    open: false,
    phase: 'idle', // idle | turning | dispensing | dropping | ready | cracking | cracked
    shaking: false,
    loading: false,
    knobDeg: 0,
    knobSmooth: false,
    drawCount: 0,
    drawStr: '00',
    eggColor: 'red',
    luckTag: LUCK_META[0].tag,
    luckStamp: LUCK_META[0].stamp,
    quote: buildQuoteView(FALLBACK_QUOTES[0]),
    impactMounted: false,
    impactPressing: false
  }, todayParts()),

  lifetimes: {
    attached() {
      this._alive = true
      this._fallbackIdx = Math.floor(Math.random() * FALLBACK_QUOTES.length)
      this._lastText = ''
      this._knobDeg = 0
      this._impactState = { mode: 'idle', pressStart: 0, pressDur: 0.32, relStart: 0 }
      this._unsubTheme = theme.subscribe(() => {
        this._palette = this._buildPalette()
        this._impactPalCache = null
        this._drawImpactStatic()
        if (this._alive && this.data.visible && this._canvas) {
          this._drawBalls()
        }
      })
      this._palette = this._buildPalette()
    },
    detached() {
      this._alive = false
      this._clearTimers()
      this._stopDomeLoop()
      this._stopImpactLoop()
      if (this._unsubTheme) {
        this._unsubTheme()
        this._unsubTheme = null
      }
    }
  },

  pageLifetimes: {
    hide() {
      this._clearTimers()
      this._stopDomeLoop()
      this._stopImpactLoop()
    },
    show() {
      if (this._alive && this.data.visible && this.data.phase !== 'cracked' && this._canvas) {
        this._startDomeLoop()
      }
    }
  },

  methods: {
    noop() {},

    _clearTimers() {
      clearTimeout(this._tOpen)
      clearTimeout(this._tClose)
      clearTimeout(this._tSpin1)
      clearTimeout(this._tSpin2)
      clearTimeout(this._tSpin3)
      clearTimeout(this._tSpinDone)
      clearTimeout(this._tDispense)
      clearTimeout(this._tDrop)
      clearTimeout(this._tAutoRel)
      clearTimeout(this._tCrackEgg)
      clearTimeout(this._tRevealCard)
      clearTimeout(this._tImpactCleanup)
      clearTimeout(this._tShake)
    },

    _buildPalette() {
      const dark = theme.isDark()
      const t = dark ? theme.DARK : theme.LIGHT
      return {
        dark,
        card: t.card,
        paper: t.paper,
        ink: t.ink,
        ink2: t.ink2,
        red: t.red,
        yellow: t.yellow,
        blue: t.blue,
        green: t.green,
        white: t.white,
        peach: mixRgb(t.red, t.card, 0.42),
        sky: mixRgb(t.blue, t.card, 0.42),
        mint: mixRgb(t.green, t.card, 0.42)
      }
    },

    // 根据当前彩蛋主题色 + 手账暖色令牌生成立体烤漆冲击按钮色板（零硬编码，与扭蛋机/签卡浑然一体）
    _getImpactPalette() {
      const pal = this._palette || this._buildPalette()
      const dark = pal.dark
      const eggKey = this.data.eggColor || 'red'
      const cacheKey = (dark ? '1' : '0') + ':' + eggKey
      if (this._impactPalCache && this._impactPalCacheKey === cacheKey) {
        return this._impactPalCache
      }
      const t = dark ? theme.DARK : theme.LIGHT
      const eggBaseMap = {
        red: t.red,
        yellow: t.yellow,
        blue: t.blue,
        green: t.green,
        peach: t.red,
        sky: t.blue,
        mint: t.green
      }
      const isSoftEgg = eggKey === 'yellow' || eggKey === 'peach' || eggKey === 'sky' || eggKey === 'mint'
      const baseHex = eggBaseMap[eggKey] || t.red

      // 浅彩蛋配柔和糖果漆面 + 墨色字；深彩蛋配浓郁复古烤漆 + 暖白字
      const btnBgTop = isSoftEgg
        ? mixRgb(baseHex, t.card, eggKey === 'yellow' ? 0.14 : 0.32)
        : mixRgb(baseHex, t.white, dark ? 0.08 : 0.12)
      const btnBgBot = isSoftEgg
        ? mixRgb(baseHex, t.card, eggKey === 'yellow' ? 0.0 : 0.18)
        : mixRgb(baseHex, t.ink, dark ? 0.12 : 0.14)
      const btnLip = isSoftEgg
        ? mixRgb(baseHex, t.ink, 0.22)
        : mixRgb(baseHex, t.ink, 0.34)
      const lightInk = dark ? t.paper : t.card
      const btnText = isSoftEgg ? t.ink : lightInk
      const btnDeco = isSoftEgg ? t.red : t.yellow
      const btnDash = isSoftEgg ? t.ink : lightInk
      const checkCol = isSoftEgg ? t.red : t.yellow

      const res = {
        fill: t.card,
        hi: dark ? t.white : t.white,
        shade: dark ? mixRgb(baseHex, t.paper, 0.45) : mixRgb(baseHex, t.card, 0.48),
        btnShadow: dark ? mixRgb(t.paper, t.ink, 0.32) : mixRgb(t.ink, t.card, 0.72),
        btnBgTop,
        btnBgBot,
        btnLip,
        btnText,
        btnDeco,
        btnDash,
        checkCol,
        invBg: isSoftEgg ? t.ink : t.card,
        invText: isSoftEgg ? t.card : t.ink,
        line: t.ink,
        accent: dark ? t.red : mixRgb(t.red, t.yellow, 0.12),
        ink: t.ink
      }
      this._impactPalCacheKey = cacheKey
      this._impactPalCache = res
      return res
    },

    openMachine() {
      if (this.data.visible) return
      haptic.light()
      this._clearTimers()
      this._stopImpactLoop()
      this._knobDeg = 0
      this.triggerEvent('toggle', { open: true })
      this.setData(Object.assign({
        visible: true,
        open: false,
        phase: 'idle',
        knobDeg: 0,
        impactMounted: false,
        impactPressing: false
      }, todayParts()), () => {
        this._tOpen = setTimeout(() => {
          if (!this._alive) return
          this.setData({ open: true })
          this._initDomeCanvas()
        }, 28)
      })
    },

    closeMachine() {
      if (!this.data.visible || !this.data.open) return
      haptic.light()
      this._clearTimers()
      this._stopDomeLoop()
      this._stopImpactLoop()
      this.setData({ open: false })
      this.triggerEvent('toggle', { open: false })
      this._tClose = setTimeout(() => {
        if (!this._alive) return
        this.setData({
          visible: false,
          phase: 'idle',
          impactMounted: false,
          impactPressing: false
        })
        this._canvas = null
        this._ctx = null
        this._impactCanvas = null
        this._impactCtx = null
      }, 280)
    },

    /* ═══ 1. 圆形玻璃球 14 颗精绘物理碰撞胶囊 ═══ */
    _initDomeCanvas() {
      const q = this.createSelectorQuery()
      q.select('#gachaDomeCanvas')
        .fields({ node: true })
        .exec((res) => {
          if (!this._alive || !res || !res[0] || !res[0].node) return
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
          const dpr = Math.min(info.pixelRatio || 2, 2)
          const w = 230
          const h = 218
          canvas.width = Math.round(w * dpr)
          canvas.height = Math.round(h * dpr)
          ctx.scale(dpr, dpr)

          this._canvas = canvas
          this._ctx = ctx
          this._dw = w
          this._dh = h
          this._initBalls()
          this._startDomeLoop()
        })
    },

    _initBalls() {
      const cols = [
        'red', 'yellow', 'blue', 'green', 'peach', 'sky', 'mint',
        'red', 'yellow', 'blue', 'peach', 'green', 'sky', 'mint'
      ]
      const w = this._dw || 230
      const h = this._dh || 218
      const balls = []
      for (let i = 0; i < cols.length; i++) {
        const col = i % 4
        const row = Math.floor(i / 4)
        balls.push({
          x: w * 0.25 + col * 38 + (Math.random() - 0.5) * 10,
          y: h * 0.28 + row * 32 + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 2.4,
          vy: (Math.random() - 0.5) * 1.4,
          r: 17,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.08,
          color: cols[i]
        })
      }
      this._balls = balls
    },

    _startDomeLoop() {
      if (!this._alive || !this._canvas || this._rafId) return
      this._domeStillFrames = 0
      const tick = () => {
        if (!this._alive || !this._canvas) {
          this._rafId = null
          return
        }
        const moving = this._stepBalls()
        this._drawBalls()
        if (!moving) {
          this._domeStillFrames = (this._domeStillFrames || 0) + 1
          if (this._domeStillFrames >= 10) {
            this._rafId = null
            return
          }
        } else {
          this._domeStillFrames = 0
        }
        if (this._canvas.requestAnimationFrame) {
          this._rafId = this._canvas.requestAnimationFrame(tick)
        } else {
          this._rafId = setTimeout(tick, 16)
        }
      }
      if (this._canvas.requestAnimationFrame) {
        this._rafId = this._canvas.requestAnimationFrame(tick)
      } else {
        this._rafId = setTimeout(tick, 16)
      }
    },

    _stopDomeLoop() {
      if (this._rafId) {
        if (this._canvas && this._canvas.cancelAnimationFrame) {
          try { this._canvas.cancelAnimationFrame(this._rafId) } catch (e) {}
        } else {
          clearTimeout(this._rafId)
        }
        this._rafId = null
      }
    },

    _kickBalls(power) {
      const balls = this._balls
      if (!balls) return
      for (let i = 0; i < balls.length; i++) {
        balls[i].vx += (Math.random() - 0.5) * power * 1.5
        balls[i].vy -= (0.45 + Math.random() * 0.85) * power
        balls[i].vrot += (Math.random() - 0.5) * 0.26
      }
      this._domeStillFrames = 0
      this._startDomeLoop()
    },

    shakeDome() {
      if (this.data.phase !== 'idle') return
      haptic.light()
      this._kickBalls(8.4)
      clearTimeout(this._tShake)
      this.setData({ shaking: true })
      this._tShake = setTimeout(() => {
        if (this._alive) this.setData({ shaking: false })
      }, 340)
    },

    _stepBalls() {
      const balls = this._balls
      if (!balls) return
      const w = this._dw || 230
      const h = this._dh || 218
      const cx = w / 2
      const cy = h / 2 - 2
      const rx = w / 2 - 5
      const ry = h / 2 - 6

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        b.vy += 0.34
        b.vx *= 0.965
        b.vy *= 0.965
        b.x += b.vx
        b.y += b.vy
        b.rot += b.vrot
        // 明显衰减角速度，静置后迅速刹停不再打转
        b.vrot *= 0.88

        // 真实圆形/椭圆玻璃球内壁约束
        const ex = (b.x - cx) / (rx - b.r)
        const ey = (b.y - cy) / (ry - b.r)
        const d2 = ex * ex + ey * ey
        if (d2 > 1) {
          const d = Math.sqrt(d2)
          const nx = ex / d
          const ny = ey / d
          b.x = cx + nx * (rx - b.r)
          b.y = cy + ny * (ry - b.r)
          const vn = b.vx * nx + b.vy * ny
          if (vn > 0) {
            // 低速碰撞不回弹，直接吸收法向速度，防止持续微震
            const bounce = vn > 0.65 ? 1.24 : 1.0
            b.vx -= bounce * vn * nx
            b.vy -= bounce * vn * ny
            // 壁面切向摩擦
            b.vx *= 0.88
            b.vy *= 0.88
            const vt = b.vx * (-ny) + b.vy * nx
            if (Math.abs(vt) > 0.55) {
              b.vrot = vt * 0.025
            } else {
              b.vrot *= 0.6
            }
          }
        }

        // 底部漏斗平台承托
        if (b.y + b.r > h - 8) {
          b.y = h - 8 - b.r
          if (Math.abs(b.vy) > 0.65) {
            b.vy = -Math.abs(b.vy) * 0.34
          } else {
            b.vy = 0
          }
          b.vx *= 0.84
          if (Math.abs(b.vx) > 0.45) {
            b.vrot = b.vx * 0.032
          } else {
            b.vx = 0
            b.vrot *= 0.5
          }
        }

        // 休眠阈值：极微小残留速度直接归零，落定后完全静止
        if (Math.abs(b.vx) < 0.08) b.vx = 0
        if (Math.abs(b.vy) < 0.08 && b.y > cy) b.vy = 0
        if (Math.abs(b.vrot) < 0.004) b.vrot = 0
      }

      // 胶囊间弹性碰撞（柔和阻尼 + 静止防抖）
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          const a = balls[i]
          const b = balls[j]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 0.01
          const minDist = a.r + b.r
          if (dist < minDist) {
            const nx = dx / dist
            const ny = dy / dist
            const overlap = (minDist - dist) * 0.48
            a.x -= nx * overlap
            a.y -= ny * overlap
            b.x += nx * overlap
            b.y += ny * overlap
            const dvx = b.vx - a.vx
            const dvy = b.vy - a.vy
            const rel = dvx * nx + dvy * ny
            if (rel < -0.18) {
              const imp = -rel * 0.55
              a.vx -= imp * nx
              a.vy -= imp * ny
              b.vx += imp * nx
              b.vy += imp * ny
            }
          }
        }
      }
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        if (b.vx !== 0 || b.vy !== 0 || b.vrot !== 0) return true
      }
      return false
    },

    _drawBalls() {
      const ctx = this._ctx
      const balls = this._balls
      const pal = this._palette || this._buildPalette()
      if (!ctx || !balls) return
      ctx.clearRect(0, 0, this._dw, this._dh)

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]
        const col = pal[b.color] || pal.red
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(b.rot)

        // 下半奶白壳（带隐约纸卷）
        ctx.beginPath()
        ctx.arc(0, 0, b.r, 0, Math.PI, false)
        ctx.closePath()
        ctx.fillStyle = pal.card
        ctx.fill()

        ctx.save()
        ctx.globalAlpha = 0.38
        ctx.fillStyle = pal.paper
        ctx.fillRect(-6.5, 3, 13, 5.5)
        ctx.strokeStyle = pal.ink2
        ctx.lineWidth = 0.8
        ctx.strokeRect(-6.5, 3, 13, 5.5)
        ctx.restore()

        // 上半彩壳
        ctx.beginPath()
        ctx.arc(0, 0, b.r, Math.PI, 0, false)
        ctx.closePath()
        ctx.fillStyle = col
        ctx.fill()

        // 底部柔和立体暗弧
        ctx.save()
        ctx.beginPath()
        ctx.arc(0, 0, b.r - 1.5, 0.25, Math.PI - 0.25, false)
        ctx.strokeStyle = pal.ink
        ctx.globalAlpha = 0.12
        ctx.lineWidth = 3
        ctx.stroke()
        ctx.restore()

        // 腰带拼缝
        ctx.fillStyle = pal.paper
        ctx.fillRect(-b.r, -1.5, b.r * 2, 3)
        ctx.beginPath()
        ctx.moveTo(-b.r, -1.5); ctx.lineTo(b.r, -1.5)
        ctx.moveTo(-b.r, 1.5); ctx.lineTo(b.r, 1.5)
        ctx.lineWidth = 1.15
        ctx.strokeStyle = pal.ink
        ctx.stroke()

        // 外轮廓墨线
        ctx.beginPath()
        ctx.arc(0, 0, b.r, 0, Math.PI * 2)
        ctx.lineWidth = 1.75
        ctx.strokeStyle = pal.ink
        ctx.stroke()

        // 立体月牙高光
        ctx.beginPath()
        ctx.ellipse(-5.5, -7, 4.8, 2.3, -0.5, 0, Math.PI * 2)
        ctx.fillStyle = pal.card
        ctx.globalAlpha = 0.82
        ctx.fill()

        ctx.restore()
      }
    },

    /* ═══ 2. 机械旋钮交互（手势拧满 360° 或轻点丝滑连转一整圈） ═══ */
    onKnobStart(e) {
      if (this.data.phase !== 'idle') return
      const t = e.touches && e.touches[0]
      if (!t) return
      this._knobDragging = true
      this._knobStartX = t.clientX
      this._knobStartY = t.clientY
      this._knobTickStep = 0
      this._knobBaseDeg = this._knobDeg
      this.setData({ knobSmooth: false })
    },

    onKnobMove(e) {
      if (!this._knobDragging || this.data.phase !== 'idle') return
      const t = e.touches && e.touches[0]
      if (!t) return
      const dist = Math.hypot(t.clientX - this._knobStartX, t.clientY - this._knobStartY)
      const deltaDeg = Math.min(360, Math.max(0, Math.round(dist * 2.8)))
      const nextDeg = this._knobBaseDeg + deltaDeg
      const tickStep = Math.floor(deltaDeg / 60)
      if (tickStep > this._knobTickStep) {
        this._knobTickStep = tickStep
        haptic.light()
        this._kickBalls(3.8)
      }
      this._knobDeg = nextDeg
      const nowMs = Date.now()
      if (nowMs - (this._knobSentAt || 0) >= 16 && Math.abs(nextDeg - (this._knobSentDeg || 0)) >= 2) {
        this._knobSentAt = nowMs
        this._knobSentDeg = nextDeg
        this.setData({ knobDeg: nextDeg })
      }

      if (deltaDeg >= 345) {
        this._knobDragging = false
        this._knobDeg = this._knobBaseDeg + 360
        this.setData({ phase: 'turning', knobSmooth: true, knobDeg: this._knobDeg })
        clearTimeout(this._tSpinDone)
        this._tSpinDone = setTimeout(() => {
          if (this._alive) this._triggerDispense()
        }, 160)
      }
    },

    onKnobEnd() {
      if (!this._knobDragging) return
      this._knobDragging = false
      if (this.data.phase !== 'idle') return
      this._autoSpinKnob()
    },

    _autoSpinKnob() {
      if (this.data.phase !== 'idle') return
      const targetDeg = (this._knobBaseDeg || this._knobDeg) + 360
      this._knobDeg = targetDeg
      haptic.light()
      this._kickBalls(6.2)
      this.setData({ phase: 'turning', knobSmooth: true, knobDeg: targetDeg })

      this._tSpin1 = setTimeout(() => { if (this._alive) { haptic.light(); this._kickBalls(4.8) } }, 170)
      this._tSpin2 = setTimeout(() => { if (this._alive) { haptic.light(); this._kickBalls(4.5) } }, 340)
      this._tSpin3 = setTimeout(() => { if (this._alive) { haptic.light(); this._kickBalls(3.8) } }, 500)

      this._tSpinDone = setTimeout(() => {
        if (this._alive) this._triggerDispense()
      }, 590)
    },

    /* ═══ 3. 一镜到底丝滑出蛋 → 挂载冲击按钮 ═══ */
    _triggerDispense() {
      const color = EGG_COLORS[Math.floor(Math.random() * EGG_COLORS.length)]
      const luck = LUCK_META[Math.floor(Math.random() * LUCK_META.length)]
      const nextCount = this.data.drawCount + 1
      this._kickBalls(8.2)
      this._fetchQuote(this.data.drawCount > 0)

      // 第 1 拍（0~280ms）：挡门推开，彩蛋从出蛋口探头滚出
      this.setData({
        phase: 'dispensing',
        shaking: true,
        eggColor: color,
        luckTag: luck.tag,
        luckStamp: luck.stamp,
        drawCount: nextCount,
        drawStr: String(nextCount).padStart(2, '0'),
        impactMounted: false,
        impactPressing: false
      })

      clearTimeout(this._tShake)
      this._tShake = setTimeout(() => {
        if (this._alive) this.setData({ shaking: false })
      }, 320)

      // 第 2 拍（280ms）：无缝接力，同一颗彩蛋抛物线丝滑跃起放大到正中上方
      clearTimeout(this._tDispense)
      this._tDispense = setTimeout(() => {
        if (!this._alive) return
        haptic.light()
        this.setData({ phase: 'dropping' })

        // 第 3 拍（560ms）：落定待拆，平滑挂载「冲击按钮（Impact button）」
        clearTimeout(this._tDrop)
        this._tDrop = setTimeout(() => {
          if (!this._alive) return
          haptic.light()
          this._impactState = { mode: 'idle', pressStart: 0, pressDur: 0.32, relStart: 0 }
          this.setData({ phase: 'ready', impactMounted: true }, () => {
            this._initImpactCanvas()
          })
        }, 560)
      }, 280)
    },

    /* ═══ 4. Motion Prompt #1-266 冲击按钮（Impact button）交互与渲染引擎 ═══ */
    _initImpactCanvas() {
      const q = this.createSelectorQuery()
      q.select('#gachaImpactCanvas')
        .fields({ node: true })
        .exec((res) => {
          if (!this._alive || !res || !res[0] || !res[0].node) return
          const canvas = res[0].node
          const ctx = canvas.getContext('2d')
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
          const dpr = Math.min(info.pixelRatio || 2, 2)
          // 必须使用与 CSS 严格 1:1 的逻辑尺寸，避免入场动画 scale(.86) 阶段读取 size 偏小导致按钮偏右不居中
          const w = IMPACT_W
          const h = IMPACT_H
          canvas.width = Math.round(w * dpr)
          canvas.height = Math.round(h * dpr)
          ctx.scale(dpr, dpr)

          this._impactCanvas = canvas
          this._impactCtx = ctx
          this._impactW = w
          this._impactH = h
          this._drawImpactStatic()
        })
    },

    _drawImpactStatic() {
      const ctx = this._impactCtx
      if (!ctx) return
      const pal = this._getImpactPalette()
      const w = this._impactW || IMPACT_W
      const h = this._impactH || IMPACT_H
      ctx.clearRect(0, 0, w, h)
      renderImpactButton(ctx, pal, {
        bx: IMPACT_BX,
        by: IMPACT_BY,
        mode: 'idle',
        label: '拆开扭蛋'
      })
    },

    _startImpactLoop() {
      if (!this._alive || !this._impactCanvas || this._impactRafId) return
      const tick = () => {
        if (!this._alive || !this._impactCanvas) {
          this._impactRafId = null
          return
        }
        this._drawImpactFrame()
        if (this._impactLoopActive) {
          if (this._impactCanvas.requestAnimationFrame) {
            this._impactRafId = this._impactCanvas.requestAnimationFrame(tick)
          } else {
            this._impactRafId = setTimeout(tick, 16)
          }
        } else {
          this._impactRafId = null
        }
      }
      this._impactLoopActive = true
      if (this._impactCanvas.requestAnimationFrame) {
        this._impactRafId = this._impactCanvas.requestAnimationFrame(tick)
      } else {
        this._impactRafId = setTimeout(tick, 16)
      }
    },

    _stopImpactLoop() {
      this._impactLoopActive = false
      if (this._impactRafId) {
        if (this._impactCanvas && this._impactCanvas.cancelAnimationFrame) {
          try { this._impactCanvas.cancelAnimationFrame(this._impactRafId) } catch (e) {}
        } else {
          clearTimeout(this._impactRafId)
        }
        this._impactRafId = null
      }
    },

    _drawImpactFrame() {
      const ctx = this._impactCtx
      if (!ctx) return
      const pal = this._getImpactPalette()
      const w = this._impactW || IMPACT_W
      const h = this._impactH || IMPACT_H
      const st = this._impactState
      const now = Date.now()

      ctx.clearRect(0, 0, w, h)
      if (st.mode === 'pressing') {
        const pressAge = (now - st.pressStart) / 1000
        renderImpactButton(ctx, pal, {
          bx: IMPACT_BX,
          by: IMPACT_BY,
          mode: 'pressing',
          pressAge,
          pressDur: Math.max(0.32, pressAge + 0.15),
          label: '拆开扭蛋'
        })
      } else if (st.mode === 'released') {
        const relAge = (now - st.relStart) / 1000
        renderImpactButton(ctx, pal, {
          bx: IMPACT_BX,
          by: IMPACT_BY,
          mode: 'released',
          pressDur: st.pressDur,
          relAge,
          okDelay: 0.2,
          okOut: 2.2,
          fadeStart: 0.36,
          fadeDur: 0.24,
          label: '拆开扭蛋',
          sfxText: '砰！'
        })
      } else {
        renderImpactButton(ctx, pal, {
          bx: IMPACT_BX,
          by: IMPACT_BY,
          mode: 'idle',
          label: '拆开扭蛋'
        })
      }
    },

    onImpactStart() {
      if (this.data.phase !== 'ready' || this._impactState.mode !== 'idle') return
      haptic.light()
      this._impactState = {
        mode: 'pressing',
        pressStart: Date.now(),
        pressDur: 0.32,
        relStart: 0
      }
      this.setData({ impactPressing: true })
      this._startImpactLoop()
    },

    onImpactEnd() {
      if (this.data.phase !== 'ready' || this._impactState.mode !== 'pressing') return
      const heldMs = Date.now() - this._impactState.pressStart
      // 若快速轻点，补齐至少 190ms 的压扁蓄力帧，让压扁与 3 根粉楔清晰可见
      const minHoldMs = 190
      if (heldMs < minHoldMs) {
        clearTimeout(this._tAutoRel)
        this._tAutoRel = setTimeout(() => {
          if (this._alive) this._fireImpactRelease()
        }, minHoldMs - heldMs)
      } else {
        this._fireImpactRelease()
      }
    },

    onImpactCancel() {
      if (this.data.phase !== 'ready' || this._impactState.mode !== 'pressing') return
      clearTimeout(this._tAutoRel)
      this._impactState = { mode: 'idle', pressStart: 0, pressDur: 0.32, relStart: 0 }
      this.setData({ impactPressing: false })
      this._stopImpactLoop()
      this._drawImpactStatic()
    },

    // 若用户习惯直接点击彩蛋，也温柔代理到冲击按钮的完整压扁 → 爆炸流程
    onEggTap() {
      if (this.data.phase !== 'ready' || this._impactState.mode !== 'idle') return
      this.onImpactStart()
      clearTimeout(this._tAutoRel)
      this._tAutoRel = setTimeout(() => {
        if (this._alive) this._fireImpactRelease()
      }, 240)
    },

    _fireImpactRelease() {
      if (this.data.phase !== 'ready') return
      const now = Date.now()
      const pressDur = Math.max(0.22, (now - this._impactState.pressStart) / 1000)
      this._impactState = {
        mode: 'released',
        pressStart: this._impactState.pressStart,
        pressDur,
        relStart: now
      }

      // 爆炸瞬间强触觉反馈
      if (typeof haptic.heavy === 'function') haptic.heavy()
      else if (typeof haptic.medium === 'function') haptic.medium()
      else haptic.light()

      this.setData({ impactPressing: false })
      this._startImpactLoop()

      // 70ms：爆炸冲击波直击上方彩蛋，双壳猛然炸开飞散
      clearTimeout(this._tCrackEgg)
      this._tCrackEgg = setTimeout(() => {
        if (!this._alive) return
        haptic.light()
        this.setData({ phase: 'cracking' })
      }, 70)

      // 310ms：在蛋壳炸裂的能量光芒最高点无缝接力，签卡从爆炸中心丝滑弹涌（零真空期）
      clearTimeout(this._tRevealCard)
      this._tRevealCard = setTimeout(() => {
        if (!this._alive) return
        haptic.light()
        this.setData({ phase: 'cracked' })
        // 签卡已展开遮住玻璃罩，暂停背后球池渲染省电；点「再扭一颗」时无缝恢复
        this._stopDomeLoop()
      }, 310)

      // 1500ms：待所有烟圈、晶片余韵在前景完全飘散后自动停帧卸载 Canvas
      clearTimeout(this._tImpactCleanup)
      this._tImpactCleanup = setTimeout(() => {
        if (!this._alive) return
        this._stopImpactLoop()
        this.setData({ impactMounted: false })
        this._impactCanvas = null
        this._impactCtx = null
      }, 1500)
    },

    resetToMachine() {
      haptic.light()
      clearTimeout(this._tAutoRel)
      clearTimeout(this._tCrackEgg)
      clearTimeout(this._tRevealCard)
      clearTimeout(this._tImpactCleanup)
      this._stopImpactLoop()
      this._impactCanvas = null
      this._impactCtx = null
      this._impactState = { mode: 'idle', pressStart: 0, pressDur: 0.32, relStart: 0 }
      this._kickBalls(5.8)
      this.setData({
        phase: 'idle',
        impactMounted: false,
        impactPressing: false
      })
      if (this._canvas && !this._rafId) this._startDomeLoop()
    },

    /* ═══ 5. 拉取不重复每日一句话 ═══ */
    _pickDistinctFallback(excludeText) {
      for (let i = 0; i < FALLBACK_QUOTES.length; i++) {
        this._fallbackIdx = (this._fallbackIdx + 1) % FALLBACK_QUOTES.length
        const item = FALLBACK_QUOTES[this._fallbackIdx]
        if (item.sentence !== excludeText) return item
      }
      return FALLBACK_QUOTES[0]
    },

    _fetchQuote(mustDiffer) {
      const seq = (this._quoteSeq || 0) + 1
      this._quoteSeq = seq
      const prevText = mustDiffer ? ((this.data.quote && this.data.quote.text) || this._lastText) : ''
      this.setData({ loading: true })

      const applyFallback = () => {
        if (!this._alive || seq !== this._quoteSeq) return
        const picked = this._pickDistinctFallback(prevText)
        this._lastText = picked.sentence
        this.setData({
          loading: false,
          quote: buildQuoteView(picked)
        })
      }

      poetry.random(prevText)
        .then((d) => {
          if (!this._alive || seq !== this._quoteSeq) return
          const txt = d && d.sentence ? String(d.sentence).trim() : ''
          if (txt && (!mustDiffer || txt !== prevText)) {
            this._lastText = txt
            this.setData({
              loading: false,
              quote: buildQuoteView(d)
            })
          } else {
            applyFallback()
          }
        })
        .catch(() => {
          applyFallback()
        })
    }
  }
})
