/**
 * 书桌一角 / Ink desk corner (Motion Prompt #4-101)
 * MIT License (c) 2026 JDhruv14 · https://github.com/JDhruv14/line-art-animation
 *
 * 完整保留原作 539×208 几何结构、daynight.ts 三条色带与墨色反相、
 * 6.4s 双阵风（弱风掀页一半落回 + 强风连翻三页）、弹簧 (30,4)/(40,6) 与钟摆 (10,1.1)、
 * 5 层叠加椭圆灯光光圈及开灯闪烁曲线；并接入真实时间天色、真实今日挂历、
 * 以及抽拉台灯拉绳切换全站暗色/浅色模式。
 */
const theme = require('../../utils/theme')
const haptic = require('../../utils/haptic')

const CW = 539
const CH = 208
const CYC = 6.4
const TAU = Math.PI * 2
const SP = 1.1
const FP = 0.6
const FRONT = 156
const DEPTH = 24
const BACK = FRONT - 0.6 * DEPTH
const W_ANG = TAU / CYC

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
const ease = (t) => smooth(0, 1, t)
const bump = (x, a, b, c, d) => smooth(a, b, x) * smooth(d, c, x)
const minJerk = (s) => s * s * s * (10 - 15 * s + 6 * s * s)
const hash = (i) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
const rnd = (i, j = 0) => hash(i * 127.1 + j * 311.7)
const lerpP = (a, b, t) => {
  const c = clamp(t)
  return [a[0] + (b[0] - a[0]) * c, a[1] + (b[1] - a[1]) * c]
}
const wrap = (u, p = CYC) => ((u % p) + p) % p
const P3 = (x, y, z) => [x + 0.25 * z, FRONT + y - 0.6 * z]

// ── 原作 daynight.ts 三条昼夜色带（RGB 数组形式，100% 还原原作色值） ──
const mc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c) => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'
const cssA = (c, a) => ['rgba(', Math.round(c[0]), ',', Math.round(c[1]), ',', Math.round(c[2]), ',', a, ')'].join('')
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255

const SKY_TOP = [
  [0, [13, 18, 34]], [0.19, [19, 26, 48]], [0.235, [61, 64, 102]], [0.27, [207, 216, 226]],
  [0.33, [243, 242, 238]], [0.5, [246, 245, 241]], [0.68, [243, 238, 228]],
  [0.735, [227, 198, 166]], [0.762, [90, 82, 121]], [0.8, [27, 33, 64]], [0.86, [13, 18, 34]]
]
const SKY_BOT = [
  [0, [26, 34, 64]], [0.19, [40, 48, 80]], [0.235, [212, 152, 132]], [0.27, [243, 208, 179]],
  [0.33, [250, 246, 238]], [0.5, [252, 251, 247]], [0.68, [249, 239, 220]],
  [0.735, [240, 163, 121]], [0.762, [212, 127, 104]], [0.8, [56, 58, 96]], [0.86, [26, 34, 64]]
]
const PAPERS = [
  [0, [26, 32, 54]], [0.19, [31, 38, 62]], [0.235, [74, 69, 97]], [0.27, [237, 228, 216]],
  [0.33, [251, 248, 241]], [0.5, [253, 252, 248]], [0.68, [250, 244, 232]],
  [0.735, [240, 219, 196]], [0.756, [93, 85, 113]], [0.8, [38, 44, 72]], [0.86, [26, 32, 54]]
]
const INK_DARK = [28, 28, 28]
const INK_LIGHT = [239, 230, 207]
const RED = [179, 65, 45]
const RED_NIGHT = [110, 42, 34]
const INDIGO = [52, 80, 122]
const TEA = [168, 116, 60]
const NIGHT_BASE = [12, 16, 30]
const SUN_DAY = [251, 243, 223]
const SUN_SET = [223, 90, 58]
const SUN_GLOW = [255, 217, 160]
const MOON_COL = [243, 236, 214]
const STAR_COL = [245, 239, 218]
const WIN_LIT = [255, 213, 138]
const BULB_LIT = [255, 241, 201]
const CONE_COL = [255, 226, 168]
const LIT = { paper: [251, 241, 220], ink: INK_DARK, red: RED, indigo: INDIGO, tea: TEA }
const KEYS = ['paper', 'ink', 'red', 'indigo', 'tea']

function ramp(keys, x) {
  const w = wrap(x, 1)
  const n = keys.length
  let i = n - 1
  for (let j = 0; j < n; j++) if (keys[j][0] <= w) i = j
  const p0 = keys[i][0]
  const c0 = keys[i][1]
  const p1 = keys[(i + 1) % n][0]
  const c1 = keys[(i + 1) % n][1]
  const span = (i + 1 < n ? p1 : p1 + 1) - p0
  let d = w - p0
  if (d < 0) d += 1
  return mc(c0, c1, ease(d / span))
}

function palette(tau) {
  const top = ramp(SKY_TOP, tau)
  const bot = ramp(SKY_BOT, tau)
  const paper = ramp(PAPERS, tau)
  const L = lum(paper)
  const inkT = smooth(0.56, 0.36, L)
  return {
    top, bot, paper, inkT,
    ink: mc(INK_DARK, INK_LIGHT, inkT),
    lamp: smooth(0.78, 0.4, L),
    night: smooth(0.42, 0.1, lum(top)),
    sunset: Math.max(
      smooth(0.67, 0.735, tau) * smooth(0.79, 0.745, tau),
      smooth(0.215, 0.245, tau) * smooth(0.3, 0.26, tau)
    )
  }
}

const nightTint = (c, t) => mc(c, mc(c, NIGHT_BASE, 0.6), t * 0.55)
const sceneCol = (P) => ({
  paper: P.paper,
  ink: P.ink,
  red: mc(RED, RED_NIGHT, P.inkT),
  indigo: nightTint(INDIGO, P.inkT),
  tea: nightTint(TEA, P.inkT)
})
const mixCol = (a, b, t) => {
  const o = {}
  for (let i = 0; i < KEYS.length; i++) {
    const n = KEYS[i]
    o[n] = mc(a[n], b[n], t)
  }
  return o
}

// ── 风与弹簧/钟摆预采样查表（O(1) 每帧零积分开销） ──
const windAt = (u) => 0.06
  + 0.55 * bump(u, 0.8, 1.3, 1.9, 2.6) * (1 + 0.18 * Math.sin(11 * W_ANG * u))
  + 1.0 * bump(u, 3.25, 3.7, 4.5, 5.2) * (1 + 0.15 * Math.sin(13 * W_ANG * u + 1))

const SIM_DT = 1 / 120
const SIM_WARM = 3
function buildSwingSampler() {
  const units = [
    { type: 'spring', k: 30, d: 4 },
    { type: 'pendulum', k: 10, d: 1.1 },
    { type: 'spring', k: 40, d: 6 }
  ]
  const N = Math.round(CYC / SIM_DT)
  const M = units.length
  const x = [0, 0, 0]
  const v = [0, 0, 0]
  const table = new Float64Array(N * M)
  for (let c = 0; c < SIM_WARM; c++) {
    for (let n = 0; n < N; n++) {
      if (c === SIM_WARM - 1) {
        for (let m = 0; m < M; m++) table[n * M + m] = x[m]
      }
      const w = windAt(n * SIM_DT)
      const tg = [0.3 * w, 0.9 * w, 0.28 * w]
      for (let m = 0; m < M; m++) {
        const s = units[m]
        if (s.type === 'spring') v[m] += (s.k * (tg[m] - x[m]) - s.d * v[m]) * SIM_DT
        else v[m] += (-x[m] * s.k + tg[m] - v[m] * s.d) * SIM_DT
        x[m] += v[m] * SIM_DT
      }
    }
  }
  return (u) => {
    const f = wrap(u) / SIM_DT
    const i = Math.floor(f) % N
    const t = f - Math.floor(f)
    const j = (i + 1) % N
    return [
      table[i * M] * (1 - t) + table[j * M] * t,
      table[i * M + 1] * (1 - t) + table[j * M + 1] * t,
      table[i * M + 2] * (1 - t) + table[j * M + 2] * t
    ]
  }
}
const swingAt = buildSwingSampler()

// ── 场景常量 ──
const WIN = { x0: 352, x1: 500, y0: 18, y1: 128, gx0: 358, gx1: 494, gy0: 24, gy1: 122, mx: 426, my: 64 }
const STARS = [
  [366, 30, 0.8, 3], [380, 46, 0.6, 5], [398, 28, 1.1, 4], [414, 40, 0.6, 7],
  [440, 30, 0.7, 6], [456, 48, 0.9, 3], [472, 28, 0.6, 8], [486, 40, 0.8, 5], [434, 52, 0.5, 9]
]
const TOWN = [
  { roof: [[356, 106], [366, 98], [392, 98], [400, 106]], wall: [360, 106, 396, 122], tiles: [[368, 101, 390], [362, 104, 396]] },
  { roof: [[400, 102], [412, 92], [438, 92], [450, 102]], wall: [404, 102, 446, 122], tiles: [[414, 95, 436], [406, 99, 446]] },
  { roof: [[448, 108], [458, 100], [486, 100], [498, 108]], wall: [452, 108, 494, 122], tiles: [[460, 103, 484], [452, 106, 494]] }
]
const FARWIN = [[368, 110, 376, 116, 0.15], [410, 106, 418, 112, 0.35], [430, 106, 438, 112, 0.55], [470, 112, 478, 118, 0.75]]
const BK = { x: 236, z0: 4, z1: 20, pw: 50 }
const FLIPS = [
  { t: 1.25, d: 0.9, peak: 1.1, back: true },
  { t: 3.75, d: 0.55 },
  { t: 4.05, d: 0.55 },
  { t: 4.4, d: 0.6 }
]
const LAMP = { base: P3(96, 0, 14), elbow: [118, 66], head: [150, 52] }
const CUP = P3(384, 0, 12)
const LEAVES = [[-14, -26, 0.8], [-6, -36, 1], [2, -40, 1.1], [9, -32, 0.95], [15, -22, 0.75]]
const POOL_F = [1.24, 1]

function flipAngle(f, u) {
  const s = (u - f.t) / f.d
  if (s <= 0 || s >= 1) return null
  if (f.back) return f.peak * Math.sin(Math.PI * s)
  return Math.PI * minJerk(s)
}

function realTimeTau() {
  const now = new Date()
  const h = now.getHours() + now.getMinutes() / 60
  return wrap(h / 24, 1)
}

function polyPath(k, pts, close) {
  k.beginPath()
  k.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) k.lineTo(pts[i][0], pts[i][1])
  if (close) k.closePath()
}

Component({
  data: {
    isDark: false
  },

  lifetimes: {
    attached() {
      this._alive = true
      const now = new Date()
      this._todayDay = now.getDate()
      this._todayCell = Math.min(27, Math.max(0, this._todayDay - 1))
      const dark = theme.isDark()
      this.setData({ isDark: dark })
      this._dark = dark
      this._curTau = dark ? 0.96 : realTimeTau()
      this._targetTau = this._curTau
      this._lampStartAt = dark ? -10 : -10
      this._lampOffAt = -10
      this._lampTarget = dark ? 1 : 0
      this._lampLevel = dark ? 1 : 0
      this._pullY = 0
      this._pullVel = 0
      this._pulling = false

      this._unsubTheme = theme.subscribe(() => {
        const nextDark = theme.isDark()
        if (nextDark !== this._dark) {
          this._applyThemeState(nextDark)
        }
      })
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
      const now = new Date()
      this._todayDay = now.getDate()
      this._todayCell = Math.min(27, Math.max(0, this._todayDay - 1))
      const nextDark = theme.isDark()
      if (nextDark !== this._dark) {
        this._applyThemeState(nextDark)
      } else if (!nextDark) {
        this._targetTau = realTimeTau()
      }
      if (this._canvas && this._inView !== false && !this._rafId) {
        this._startLoop()
      }
    },
    hide() {
      this._stopLoop()
    }
  },

  methods: {
    _applyThemeState(nextDark) {
      this._dark = nextDark
      this.setData({ isDark: nextDark })
      this._targetTau = nextDark ? 0.96 : realTimeTau()
      const nowSec = (Date.now() - (this._t0 || Date.now())) / 1000
      if (nextDark) {
        this._lampTarget = 1
        this._lampStartAt = nowSec
      } else {
        this._lampTarget = 0
        this._lampOffAt = nowSec
      }
    },

    _initCanvas() {
      const q = this.createSelectorQuery()
      q.select('#inkDeskCanvas')
        .fields({ node: true, size: true, rect: true })
        .exec((res) => {
          if (!this._alive || !res || !res[0] || !res[0].node) return
          const item = res[0]
          const canvas = item.node
          const ctx = canvas.getContext('2d')
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
          const dpr = Math.min(info.pixelRatio || 2, 2)
          const w = item.width || 340
          const h = item.height || 132
          canvas.width = Math.round(w * dpr)
          canvas.height = Math.round(h * dpr)

          this._canvas = canvas
          this._ctx = ctx
          this._dpr = dpr
          this._w = w
          this._h = h
          this._rect = { left: item.left || 0, top: item.top || 0 }
          this._t0 = Date.now()
          this._startLoop()
        })
    },

    _initObserver() {
      if (typeof this.createIntersectionObserver !== 'function') return
      try {
        this._io = this.createIntersectionObserver({ thresholds: [0] })
        this._io.relativeToViewport({ top: 40, bottom: 40 }).observe('#inkDeskCanvas', (res) => {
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
      this._lastDrawMs = 0
      const tick = () => {
        if (!this._alive || this._inView === false) {
          this._rafId = null
          return
        }
        const nowMs = Date.now()
        const nowSec = (nowMs - this._t0) / 1000
        const fast = this._pulling || Math.abs(this._pullY) > 0.5 || (nowSec - this._lampStartAt) < 1.1 || (nowSec - this._lampOffAt) < 0.8
        if (fast || nowMs - this._lastDrawMs >= 32) {
          this._lastDrawMs = nowMs
          this._updateState(nowSec)
          this._renderFrame(nowSec % CYC)
        }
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

    _updateState(nowSec) {
      // 1. 昼夜 τ 沿最短圆弧平滑过渡（切入暗色初期略加速压暗夜色，让第一幕台灯闪烁在暗底上清晰醒目）
      let diff = this._targetTau - this._curTau
      if (diff > 0.5) diff -= 1
      if (diff < -0.5) diff += 1
      const enteringDark = this._lampTarget > 0.5 && (nowSec - this._lampStartAt) >= 0 && (nowSec - this._lampStartAt) < 0.45
      this._curTau = wrap(this._curTau + diff * (enteringDark ? 0.19 : 0.085), 1)

      // 2. 老式台灯启辉器双闪曲线（紧凑利落的两下）：
      //    0~0.11s 暗灭蓄电 → 0.11~0.24s 第 1 次干脆试闪 → 0.24~0.35s 约 110ms 利落暗灭 → 0.35s 第 2 次啪地亮起稳稳常亮
      if (this._lampTarget > 0.5) {
        const dt = nowSec - this._lampStartAt
        if (dt < 0 || dt > 1.0) {
          this._lampLevel = 1
        } else {
          const flash1 = 0.94 * bump(dt, 0.11, 0.145, 0.21, 0.245)
          const steady = smooth(0.35, 0.39, dt)
          const surge = 0.16 * bump(dt, 0.365, 0.40, 0.44, 0.50)
          this._lampLevel = clamp(flash1 + steady + surge, 0, 1.16)
        }
      } else {
        const dt = nowSec - this._lampOffAt
        if (dt < 0 || dt > 0.5) {
          this._lampLevel = 0
        } else {
          this._lampLevel = smooth(0.14, 0, dt)
        }
      }

      // 3. 拉绳弹性回弹
      if (!this._pulling) {
        const force = -this._pullY * 0.24
        this._pullVel = (this._pullVel + force) * 0.78
        this._pullY += this._pullVel
        if (Math.abs(this._pullY) < 0.05 && Math.abs(this._pullVel) < 0.05) {
          this._pullY = 0
          this._pullVel = 0
        }
      }
    },

    /* ═══ 核心绘制（100% 原作 539×208 坐标系） ═══ */
    _renderFrame(u) {
      const k = this._ctx
      if (!k) return
      const sx = (this._w * this._dpr) / CW
      const sy = (this._h * this._dpr) / CH
      k.setTransform(sx, 0, 0, sy, 0, 0)
      k.clearRect(0, 0, CW, CH)

      const tau = wrap(this._curTau, 1)
      const P = palette(tau)
      const sw = swingAt(u)
      const st = {
        cur: sw[0],
        cal: sw[1],
        leaf: sw[2],
        wind: windAt(u),
        on: this._lampLevel,
        pullY: this._pullY
      }
      const F = { u, tau, P }
      const base = sceneCol(P)
      let C = null
      let GA = 1

      const useCol = (colObj) => {
        C = {
          paper: css(colObj.paper),
          ink: css(colObj.ink),
          red: css(colObj.red),
          indigo: css(colObj.indigo),
          tea: css(colObj.tea),
          paperArr: colObj.paper
        }
      }

      const strokePoly = (pts, close, w = SP, a = 1) => {
        polyPath(k, pts, close)
        k.globalAlpha = GA * a
        k.lineWidth = w
        k.strokeStyle = C.ink
        k.stroke()
        k.globalAlpha = GA
      }

      const fillStrokePoly = (pts, w = SP, col = null) => {
        polyPath(k, pts, true)
        k.globalAlpha = GA
        k.fillStyle = col || C.paper
        k.fill()
        k.lineWidth = w
        k.strokeStyle = C.ink
        k.stroke()
      }

      const fillStrokeOval = (cx, cy, rx, ry, w = SP, col = null) => {
        k.beginPath()
        k.ellipse(cx, cy, rx, ry, 0, 0, TAU)
        k.globalAlpha = GA
        k.fillStyle = col || C.paper
        k.fill()
        k.lineWidth = w
        k.strokeStyle = C.ink
        k.stroke()
      }

      const drawOutside = () => {
        k.save()
        k.beginPath()
        k.rect(WIN.gx0, WIN.gy0, WIN.gx1 - WIN.gx0, WIN.gy1 - WIN.gy0)
        k.clip()

        const g = k.createLinearGradient(0, WIN.gy0, 0, WIN.gy1)
        g.addColorStop(0, css(P.top))
        g.addColorStop(1, css(P.bot))
        k.fillStyle = g
        k.fillRect(WIN.gx0, WIN.gy0, WIN.gx1 - WIN.gx0, WIN.gy1 - WIN.gy0)

        // 繁星
        if (P.night > 0.01) {
          k.fillStyle = css(STAR_COL)
          for (let i = 0; i < STARS.length; i++) {
            const s = STARS[i]
            k.globalAlpha = GA * (P.night * (0.55 + 0.45 * Math.sin(s[3] * W_ANG * u + i)))
            k.beginPath()
            k.arc(s[0], s[1], s[2], 0, TAU)
            k.fill()
          }
          k.globalAlpha = GA
        }

        // 真实时间太阳轨迹
        let sun = null
        if (tau >= 0.56 && tau < 0.8) {
          const s = (tau - 0.56) / 0.22
          sun = [476 - 56 * s, 30 + 86 * Math.pow(s, 1.2)]
        } else if (tau >= 0.3 && tau < 0.56) {
          const s = (tau - 0.3) / 0.26
          sun = [366 + 110 * s, 118 - 88 * ease(s)]
        }
        if (sun) {
          const gl = k.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], 30)
          gl.addColorStop(0, cssA(SUN_GLOW, 0.55))
          gl.addColorStop(1, cssA(SUN_GLOW, 0))
          k.globalAlpha = GA * (0.35 + 0.65 * P.sunset)
          k.fillStyle = gl
          k.beginPath()
          k.arc(sun[0], sun[1], 30, 0, TAU)
          k.fill()
          k.globalAlpha = GA
          fillStrokeOval(sun[0], sun[1], 9, 9, SP, css(mc(SUN_DAY, SUN_SET, P.sunset)))
        }

        // 夜晚蛾眉月（tau > 0.82 或 < 0.24）
        const moonPhase = tau >= 0.82 ? (tau - 0.82) / 0.42 : (tau < 0.24 ? (tau + 0.18) / 0.42 : -1)
        if (moonPhase >= 0 && moonPhase <= 1) {
          const mx = 372 + 100 * moonPhase
          const my = 104 - 70 * Math.sin((Math.PI / 2) * moonPhase)
          const r = 7
          k.save()
          k.translate(mx, my)
          k.rotate((-24 * Math.PI) / 180)
          k.globalAlpha = GA * smooth(0, 0.1, moonPhase) * smooth(1, 0.85, moonPhase)
          k.fillStyle = css(MOON_COL)
          k.beginPath()
          k.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false)
          k.ellipse(0, 0, r * 0.62, r, 0, Math.PI / 2, -Math.PI / 2, true)
          k.closePath()
          k.fill()
          k.restore()
          k.globalAlpha = GA
        }

        // 电线杆与电线
        k.save()
        k.globalAlpha = GA * 0.7
        k.lineWidth = FP * 1.4
        k.strokeStyle = C.ink
        k.beginPath()
        k.moveTo(400, 58); k.lineTo(400, 100)
        k.moveTo(391, 66); k.lineTo(409, 66)
        k.moveTo(391, 66); k.quadraticCurveTo(374, 72, 356, 70)
        k.moveTo(409, 66); k.quadraticCurveTo(452, 76, 496, 72)
        k.stroke()
        k.restore()

        // 远景三栋房子
        for (let i = 0; i < TOWN.length; i++) {
          const hObj = TOWN[i]
          const wRect = hObj.wall
          fillStrokePoly([[wRect[0], wRect[1]], [wRect[2], wRect[1]], [wRect[2], wRect[3] + 2], [wRect[0], wRect[3] + 2]], FP * 1.4)
          fillStrokePoly(hObj.roof, FP * 1.4)
          for (let j = 0; j < hObj.tiles.length; j++) {
            const tl = hObj.tiles[j]
            strokePoly([[tl[0], tl[1]], [tl[2], tl[1]]], false, FP, 0.8)
          }
        }

        // 四扇远窗按夜色依次亮起
        for (let i = 0; i < FARWIN.length; i++) {
          const fw = FARWIN[i]
          const lit = smooth(fw[4], fw[4] + 0.25, P.lamp)
          k.fillStyle = css(mc(P.paper, WIN_LIT, lit * 0.92))
          k.fillRect(fw[0], fw[1], fw[2] - fw[0], fw[3] - fw[1])
          k.lineWidth = FP
          k.strokeStyle = C.ink
          k.strokeRect(fw[0], fw[1], fw[2] - fw[0], fw[3] - fw[1])
          k.beginPath()
          k.moveTo((fw[0] + fw[2]) / 2, fw[1])
          k.lineTo((fw[0] + fw[2]) / 2, fw[3])
          k.stroke()
        }
        k.restore()
      }

      const drawWindowFrame = () => {
        // 外框挖空玻璃区（evenodd）
        k.beginPath()
        k.rect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0)
        k.rect(WIN.gx0, WIN.gy0, WIN.gx1 - WIN.gx0, WIN.gy1 - WIN.gy0)
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill('evenodd')
        k.lineWidth = SP
        k.strokeStyle = C.ink
        k.strokeRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0)
        k.strokeRect(WIN.gx0, WIN.gy0, WIN.gx1 - WIN.gx0, WIN.gy1 - WIN.gy0)

        // 十字窗格
        fillStrokePoly([[WIN.mx - 2, WIN.gy0], [WIN.mx + 2, WIN.gy0], [WIN.mx + 2, WIN.gy1], [WIN.mx - 2, WIN.gy1]], FP * 1.4)
        fillStrokePoly([[WIN.gx0, WIN.my - 2], [WIN.gx1, WIN.my - 2], [WIN.gx1, WIN.my + 2], [WIN.gx0, WIN.my + 2]], FP * 1.4)
        // 窗台
        fillStrokePoly([[344, WIN.y1], [508, WIN.y1], [510, WIN.y1 + 5], [342, WIN.y1 + 5]], SP)
      }

      const drawCurtain = (s) => {
        strokePoly([[338, 12], [520, 12]], false, SP * 1.4)
        const rings = [344, 498, 506, 514]
        for (let i = 0; i < rings.length; i++) fillStrokeOval(rings[i], 12, 2.2, 2.2, FP)

        const dx = s * 54
        k.beginPath()
        k.moveTo(494, 14)
        k.lineTo(514, 14)
        k.bezierCurveTo(514, 60, 514 - dx * 0.22, 100, 514 - dx * 0.55, 131)
        k.quadraticCurveTo(505 - dx * 0.8, 135, 494 - dx, 132)
        k.bezierCurveTo(494 - dx * 0.4, 100, 494, 60, 494, 14)
        k.closePath()
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill()
        k.lineWidth = SP
        k.strokeStyle = C.ink
        k.stroke()

        k.lineWidth = FP
        k.beginPath()
        k.moveTo(500, 15)
        k.bezierCurveTo(500, 60, 500 - dx * 0.3, 100, 500 - dx * 0.85, 132)
        k.moveTo(507, 15)
        k.bezierCurveTo(507, 60, 507 - dx * 0.26, 100, 507 - dx * 0.7, 133)
        k.stroke()
      }

      const drawCalendar = (a) => {
        k.save()
        k.translate(70, 20)
        k.rotate(-a)
        strokePoly([[0, 0], [-12, 12]], false, FP)
        strokePoly([[0, 0], [12, 12]], false, FP)
        fillStrokePoly([[-22, 12], [22, 12], [22, 70], [-22, 70]], SP)
        fillStrokePoly([[-22, 12], [22, 12], [22, 22], [-22, 22]], FP, C.indigo)
        k.fillStyle = C.ink
        k.font = '700 17px sans-serif'
        k.textAlign = 'center'
        k.textBaseline = 'middle'
        k.fillText(String(this._todayDay || 18), 0, 35)
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 7; c++) {
            const idx = r * 7 + c
            const isToday = idx === this._todayCell
            k.globalAlpha = GA * (isToday ? 1 : 0.48)
            k.fillStyle = isToday ? C.red : C.ink
            k.fillRect(-18 + c * 6, 46 + r * 5.5, isToday ? 2.6 : 1.6, isToday ? 2.6 : 1.6)
          }
        }
        k.globalAlpha = GA
        k.restore()
        fillStrokeOval(70, 20, 1.6, 1.6, FP)
      }

      const drawDesk = () => {
        fillStrokePoly([[14, BACK], [520 + 0.25 * DEPTH, BACK], [520, FRONT], [14, FRONT]], SP)
        fillStrokePoly([[14, FRONT], [520, FRONT], [520, FRONT + 12], [14, FRONT + 12]], SP)
        fillStrokePoly([[520, FRONT], [520 + 0.25 * DEPTH, BACK], [520 + 0.25 * DEPTH, BACK + 12], [520, FRONT + 12]], SP)
        k.lineWidth = FP
        k.strokeStyle = C.ink
        k.strokeRect(190, FRONT + 3, 156, 7)
        strokePoly([[262, FRONT + 6.5], [274, FRONT + 6.5]], false, FP)
        fillStrokePoly([[24, FRONT + 12], [32, FRONT + 12], [32, CH + 2], [24, CH + 2]], SP)
        fillStrokePoly([[502, FRONT + 12], [510, FRONT + 12], [510, CH + 2], [502, CH + 2]], SP)
        strokePoly([[0, 198], [24, 198]], false, FP)
        strokePoly([[32, 198], [502, 198]], false, FP)
        strokePoly([[510, 198], [CW, 198]], false, FP)
      }

      const drawPencils = () => {
        const p = P3(318, 0, 18)
        const x = p[0]
        const y = p[1]
        strokePoly([[x - 3, y - 18], [x - 9, y - 38]], false, SP)
        strokePoly([[x + 1, y - 18], [x + 3, y - 42]], false, SP)
        strokePoly([[x + 4, y - 18], [x + 12, y - 34]], false, SP)
        fillStrokePoly([[x - 8, y - 20], [x - 7, y], [x + 7, y], [x + 8, y - 20]], SP)
        fillStrokeOval(x, y - 20, 8, 2, FP)
      }

      const drawPlant = (s) => {
        const p = P3(462, 0, 16)
        const x = p[0]
        const y = p[1]
        for (let i = 0; i < LEAVES.length; i++) {
          const lf = LEAVES[i]
          const lx = lf[0]
          const ly = lf[1]
          const f = lf[2]
          const bend = -(s * 38 + 0.8 * Math.sin((3 + i) * W_ANG * u + i)) * f
          const tip = [x + lx + bend, y - 18 + ly + Math.abs(bend) * 0.25]
          const baseP = [x + lx * 0.2, y - 18]
          const mid = [(baseP[0] + tip[0]) / 2 + lx * 0.3, (baseP[1] + tip[1]) / 2]
          const nx = -(tip[1] - baseP[1])
          const ny = tip[0] - baseP[0]
          const l = Math.hypot(nx, ny) || 1
          const wv = 4.5
          const a = [mid[0] + (nx / l) * wv, mid[1] + (ny / l) * wv]
          const b = [mid[0] - (nx / l) * wv, mid[1] - (ny / l) * wv]
          k.beginPath()
          k.moveTo(baseP[0], baseP[1])
          k.quadraticCurveTo(a[0], a[1], tip[0], tip[1])
          k.quadraticCurveTo(b[0], b[1], baseP[0], baseP[1])
          k.closePath()
          k.globalAlpha = GA
          k.fillStyle = C.paper
          k.fill()
          k.lineWidth = FP * 1.5
          k.strokeStyle = C.ink
          k.stroke()

          const veinEnd = lerpP(baseP, tip, 0.8)
          k.globalAlpha = GA * 0.7
          k.lineWidth = FP
          k.beginPath()
          k.moveTo(baseP[0], baseP[1])
          k.quadraticCurveTo(mid[0], mid[1], veinEnd[0], veinEnd[1])
          k.stroke()
          k.globalAlpha = GA
        }
        fillStrokePoly([[x - 12, y - 19], [x - 9, y], [x + 9, y], [x + 12, y - 19]], SP)
        strokePoly([[x - 12, y - 15], [x + 12, y - 15]], false, FP)
      }

      const drawBook = () => {
        const L = BK.x - BK.pw
        const R = BK.x + BK.pw
        fillStrokePoly([P3(L - 3, 0, BK.z0 - 2), P3(R + 3, 0, BK.z0 - 2), P3(R + 3, 0, BK.z1 + 2), P3(L - 3, 0, BK.z1 + 2)], SP, C.indigo)
        fillStrokePoly([P3(L, -1.6, BK.z0), P3(BK.x, -1.6, BK.z0), P3(BK.x, -1.6, BK.z1), P3(L, -1.6, BK.z1)], SP)
        fillStrokePoly([P3(BK.x, -1.6, BK.z0), P3(R, -1.6, BK.z0), P3(R, -1.6, BK.z1), P3(BK.x, -1.6, BK.z1)], SP)
        strokePoly([P3(L, -0.8, BK.z0), P3(BK.x, -0.8, BK.z0)], false, FP)
        strokePoly([P3(BK.x, -0.8, BK.z0), P3(R, -0.8, BK.z0)], false, FP)

        // 左右两页字行（略加稳线宽，防手机端亚像素闪烁）
        k.save()
        k.globalAlpha = GA * 0.72
        k.lineWidth = FP * 1.15
        k.strokeStyle = C.ink
        k.beginPath()
        for (let i = 0; i < 7; i++) {
          const z = BK.z1 - 2 - i * 2
          const lenL = (0.62 + 0.3 * rnd(i, 4)) * (BK.pw - 10)
          const aL = P3(BK.x - 5 - lenL, -1.6, z)
          const bL = P3(BK.x - 5, -1.6, z)
          k.moveTo(aL[0], aL[1]); k.lineTo(bL[0], bL[1])

          const lenR = (0.62 + 0.3 * rnd(i, 3)) * (BK.pw - 10)
          const aR = P3(BK.x + 5, -1.6, z)
          const bR = P3(BK.x + 5 + lenR, -1.6, z)
          k.moveTo(aR[0], aR[1]); k.lineTo(bR[0], bR[1])
        }
        k.stroke()
        k.restore()

        // 翻动书页（字行行数、长度分布、弯曲弧度与底层静置页严格一致，落地瞬间零跳变不闪烁）
        const live = []
        for (let i = 0; i < FLIPS.length; i++) {
          const ang = flipAngle(FLIPS[i], u)
          if (ang !== null) live.push(ang)
        }
        live.sort((a, b) => b - a)
        for (let idx = 0; idx < live.length; idx++) {
          const th = live[idx]
          const bend = 0.55 * Math.sin(th) * (th < Math.PI / 2 ? 1 : -1) * 0.6
          const ptOnPage = (r, z) => {
            const frac = r / BK.pw
            const a = th - bend * frac * frac
            return P3(BK.x + r * Math.cos(a), -1.6 - r * Math.sin(a), z)
          }
          const near = []
          const far = []
          for (let i = 0; i <= 8; i++) {
            const r = (BK.pw * i) / 8
            near.push(ptOnPage(r, BK.z0))
            far.push(ptOnPage(r, BK.z1))
          }
          const quad = near.concat(far.reverse())
          fillStrokePoly(quad, SP)
          const vis = Math.abs(Math.cos(th))
          if (vis > 0.25) {
            const isLeftSide = th >= Math.PI / 2
            const seedCol = isLeftSide ? 4 : 3
            k.save()
            k.globalAlpha = GA * 0.72 * clamp((vis - 0.25) / 0.55, 0, 1)
            k.lineWidth = FP * 1.15
            k.strokeStyle = C.ink
            k.beginPath()
            for (let i = 0; i < 7; i++) {
              const z = BK.z1 - 2 - i * 2
              const len = (0.62 + 0.3 * rnd(i, seedCol)) * (BK.pw - 10)
              const pa = ptOnPage(5, z)
              const pb = ptOnPage(5 + len, z)
              k.moveTo(pa[0], pa[1]); k.lineTo(pb[0], pb[1])
            }
            k.stroke()
            k.restore()
          }
        }
        strokePoly([P3(BK.x, -1.6, BK.z0), P3(BK.x, -1.6, BK.z1)], false, SP)
      }

      const drawCup = (wind) => {
        const cx = CUP[0]
        const cy = CUP[1]
        fillStrokeOval(cx, cy, 15, 4, SP)
        k.beginPath()
        k.moveTo(cx - 9, cy - 18)
        k.lineTo(cx - 7, cy - 2)
        k.quadraticCurveTo(cx, cy + 1, cx + 7, cy - 2)
        k.lineTo(cx + 9, cy - 18)
        k.closePath()
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill()
        k.lineWidth = SP
        k.strokeStyle = C.ink
        k.stroke()

        // 杯把
        k.beginPath()
        k.moveTo(cx + 9, cy - 14)
        k.quadraticCurveTo(cx + 15, cy - 14, cx + 14, cy - 9)
        k.quadraticCurveTo(cx + 13, cy - 5, cx + 8, cy - 5)
        k.stroke()

        fillStrokeOval(cx, cy - 18, 9, 2.4, FP, C.tea)

        // 三缕随风左弯热气
        for (let i = 0; i < 3; i++) {
          let prev = null
          for (let j = 0; j <= 10; j++) {
            const t = j / 10
            const x = cx - 4 + i * 4 + 2.4 * Math.sin(TAU * 1.4 * t - 2 * W_ANG * u + i * 2.1) * t - wind * 26 * t * t
            const p = [x, cy - 22 - 34 * t]
            if (prev) strokePoly([prev, p], false, FP * 1.2, 0.5 * (1 - t) * (1 - 0.4 * clamp(wind)))
            prev = p
          }
        }
      }

      const drawLimbP = (joints, width) => {
        const s = joints[0]
        const m = joints[1]
        const e = joints[2]
        let c = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2]
        c = [m[0] + 0.55 * (m[0] - c[0]), m[1] + 0.55 * (m[1] - c[1])]
        const pts = []
        for (let i = 0; i <= 16; i++) {
          const t = i / 16
          const v = 1 - t
          pts.push([
            v * v * s[0] + 2 * v * t * c[0] + t * t * e[0],
            v * v * s[1] + 2 * v * t * c[1] + t * t * e[1]
          ])
        }
        const half = (width - SP) / 2
        const side = (sg) => pts.map((p, i) => {
          const q = pts[Math.min(16, i + 1)]
          const o = pts[Math.max(0, i - 1)]
          const dx = q[0] - o[0]
          const dy = q[1] - o[1]
          const l = Math.hypot(dx, dy) || 1
          return [p[0] - (dy / l) * half * sg, p[1] + (dx / l) * half * sg]
        })
        const A = side(1)
        const B = side(-1)
        polyPath(k, A.concat(B.slice().reverse()), true)
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill()
        strokePoly(A.slice(0, 16), false, SP)
        strokePoly(B.slice(1), false, SP)
      }

      const drawLamp = (on, pullY) => {
        const bx = LAMP.base[0]
        const by = LAMP.base[1]
        fillStrokeOval(bx, by - 1, 20, 5, SP)
        k.beginPath()
        k.moveTo(bx - 20, by - 1)
        k.lineTo(bx - 20, by - 4)
        k.ellipse(bx, by - 4, 20, 5, 0, Math.PI, 0, false)
        k.lineTo(bx + 20, by - 1)
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill()
        k.lineWidth = SP
        k.strokeStyle = C.ink
        k.stroke()

        drawLimbP([[bx, by - 6], LAMP.elbow, LAMP.head], 3.2)
        fillStrokeOval(LAMP.elbow[0], LAMP.elbow[1], 2.4, 2.4, SP)
        fillStrokeOval(156, 78, 6, 3.4, FP, css(mc(C.paperArr, BULB_LIT, on)))

        // 可抽拉开关拉绳（垂在灯罩下方，随微风与手势轻摆）
        const cordSway = st.cur * 6
        const cordTopX = 148
        const cordTopY = 80
        const cordLen = 22 + clamp(pullY, -4, 24)
        const beadX = cordTopX - cordSway
        const beadY = cordTopY + cordLen
        k.beginPath()
        k.moveTo(cordTopX, cordTopY)
        k.quadraticCurveTo(cordTopX - cordSway * 0.5, cordTopY + cordLen * 0.55, beadX, beadY)
        k.globalAlpha = GA * 0.9
        k.lineWidth = 1.0
        k.strokeStyle = C.ink
        k.stroke()
        fillStrokeOval(beadX, beadY + 2.5, 2.8, 3.2, FP * 1.4, on > 0.5 ? css(BULB_LIT) : C.red)

        // 红色灯罩
        fillStrokePoly([[138, 50], [160, 46], [176, 74], [136, 82]], SP, C.red)
        strokePoly([[141, 54], [162, 50]], false, FP, 0.8)
        fillStrokeOval(LAMP.head[0], LAMP.head[1], 2.2, 2.2, SP)
      }

      const drawRoom = (full) => {
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fillRect(-2, -2, CW + 4, CH + 4)
        strokePoly([[0, BACK - 30], [344, BACK - 30]], false, FP, 0.6)
        strokePoly([[510, BACK - 30], [CW, BACK - 30]], false, FP, 0.6)
        if (full) drawOutside()
        drawWindowFrame()
        drawCurtain(st.cur)
        drawCalendar(st.cal)
        drawDesk()
        drawPencils()
        drawPlant(st.leaf)
        drawBook()
        drawCup(st.wind)
        drawLamp(st.on, st.pullY)
      }

      k.save()
      k.lineCap = 'round'
      k.lineJoin = 'round'
      useCol(base)
      drawRoom(true)

      // 灯光：以书为中心的 5 层叠画椭圆光圈，里面回到温暖白纸与深墨
      // 进入暗色开灯时直接由 st.on 主导亮度，避免被尚未压暗的 P.lamp 压弱闪烁对比度
      const lampWeight = this._lampTarget > 0.5 ? (0.62 + 0.38 * P.lamp) : (0.35 + 0.65 * P.lamp)
      const a = clamp(st.on * lampWeight, 0, 1)
      const boost = st.on > 1 ? (st.on - 1) : 0
      if (a > 0.004) {
        useCol(mixCol(base, LIT, a))
        for (let j = 0; j < POOL_F.length; j++) {
          const f = POOL_F[j]
          const c0 = (a * j) / POOL_F.length
          const c1 = (a * (j + 1)) / POOL_F.length
          k.save()
          k.beginPath()
          k.ellipse(226, 138, 128 * f, 42 * f, 0, 0, TAU)
          k.clip()
          GA = (c1 - c0) / (1 - c0)
          drawRoom(false)
          k.restore()
        }
        GA = 1
        useCol(base)

        // 灯罩光锥（纯暖光渐变到透明，绝不发黑；闪烁脉冲峰值微微增亮）
        const g = k.createLinearGradient(0, 78, 0, 156)
        g.addColorStop(0, cssA(CONE_COL, clamp(0.54 + boost * 0.9, 0, 0.85)))
        g.addColorStop(1, cssA(CONE_COL, 0.06))
        k.globalAlpha = clamp(a * (0.78 + boost * 0.8), 0, 1)
        polyPath(k, [[137, 81], [176, 74], [340, 150], [120, 158]], true)
        k.fillStyle = g
        k.fill()

        // 灯泡周围暖光晕（纯暖黄渐隐到透明，彻底消除外缘发黑；脉冲峰值扩大光晕增强“闪一下”视觉）
        const glowR = 24 + boost * 28
        const gb = k.createRadialGradient(156, 79, 0, 156, 79, glowR)
        gb.addColorStop(0, cssA(CONE_COL, clamp(0.76 + boost * 0.8, 0, 0.96)))
        gb.addColorStop(1, cssA(CONE_COL, 0))
        k.globalAlpha = clamp(st.on * Math.max(P.lamp, 0.65), 0, 1)
        k.fillStyle = gb
        k.beginPath()
        k.arc(156, 79, glowR, 0, TAU)
        k.fill()
        k.globalAlpha = 1
      }
      k.restore()
    },

    /* ═══ 抽拉或轻点台灯切换暗色/浅色模式（专属热区已用 catchtouchmove 拦截下拉刷新） ═══ */
    _touchClientY(e) {
      const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      return t ? t.clientY : null
    },

    onTouchStart(e) {
      const y = this._touchClientY(e)
      if (y === null) return
      this._pulling = true
      this._pullStartY = y
      this._pullMoved = false
      this._pullTriggered = false
    },

    onTouchMove(e) {
      if (!this._pulling) return
      const y = this._touchClientY(e)
      if (y === null) return
      const dyPx = y - this._pullStartY
      const dy = this._h ? (dyPx / this._h) * CH : dyPx
      if (dy > 4) this._pullMoved = true
      this._pullY = clamp(dy * 0.9, 0, 24)
      if (!this._pullTriggered && dy >= 14) {
        this._pullTriggered = true
        this._toggleDarkByLamp()
      }
    },

    onTouchEnd() {
      if (!this._pulling) return
      this._pulling = false
      // 轻点台灯同样触发拉灯切换（先给一个轻拉脉冲）
      if (!this._pullTriggered && !this._pullMoved) {
        this._pullY = 14
        this._toggleDarkByLamp()
      }
    },

    onTouchCancel() {
      this._pulling = false
    },

    _toggleDarkByLamp() {
      const now = Date.now()
      if (now - (this._lastToggleAt || 0) < 400) return
      this._lastToggleAt = now
      haptic.light()
      const nextMode = theme.isDark() ? 'light' : 'dark'
      theme.setMode(nextMode)
    }
  }
})
