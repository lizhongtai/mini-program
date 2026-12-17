const theme = require('../../utils/theme')
const haptic = require('../../utils/haptic')

/**
 * 挂绳识别证（Lanyard Badge）Canvas 2D + Verlet 物理组件
 * · 全宽透明大舞台（100vw × 420px，pointer-events:none）：卡片不受左侧边框限制，可随意拖动与甩动
 * · 绳子：5 节仅抗拉伸 Verlet 粒子；拖拽时支持柔性弹性拉长，松手后迅速回弹并钟摆摆荡
 * · 零脱节连接：绳子末端粒子 = 金属扣环旋转枢轴，金属夹体严丝合缝咬合进卡片顶部挂孔
 * · 翻面弹簧：水平甩动速度驱动垂直轴自转，scaleX = cos(flipAngle)，转过 90° 显背面大字「PASS」
 * · 配色：100% 动态取自 utils/theme.js，零硬编码颜色
 */

const SEG_COUNT = 5
const SEG_LEN = 7.2
const CARD_W = 108
const CARD_H = 130
const CLIP_DROP = 12
const HOLE_INSET = 7
const PIVOT_TO_CENTER = CLIP_DROP + CARD_H * 0.5
const BADGE_SPAN = 74
const GRAVITY = 0.42
const DAMPING = 0.945

// 画布相对 .ly-slot 左上角偏移 (-18, -12)，因此挂绳锚点在画布坐标 (18 + 78, 12) = (96, 12)
const ANCHOR_X = 96
const ANCHOR_Y = 16

function makeBarcode(seedStr) {
  const s = String(seedStr || 'SKPASS')
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars = []
  for (let i = 0; i < 24; i++) {
    h = Math.imul(h ^ (i * 37), 16777619)
    const w = ((h >>> 0) % 3) === 0 ? 2.1 : 1.1
    const gap = (((h >>> 3) % 2) === 0) ? 1.5 : 2.3
    bars.push({ w, gap })
  }
  return bars
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

function clipText(ctx, text, maxW) {
  const str = String(text || '')
  if (!str) return ''
  if (ctx.measureText(str).width <= maxW) return str
  let out = str
  while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
    out = out.slice(0, -1)
  }
  return out + '…'
}

Component({
  properties: {
    initial: { type: String, value: '同' },
    name: { type: String, value: '同学', observer: '_onPropChange' },
    role: { type: String, value: 'teacher', observer: '_onPropChange' },
    meta: { type: String, value: '' },
    meta2: { type: String, value: '' },
    ready: { type: Boolean, value: false }
  },

  lifetimes: {
    attached() {
      this._alive = true
      this._bars = makeBarcode(this.data.name)
      this._unsubTheme = theme.subscribe(() => {
        this._palette = this._buildPalette()
        this._wake()
      })
      this._palette = this._buildPalette()
    },
    ready() {
      this._inView = true
      this._initCanvas()
      this._initObserver()
    },
    detached() {
      this._alive = false
      this._stopLoop()
      if (this._io) {
        try { this._io.disconnect() } catch (e) {}
        this._io = null
      }
      if (this._unsubTheme) {
        this._unsubTheme()
        this._unsubTheme = null
      }
    }
  },

  pageLifetimes: {
    show() {
      this._palette = this._buildPalette()
      this._wake()
    },
    hide() {
      if (this._dragging) {
        this._dragging = false
        this.triggerEvent('dragchange', { dragging: false })
      }
      this._stopLoop()
    }
  },

  methods: {
    _onPropChange() {
      this._bars = makeBarcode(this.data.name || this.data.role)
      this._wake()
    },

    _wake() {
      this._stillFrames = 0
      if (this._canvas && this._inView !== false && !this._rafId) {
        this._startLoop()
      }
    },

    _buildPalette() {
      const dark = theme.isDark()
      const t = dark ? theme.DARK : theme.LIGHT
      return {
        dark,
        paper: t.paper,
        card: t.card,
        ink: t.ink,
        ink2: t.ink2,
        ink3: t.ink3,
        red: t.red,
        green: t.green,
        blue: t.blue,
        yellow: t.yellow,
        onAccent: dark ? t.paper : t.card,
        warmBg: t.paper,
        metal: t.ink3,
        metalHi: t.card,
        metalDark: t.ink2
      }
    },

    _roleInfo() {
      const r = this.data.role
      if (r === 'teacher') return { pass: 'TEACHER PASS', badge: '在册教师', accent: 'red' }
      if (r === 'parent') return { pass: 'PARENT PASS', badge: '在册家长', accent: 'green' }
      return { pass: 'STUDENT PASS', badge: '在册学员', accent: 'blue' }
    },

    _initCanvas() {
      const q = this.createSelectorQuery()
      q.select('#lanyardCanvas')
        .fields({ node: true, size: true, rect: true })
        .exec((res) => {
          if (!this._alive || !res || !res[0] || !res[0].node) return
          const item = res[0]
          const canvas = item.node
          const ctx = canvas.getContext('2d')
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
          const dpr = Math.min(info.pixelRatio || 2, 2)

          const w = item.width || info.windowWidth || 375
          const h = item.height || Math.max(460, (info.windowHeight || 667) - 160)
          canvas.width = Math.round(w * dpr)
          canvas.height = Math.round(h * dpr)
          ctx.scale(dpr, dpr)

          this._canvas = canvas
          this._ctx = ctx
          this._w = w
          this._h = h
          this._rect = { left: item.left || 0, top: item.top || 0 }

          this._initPhysics()
          this._startLoop()
        })
    },

    _refreshRect(cb) {
      const q = this.createSelectorQuery()
      q.select('#lanyardCanvas').boundingClientRect((rect) => {
        if (rect) this._rect = { left: rect.left, top: rect.top }
        if (cb) cb()
      }).exec()
    },

    _initPhysics() {
      const ax = ANCHOR_X
      const ay = ANCHOR_Y
      // 进场从上方轻微偏左甩入，克制摆荡 2~3 下后稳稳停在左侧位
      const pts = []
      for (let i = 0; i <= SEG_COUNT; i++) {
        const x = ax - i * 4.2
        const y = ay + i * (SEG_LEN * 0.65)
        pts.push({
          x,
          y,
          ox: x - (i === 0 ? 0 : 2.4),
          oy: y + (i === 0 ? 0 : 1.0),
          pinned: i === 0
        })
      }
      const topP = pts[SEG_COUNT]
      pts.push({
        x: topP.x - 10,
        y: topP.y + BADGE_SPAN * 0.92,
        ox: topP.x - 15,
        oy: topP.y + BADGE_SPAN * 0.92,
        pinned: false
      })

      this._pts = pts
      this._flipAngle = -0.45
      this._flipVel = 0.085
      this._dragging = false
      this._dragOffsetX = 0
      this._dragOffsetY = 0
      this._lastTouchX = 0
      this._lastTouchY = 0
      this._dragVx = 0
      this._dragVy = 0
      this._breezePhase = Math.random() * Math.PI * 2
      this._nextNudgeAt = Date.now() + 3800
    },

    _initObserver() {
      if (typeof this.createIntersectionObserver !== 'function') return
      try {
        this._io = this.createIntersectionObserver({ thresholds: [0] })
        this._io.relativeToViewport({ top: 40, bottom: 40 }).observe('#lanyardCanvas', (res) => {
          if (!this._alive) return
          const visible = !!(res && res.intersectionRatio > 0)
          this._inView = visible
          if (visible) {
            if (this._canvas && !this._rafId) this._startLoop()
          } else {
            this._stopLoop()
          }
        })
      } catch (e) {}
    },

    _startLoop() {
      if (!this._alive || !this._canvas || this._rafId || this._inView === false) return
      this._stillFrames = 0
      const tick = () => {
        if (!this._alive || this._inView === false) {
          this._rafId = null
          return
        }
        this._stepPhysics()
        this._render()
        if (this._canvas && this._canvas.requestAnimationFrame) {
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

    _stopLoop() {
      if (this._rafId) {
        if (this._canvas && this._canvas.cancelAnimationFrame) {
          try { this._canvas.cancelAnimationFrame(this._rafId) } catch (e) {}
        } else {
          clearTimeout(this._rafId)
        }
        this._rafId = null
      }
    },

    _stepPhysics() {
      const pts = this._pts
      if (!pts || pts.length < SEG_COUNT + 2) return
      const ax = ANCHOR_X
      const ay = ANCHOR_Y
      const topIdx = SEG_COUNT
      const botIdx = SEG_COUNT + 1

      // 1. 静置状态微风呼吸：持续柔和低频摇曳 + 每 3.6~5.4s 一次轻拂侧转（生动但不夸张）
      const now = Date.now()
      if (!this._dragging) {
        const tSec = now * 0.001 + (this._breezePhase || 0)
        const breezeX = Math.sin(tSec * 1.35) * 0.052 + Math.sin(tSec * 2.25) * 0.024
        pts[botIdx].x += breezeX
        this._flipVel += Math.cos(tSec * 1.15) * 0.0022

        if (!this._nextNudgeAt) {
          this._nextNudgeAt = now + 2200 + Math.random() * 1400
        } else if (now >= this._nextNudgeAt) {
          const vxBot = pts[botIdx].x - pts[botIdx].ox
          if (Math.abs(vxBot) < 0.85) {
            const dir = Math.random() > 0.5 ? 1 : -1
            pts[botIdx].ox -= dir * (1.25 + Math.random() * 0.85)
            this._flipVel += dir * (0.055 + Math.random() * 0.03)
          }
          this._nextNudgeAt = now + 3600 + Math.random() * 2000
        }
      }

      // 2. Verlet 积分
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i]
        if (this._dragging && i === botIdx) continue
        const vx = (p.x - p.ox) * DAMPING
        const vy = (p.y - p.oy) * DAMPING
        p.ox = p.x
        p.oy = p.y
        p.x += vx
        p.y += vy + (i === botIdx ? GRAVITY * 1.1 : GRAVITY)
      }

      // 3. 距离约束求解：
      //    拖拽时降低绳子刚度，允许卡片自由拖到全屏任意位置并拉长弹性挂绳；
      //    松手后恢复完整抗拉伸刚度，绳子顺滑回弹带动卡片钟摆摆荡。
      const ropeStiff = this._dragging ? 0.28 : 1.0
      const iters = this._dragging ? 6 : 10

      for (let iter = 0; iter < iters; iter++) {
        pts[0].x = ax
        pts[0].y = ay

        for (let i = 0; i < SEG_COUNT; i++) {
          const a = pts[i]
          const b = pts[i + 1]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 0.0001
          if (dist > SEG_LEN) {
            const diff = ((dist - SEG_LEN) / dist) * ropeStiff
            if (a.pinned) {
              b.x -= dx * diff
              b.y -= dy * diff
            } else {
              a.x += dx * diff * 0.5
              a.y += dy * diff * 0.5
              b.x -= dx * diff * 0.5
              b.y -= dy * diff * 0.5
            }
          }
        }

        // 证件刚体（topIdx ↔ botIdx 永远保持精确长度 BADGE_SPAN）
        const ta = pts[topIdx]
        const tb = pts[botIdx]
        const bdx = tb.x - ta.x
        const bdy = tb.y - ta.y
        const bdist = Math.sqrt(bdx * bdx + bdy * bdy) || 0.0001
        const bdiff = (bdist - BADGE_SPAN) / bdist
        if (this._dragging) {
          ta.x += bdx * bdiff
          ta.y += bdy * bdiff
        } else {
          ta.x += bdx * bdiff * 0.45
          ta.y += bdy * bdiff * 0.45
          tb.x -= bdx * bdiff * 0.55
          tb.y -= bdy * bdiff * 0.55
        }
      }

      // 4. 翻面弹簧（水平速度驱动垂直轴旋转，scaleX = cos(flipAngle)）
      const horizV = this._dragging
        ? this._dragVx * 0.34
        : (pts[botIdx].x - pts[botIdx].ox)
      this._flipVel += horizV * 0.016
      const nearestFront = Math.round(this._flipAngle / (Math.PI * 2)) * Math.PI * 2
      const springForce = (nearestFront - this._flipAngle) * 0.026
      this._flipVel = (this._flipVel + springForce) * 0.92
      this._flipAngle += this._flipVel
      if (this._dragging) {
        this._dragVx *= 0.72
        return true
      }
      let energy = Math.abs(this._flipVel) + Math.abs(nearestFront - this._flipAngle) * 0.5
      for (let i = 1; i < pts.length; i++) {
        energy += Math.abs(pts[i].x - pts[i].ox) + Math.abs(pts[i].y - pts[i].oy)
      }
      return energy > 0.08
    },

    /** 严格基于绳子末端扣环粒子 top 与下端粒子 bot 计算卡片精确位姿（零脱节） */
    _badgePose() {
      const pts = this._pts
      const top = pts[SEG_COUNT]
      const bot = pts[SEG_COUNT + 1]
      const dx = bot.x - top.x
      const dy = bot.y - top.y
      const len = Math.sqrt(dx * dx + dy * dy) || 1
      const ux = dx / len
      const uy = dy / len
      return {
        pivotX: top.x,
        pivotY: top.y,
        cx: top.x + ux * PIVOT_TO_CENTER,
        cy: top.y + uy * PIVOT_TO_CENTER,
        tilt: Math.atan2(-ux, uy)
      }
    },

    _render() {
      const ctx = this._ctx
      const pts = this._pts
      const pal = this._palette || this._buildPalette()
      if (!ctx || !pts) return

      ctx.clearRect(0, 0, this._w, this._h)

      const roleInfo = this._roleInfo()
      const accent = pal[roleInfo.accent] || pal.red
      const pose = this._badgePose()

      // ── 1. 绘制编织挂绳（二次贝塞尔平滑曲线直连扣环中心） ──
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      const traceRope = (ox, oy) => {
        ctx.beginPath()
        ctx.moveTo(pts[0].x + ox, pts[0].y + oy)
        for (let i = 1; i < SEG_COUNT; i++) {
          const mx = (pts[i].x + pts[i + 1].x) * 0.5 + ox
          const my = (pts[i].y + pts[i + 1].y) * 0.5 + oy
          ctx.quadraticCurveTo(pts[i].x + ox, pts[i].y + oy, mx, my)
        }
        ctx.lineTo(pts[SEG_COUNT].x + ox, pts[SEG_COUNT].y + oy)
      }

      // 挂绳投影
      ctx.save()
      ctx.globalAlpha = pal.dark ? 0.3 : 0.14
      traceRope(1.8, 1.5)
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 7.5
      ctx.stroke()
      ctx.restore()

      // 挂绳外描边
      traceRope(0, 0)
      ctx.strokeStyle = pal.ink
      ctx.lineWidth = 7.5
      ctx.stroke()

      // 挂绳主色带
      traceRope(0, 0)
      ctx.strokeStyle = accent
      ctx.lineWidth = 4.8
      ctx.stroke()

      // 挂绳针脚虚线
      ctx.save()
      ctx.setLineDash([2.5, 3])
      traceRope(0, 0)
      ctx.strokeStyle = pal.onAccent
      ctx.globalAlpha = 0.65
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.restore()
      ctx.restore()

      // ── 1.5. 挂绳顶部高级质感金属铆钉 / 黄铜图钉（100% 走主题令牌，将挂绳稳稳钉在纸面上） ──
      const nx = pts[0].x
      const ny = pts[0].y
      ctx.save()
      // 底层柔和投影（立体的浮起感）
      ctx.save()
      ctx.globalAlpha = pal.dark ? 0.42 : 0.22
      ctx.beginPath()
      ctx.ellipse(nx + 2.2, ny + 3.6, 9.2, 8.6, 0, 0, Math.PI * 2)
      ctx.fillStyle = pal.ink
      ctx.fill()
      ctx.restore()

      // 纸面压痕与外圈金属垫片（精密车削倒角）
      ctx.beginPath()
      ctx.arc(nx, ny, 9.0, 0, Math.PI * 2)
      const washerGrad = ctx.createLinearGradient(nx - 9, ny - 9, nx + 9, ny + 9)
      washerGrad.addColorStop(0, pal.metalHi)
      washerGrad.addColorStop(0.5, pal.metal)
      washerGrad.addColorStop(1, pal.metalDark)
      ctx.fillStyle = washerGrad
      ctx.fill()
      ctx.lineWidth = 1.2
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      // 拱形金属钉帽（拉丝香槟金 / 复古黄铜径向高光）
      ctx.beginPath()
      ctx.arc(nx, ny, 6.7, 0, Math.PI * 2)
      const capGrad = ctx.createRadialGradient(nx - 2.4, ny - 2.6, 0.6, nx + 0.5, ny + 0.8, 7.6)
      capGrad.addColorStop(0, pal.card)
      capGrad.addColorStop(0.32, pal.yellow)
      capGrad.addColorStop(0.75, pal.metalDark)
      capGrad.addColorStop(1, pal.ink)
      ctx.fillStyle = capGrad
      ctx.fill()
      ctx.lineWidth = 0.95
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      // 内圈精致车纹高光环
      ctx.save()
      ctx.globalAlpha = 0.42
      ctx.beginPath()
      ctx.arc(nx, ny, 4.7, 0, Math.PI * 2)
      ctx.lineWidth = 0.75
      ctx.strokeStyle = pal.card
      ctx.stroke()
      ctx.restore()

      // 左上月牙镜面高光 + 右下微反光点
      ctx.save()
      ctx.globalAlpha = 0.86
      ctx.beginPath()
      ctx.ellipse(nx - 2.2, ny - 2.3, 2.1, 1.15, -Math.PI / 4, 0, Math.PI * 2)
      ctx.fillStyle = pal.card
      ctx.fill()
      ctx.globalAlpha = 0.46
      ctx.beginPath()
      ctx.arc(nx + 2.4, ny + 2.4, 0.9, 0, Math.PI * 2)
      ctx.fillStyle = pal.card
      ctx.fill()
      ctx.restore()
      ctx.restore()

      // ── 2. 以扣环中心为旋转原点绘制金属夹与卡片 ──
      const cosA = Math.cos(this._flipAngle)
      const isBack = cosA < 0
      const sx = Math.max(0.06, Math.abs(cosA))
      const hw = CARD_W / 2
      const cardTopY = CLIP_DROP

      ctx.save()
      ctx.translate(pose.pivotX, pose.pivotY)
      ctx.rotate(pose.tilt)

      // 卡片偏移硬投影
      ctx.save()
      ctx.scale(sx, 1)
      ctx.globalAlpha = pal.dark ? 0.34 : 0.16
      drawRoundRect(ctx, -hw + 3, cardTopY + 3.5, CARD_W, CARD_H, 9)
      ctx.fillStyle = pal.ink
      ctx.fill()
      ctx.restore()

      // 卡片翻转主体
      ctx.save()
      ctx.scale(sx, 1)

      drawRoundRect(ctx, -hw, cardTopY, CARD_W, CARD_H, 9)
      ctx.fillStyle = isBack ? pal.warmBg : pal.card
      ctx.fill()
      ctx.lineWidth = 1.8
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      ctx.save()
      drawRoundRect(ctx, -hw + 1, cardTopY + 1, CARD_W - 2, CARD_H - 2, 8)
      ctx.clip()

      // 顶部身份色带
      ctx.fillStyle = accent
      ctx.fillRect(-hw, cardTopY, CARD_W, 28)
      ctx.fillStyle = pal.ink
      ctx.fillRect(-hw, cardTopY + 28, CARD_W, 1.4)

      if (!isBack) {
        // ═══ 正面 ═══
        ctx.fillStyle = pal.onAccent
        ctx.font = '800 7.5px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(roleInfo.pass, 0, cardTopY + 20)

        const avY = cardTopY + 54
        ctx.beginPath()
        ctx.arc(0, avY, 18, 0, Math.PI * 2)
        ctx.fillStyle = pal.warmBg
        ctx.fill()
        ctx.lineWidth = 1.6
        ctx.strokeStyle = pal.ink
        ctx.stroke()

        ctx.save()
        ctx.globalAlpha = 0.28
        ctx.beginPath()
        ctx.setLineDash([2, 2])
        ctx.arc(0, avY, 14.5, 0, Math.PI * 2)
        ctx.lineWidth = 1
        ctx.strokeStyle = pal.ink
        ctx.stroke()
        ctx.restore()

        ctx.fillStyle = pal.ink
        ctx.font = '800 17px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(this.data.initial || '同').slice(0, 1), 0, avY + 1)

        ctx.fillStyle = pal.ink
        ctx.font = '800 12.5px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const displayName = this.data.ready ? (this.data.name || '同学') : '载入中…'
        ctx.fillText(clipText(ctx, displayName, CARD_W - 14), 0, cardTopY + 84)

        ctx.fillStyle = pal.ink2
        ctx.font = '700 8px sans-serif'
        ctx.fillText(roleInfo.badge, 0, cardTopY + 97)

        ctx.save()
        ctx.globalAlpha = 0.25
        ctx.beginPath()
        ctx.setLineDash([2.5, 2.5])
        ctx.moveTo(-hw + 8, cardTopY + 106)
        ctx.lineTo(hw - 8, cardTopY + 106)
        ctx.strokeStyle = pal.ink
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.restore()

        const bars = this._bars || makeBarcode(this.data.name)
        let bx = -hw + 14
        const barTop = cardTopY + 111
        const barH = 13
        ctx.fillStyle = pal.ink
        for (let i = 0; i < bars.length; i++) {
          if (bx + bars[i].w > hw - 13) break
          ctx.fillRect(bx, barTop, bars[i].w, barH)
          bx += bars[i].w + bars[i].gap
        }
      } else {
        // ═══ 背面（大字 PASS） ═══
        ctx.fillStyle = pal.onAccent
        ctx.font = '800 7px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('ARCHIVE · VERIFIED', 0, cardTopY + 20)

        ctx.save()
        ctx.globalAlpha = 0.26
        ctx.setLineDash([3, 2.5])
        drawRoundRect(ctx, -hw + 8, cardTopY + 35, CARD_W - 16, CARD_H - 43, 6)
        ctx.strokeStyle = pal.ink
        ctx.lineWidth = 1.2
        ctx.stroke()
        ctx.restore()

        ctx.fillStyle = pal.ink
        ctx.font = '900 28px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('PASS', 0, cardTopY + 74)

        ctx.fillStyle = accent
        ctx.fillRect(-26, cardTopY + 90, 52, 2.8)

        ctx.fillStyle = pal.ink2
        ctx.font = '700 8.5px sans-serif'
        ctx.fillText(roleInfo.badge, 0, cardTopY + 105)
      }

      ctx.restore()

      // 顶部穿绳挂孔
      drawRoundRect(ctx, -10, cardTopY + HOLE_INSET - 2.5, 20, 5, 2.5)
      ctx.fillStyle = pal.paper
      ctx.fill()
      ctx.lineWidth = 1.3
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      ctx.restore()

      // ── 3. 金属连接件（D 型扣环套住 y=0 → 金属夹体无缝咬进挂孔） ──
      drawRoundRect(ctx, -6, -4, 12, 8, 3)
      ctx.fillStyle = pal.metal
      ctx.fill()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      drawRoundRect(ctx, -5, 2.5, 10, cardTopY + HOLE_INSET - 1.5, 2.5)
      ctx.fillStyle = pal.metal
      ctx.fill()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = pal.ink
      ctx.stroke()

      ctx.fillStyle = pal.metalHi
      ctx.fillRect(-2.5, 4.5, 2.2, cardTopY + HOLE_INSET - 5.5)

      ctx.beginPath()
      ctx.arc(0, cardTopY + HOLE_INSET, 2.1, 0, Math.PI * 2)
      ctx.fillStyle = pal.metalDark
      ctx.fill()

      ctx.restore()
    },

    /* ---------- 全屏自由触摸抓取与甩动 ---------- */
    _touchLocal(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!t) return null
      const rect = this._rect || { left: 0, top: 0 }
      return { x: t.clientX - rect.left, y: t.clientY - rect.top }
    },

    onTouchStart(e) {
      const t = (e.touches && e.touches[0]) || null
      if (!t || !this._pts) return
      // 先同步起手（避免异步回调丢掉快速轻甩），同时后台刷新一次画布 rect 应对页面滚动
      const beginDrag = (pt) => {
        if (!pt || !this._pts) return
        this._dragging = true
        this.triggerEvent('dragchange', { dragging: true })
        const bot = this._pts[SEG_COUNT + 1]
        this._dragOffsetX = bot.x - pt.x
        this._dragOffsetY = bot.y - pt.y
        this._lastTouchX = pt.x
        this._lastTouchY = pt.y
        this._dragVx = 0
        this._dragVy = 0
        this._wake()
        haptic.light()
      }
      beginDrag(this._touchLocal(e))
      this._refreshRect(() => {
        if (this._dragging) {
          const rect = this._rect || { left: 0, top: 0 }
          const pt = { x: t.clientX - rect.left, y: t.clientY - rect.top }
          const bot = this._pts[SEG_COUNT + 1]
          this._dragOffsetX = bot.x - pt.x
          this._dragOffsetY = bot.y - pt.y
          this._lastTouchX = pt.x
          this._lastTouchY = pt.y
        }
      })
    },

    onTouchMove(e) {
      if (!this._dragging || !this._pts) return
      const pt = this._touchLocal(e)
      if (!pt) return
      const vx = pt.x - this._lastTouchX
      const vy = pt.y - this._lastTouchY
      this._dragVx = this._dragVx * 0.45 + vx * 0.55
      this._dragVy = this._dragVy * 0.45 + vy * 0.55
      this._lastTouchX = pt.x
      this._lastTouchY = pt.y

      // 自由拖动范围：左右全屏宽度，下方一直覆盖到底部导航栏正上方（留出卡片下半截高度避免钻进底栏）
      const bot = this._pts[SEG_COUNT + 1]
      bot.ox = bot.x
      bot.oy = bot.y
      bot.x = Math.max(10, Math.min(this._w - 10, pt.x + this._dragOffsetX))
      bot.y = Math.max(24, Math.min(this._h - 48, pt.y + this._dragOffsetY))
    },

    onTouchEnd() {
      if (!this._dragging || !this._pts) return
      this._dragging = false
      this.triggerEvent('dragchange', { dragging: false })
      const bot = this._pts[SEG_COUNT + 1]
      const throwX = Math.max(-18, Math.min(18, this._dragVx * 0.85))
      const throwY = Math.max(-12, Math.min(12, this._dragVy * 0.65))
      bot.ox = bot.x - throwX
      bot.oy = bot.y - throwY
      this._flipVel += throwX * 0.05
      this._nextNudgeAt = Date.now() + 6400
    }
  }
})
