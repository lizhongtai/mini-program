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
const CH = 316
const CYC = 6.4
const TAU = Math.PI * 2
const SP = 1.1
const FP = 0.6
const DY = 100
const FRONT = 156 + DY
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
  [0, [30, 26, 22]], [0.19, [34, 30, 25]], [0.235, [76, 65, 58]], [0.27, [237, 228, 216]],
  [0.33, [251, 248, 241]], [0.5, [253, 252, 248]], [0.68, [250, 244, 232]],
  [0.735, [240, 219, 196]], [0.756, [84, 72, 64]], [0.8, [36, 31, 26]], [0.86, [30, 26, 22]]
]
// 浅色模式傍晚/夜间的暮色暖褐宣纸底（明显比白天沉静有夜感，又与暗色模式深黑书房拉开清晰差距）
const LIGHT_EVENING_PAPER = [194, 182, 166]
const INK_DARK = [28, 28, 28]
const INK_LIGHT = [238, 230, 216]
const RED = [179, 65, 45]
const RED_NIGHT = [196, 94, 74]
const INDIGO = [52, 80, 122]
const TEA = [168, 116, 60]
const NIGHT_BASE = [24, 20, 17]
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

function palette(tau, isDarkMode) {
  const top = ramp(SKY_TOP, tau)
  const bot = ramp(SKY_BOT, tau)
  const rawPaper = ramp(PAPERS, tau)
  const skyNight = smooth(0.42, 0.1, lum(top))
  // 浅色模式下即使太阳下山，书桌室内也保持温润的暮霭浅宣纸（仅比白天柔和微暗，绝不黑成暗色模式）
  // 真正切到暗色模式时，才进入深邃暗夜书房（[30, 26, 22]）+ 台灯暖光，与浅色模式清晰拉开差距
  const paper = isDarkMode
    ? rawPaper
    : mc(rawPaper, LIGHT_EVENING_PAPER, smooth(0.75, 0.25, lum(rawPaper)))
  const L = lum(paper)
  const inkT = smooth(0.56, 0.36, L)
  return {
    top, bot, paper, inkT,
    ink: mc(INK_DARK, INK_LIGHT, inkT),
    lamp: isDarkMode ? smooth(0.78, 0.4, L) : 0,
    night: skyNight,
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

// ── 场景常量（539 × 316 加高全融合画幅：保留全部桌面物件 + 舒展墙面空间） ──
const WIN = { x0: 354, x1: 506, y0: 20, y1: 184, gx0: 360, gx1: 500, gy0: 26, gy1: 178, mx: 430, my: 98 }
const STARS = [
  [368, 36, 0.8, 3], [384, 56, 0.6, 5], [402, 34, 1.1, 4], [418, 48, 0.6, 7],
  [444, 36, 0.7, 6], [460, 58, 0.9, 3], [476, 36, 0.6, 8], [490, 50, 0.8, 5], [436, 66, 0.5, 9]
]
const TOWN = [
  { roof: [[358, 158], [368, 148], [396, 148], [404, 158]], wall: [362, 158, 400, 178], tiles: [[370, 152, 394], [364, 155, 400]] },
  { roof: [[404, 152], [416, 140], [444, 140], [456, 152]], wall: [408, 152, 452, 178], tiles: [[418, 144, 442], [410, 148, 452]] },
  { roof: [[454, 160], [464, 150], [492, 150], [504, 160]], wall: [458, 160, 500, 178], tiles: [[466, 154, 490], [458, 157, 500]] }
]
const FARWIN = [[370, 162, 378, 169, 0.15], [414, 158, 422, 165, 0.35], [434, 158, 442, 165, 0.55], [474, 165, 482, 172, 0.75]]
const BK = { x: 224, z0: 4, z1: 20, pw: 50 }
const FLIPS = [
  { t: 1.25, d: 0.9, peak: 1.1, back: true },
  { t: 3.75, d: 0.55 },
  { t: 4.05, d: 0.55 },
  { t: 4.4, d: 0.6 }
]
const LAMP = { base: P3(84, 0, 14), elbow: [98, 66 + DY], head: [128, 52 + DY] }
const CUP = P3(336, 0, 12)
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
  properties: {
    greet: { type: String, value: '下午好' },
    teacherName: { type: String, value: '老师' },
    roleName: { type: String, value: '老师' },
    calMonthLabel: { type: String, value: '' },
    dateWeek: { type: String, value: '' },
    calDay: { type: String, value: '' },
    weatherCity: { type: String, value: '苏州' },
    weatherTemp: { type: String, value: '' },
    weatherText: { type: String, value: '' },
    weatherKind: { type: String, value: 'sunny' },
    seal: { type: Object, value: null },
    meterTotal: { type: Number, value: 0 },
    meterDone: { type: Number, value: 0 },
    nextName: { type: String, value: '' },
    nextTime: { type: String, value: '' },
    nextPre: { type: String, value: '' },
    greetLive: { type: Boolean, value: false },
    greetVerse: { type: String, value: '愿今天的每一节课，都从容又生动' }
  },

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
          const h = item.height || 204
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
      const P = palette(tau, !!this._dark)
      const isDarkRoom = P.inkT > 0.5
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

        const skyKey = css(P.top) + '|' + css(P.bot)
        let g = this._skyGrad
        if (!g || this._skyGradKey !== skyKey) {
          g = k.createLinearGradient(0, WIN.gy0, 0, WIN.gy1)
          g.addColorStop(0, css(P.top))
          g.addColorStop(1, css(P.bot))
          this._skyGrad = g
          this._skyGradKey = skyKey
        }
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

        // 真实时间太阳轨迹（适配加高窗幅 gy0=26..gy1=178）
        let sun = null
        if (tau >= 0.56 && tau < 0.8) {
          const s = (tau - 0.56) / 0.22
          sun = [480 - 58 * s, 38 + 102 * Math.pow(s, 1.2)]
        } else if (tau >= 0.3 && tau < 0.56) {
          const s = (tau - 0.3) / 0.26
          sun = [370 + 110 * s, 140 - 102 * ease(s)]
        }
        if (sun) {
          const gl = k.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], 34)
          gl.addColorStop(0, cssA(SUN_GLOW, 0.55))
          gl.addColorStop(1, cssA(SUN_GLOW, 0))
          k.globalAlpha = GA * (0.35 + 0.65 * P.sunset)
          k.fillStyle = gl
          k.beginPath()
          k.arc(sun[0], sun[1], 34, 0, TAU)
          k.fill()
          k.globalAlpha = GA
          fillStrokeOval(sun[0], sun[1], 10, 10, SP, css(mc(SUN_DAY, SUN_SET, P.sunset)))
        }

        // 夜晚蛾眉月（18:15 起升起 → 00:00 达最高点 → 05:45 西沉，完整“从下往上再往下”弧线）
        const moonPhase = tau >= 0.76 ? (tau - 0.76) / 0.48 : (tau < 0.24 ? (tau + 0.24) / 0.48 : -1)
        if (moonPhase >= 0 && moonPhase <= 1) {
          const mx = 376 + 104 * moonPhase
          const my = 126 - 82 * Math.sin(Math.PI * moonPhase)
          const r = 8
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
        k.moveTo(404, 96); k.lineTo(404, 152)
        k.moveTo(395, 106); k.lineTo(413, 106)
        k.moveTo(395, 106); k.quadraticCurveTo(378, 112, 358, 110)
        k.moveTo(413, 106); k.quadraticCurveTo(456, 116, 502, 112)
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
        fillStrokePoly([[344, WIN.y1], [514, WIN.y1], [516, WIN.y1 + 6], [342, WIN.y1 + 6]], SP)
      }

      // 桌面右侧精致复古木质天气台牌（精炼小巧比例 bh=44，顶边 y≈204，比窗台 y=184 整整矮 20px，彻底拉开与窗台盆栽的空间层次）
      const drawWeatherStand = () => {
        const city = this.properties.weatherCity || '苏州'
        const temp = this.properties.weatherTemp && this.properties.weatherTemp !== '—' ? this.properties.weatherTemp : '--°'
        const desc = this.properties.weatherText && this.properties.weatherText !== '—' ? this.properties.weatherText : '晴'
        const kind = this.properties.weatherKind || 'sunny'

        const p = P3(448, 0, 7)
        const cx = p[0]
        const baseY = p[1]
        const bw = 88
        const bh = 44
        const x0 = cx - bw / 2
        const x1 = cx + bw / 2
        const yBot = baseY - 4
        const yTop = yBot - bh

        k.save()
        // 桌面轻投影（固定使用深暗色，避免夜间 C.ink 反相变白产生发白阴影）
        k.globalAlpha = GA * (isDarkRoom ? 0.34 : 0.1)
        k.beginPath()
        k.ellipse(cx + 2, baseY + 1, bw * 0.5, 4, 0, 0, TAU)
        k.fillStyle = css(INK_DARK)
        k.fill()
        k.globalAlpha = GA

        // 稳重木质底座（梯形立体台座）
        fillStrokePoly([[x0 - 4, baseY - 1], [x1 + 4, baseY - 1], [x1 + 7, baseY - 5], [x0 - 1, baseY - 5]], SP * 0.85)
        k.globalAlpha = GA * 0.24
        polyPath(k, [[x0 - 4, baseY - 1], [x1 + 4, baseY - 1], [x1 + 7, baseY - 5], [x0 - 1, baseY - 5]], true)
        k.fillStyle = C.tea
        k.fill()
        k.globalAlpha = GA
        fillStrokePoly([[x0 - 4, baseY - 1], [x1 + 4, baseY - 1], [x1 + 4, baseY + 2.5], [x0 - 4, baseY + 2.5]], SP * 0.85)

        // 右侧与顶部立体木板厚度
        fillStrokePoly([[x1, yTop], [x1 + 4, yTop - 2.5], [x1 + 4, yBot - 2.5], [x1, yBot]], FP * 1.25)
        k.globalAlpha = GA * 0.28
        polyPath(k, [[x1, yTop], [x1 + 4, yTop - 2.5], [x1 + 4, yBot - 2.5], [x1, yBot]], true)
        k.fillStyle = C.tea
        k.fill()
        k.globalAlpha = GA
        fillStrokePoly([[x0, yTop], [x0 + 4, yTop - 2.5], [x1 + 4, yTop - 2.5], [x1, yTop]], FP * 1.25)

        // 木牌外框正面
        fillStrokePoly([[x0, yTop], [x1, yTop], [x1, yBot], [x0, yBot]], SP * 0.95)
        k.globalAlpha = GA * 0.18
        k.fillStyle = C.tea
        k.fillRect(x0, yTop, bw, bh)
        k.globalAlpha = GA

        // 内嵌素雅宣纸小卡面（四周留 4px 原木边）
        const ix0 = x0 + 4
        const iy0 = yTop + 4
        const iw = bw - 8
        const ih = bh - 8
        fillStrokePoly([[ix0, iy0], [ix0 + iw, iy0], [ix0 + iw, iy0 + ih], [ix0, iy0 + ih]], FP * 1.05)

        // 卡面左上：精致手绘天气微图（晴 / 多云 / 阴 / 雨 / 雪 / 夜月）
        const icoX = ix0 + 18
        const icoY = iy0 + 12.5
        if (P.night > 0.65 && (kind === 'sunny' || kind === 'clear')) {
          k.save()
          k.translate(icoX, icoY)
          k.rotate(-0.35)
          k.fillStyle = C.tea
          k.beginPath()
          k.arc(0, 0, 5.2, -Math.PI / 2, Math.PI / 2, false)
          k.ellipse(0, 0, 3, 5.2, 0, Math.PI / 2, -Math.PI / 2, true)
          k.closePath()
          k.fill()
          k.lineWidth = FP * 1.15
          k.strokeStyle = C.ink
          k.stroke()
          k.restore()
        } else if (kind === 'rain' || kind === 'thunder' || kind === 'snow') {
          k.beginPath()
          k.arc(icoX - 3.5, icoY - 1, 3.6, Math.PI * 0.5, Math.PI * 1.65)
          k.arc(icoX + 1, icoY - 2.5, 4.2, Math.PI * 1.1, Math.PI * 1.95)
          k.arc(icoX + 5, icoY - 1, 3, Math.PI * 1.45, Math.PI * 0.5)
          k.closePath()
          k.fillStyle = C.paper
          k.fill()
          k.lineWidth = FP * 1.3
          k.strokeStyle = C.indigo
          k.stroke()
          strokePoly([[icoX - 2.5, icoY + 3.2], [icoX - 4, icoY + 6.5]], false, FP * 1.3)
          strokePoly([[icoX + 1.5, icoY + 3.2], [icoX, icoY + 6.5]], false, FP * 1.3)
          strokePoly([[icoX + 5, icoY + 3.2], [icoX + 3.5, icoY + 6.5]], false, FP * 1.3)
        } else if (kind === 'cloudy' || kind === 'overcast' || kind === 'fog') {
          if (kind === 'cloudy') {
            fillStrokeOval(icoX + 4.5, icoY - 3.5, 3.5, 3.5, FP * 1.1, C.red)
          }
          k.beginPath()
          k.arc(icoX - 3.5, icoY + 1, 3.6, Math.PI * 0.5, Math.PI * 1.65)
          k.arc(icoX + 1, icoY - 0.8, 4.2, Math.PI * 1.1, Math.PI * 1.95)
          k.arc(icoX + 5, icoY + 1, 3, Math.PI * 1.45, Math.PI * 0.5)
          k.closePath()
          k.fillStyle = C.paper
          k.fill()
          k.lineWidth = FP * 1.3
          k.strokeStyle = C.ink
          k.stroke()
        } else {
          fillStrokeOval(icoX, icoY, 4.2, 4.2, FP * 1.2, C.red)
          k.strokeStyle = C.tea
          k.lineWidth = FP * 1.4
          for (let r = 0; r < 8; r++) {
            const ang = (r * Math.PI) / 4
            k.beginPath()
            k.moveTo(icoX + Math.cos(ang) * 5.8, icoY + Math.sin(ang) * 5.8)
            k.lineTo(icoX + Math.cos(ang) * 8, icoY + Math.sin(ang) * 8)
            k.stroke()
          }
        }

        // 卡面右上：大号清晰温度
        k.fillStyle = C.ink
        k.font = '700 15px Georgia, serif'
        k.textAlign = 'right'
        k.textBaseline = 'middle'
        k.fillText(temp, ix0 + iw - 6, iy0 + 12.5, 42)

        // 中间极细虚线分隔
        k.save()
        k.setLineDash([2, 2])
        strokePoly([[ix0 + 5, iy0 + 22.5], [ix0 + iw - 5, iy0 + 22.5]], false, FP, 0.5)
        k.restore()

        // 底部清晰一行：城市 · 天况
        k.fillStyle = C.ink
        k.globalAlpha = GA * 0.85
        k.font = '600 9.5px sans-serif'
        k.textAlign = 'center'
        k.textBaseline = 'middle'
        k.fillText(city + ' · ' + desc, cx, iy0 + 30, iw - 6)
        k.restore()
      }

      const drawCurtain = (s) => {
        strokePoly([[340, 13], [522, 13]], false, SP * 1.4)
        const rings = [346, 502, 510, 518]
        for (let i = 0; i < rings.length; i++) fillStrokeOval(rings[i], 13, 2.2, 2.2, FP)

        const dx = s * 58
        k.beginPath()
        k.moveTo(498, 15)
        k.lineTo(518, 15)
        k.bezierCurveTo(518, 82, 518 - dx * 0.22, 136, 518 - dx * 0.55, 185)
        k.quadraticCurveTo(509 - dx * 0.8, 189, 498 - dx, 186)
        k.bezierCurveTo(498 - dx * 0.4, 136, 498, 82, 498, 15)
        k.closePath()
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fill()
        k.lineWidth = SP
        k.strokeStyle = C.ink
        k.stroke()

        k.lineWidth = FP
        k.beginPath()
        k.moveTo(504, 16)
        k.bezierCurveTo(504, 82, 504 - dx * 0.3, 136, 504 - dx * 0.85, 186)
        k.moveTo(511, 16)
        k.bezierCurveTo(511, 82, 511 - dx * 0.26, 136, 511 - dx * 0.7, 187)
        k.stroke()
      }

      // 精修左墙复古撕页大挂历：主体静止挂墙（文字锐利零闪烁），右下撕页纸角随微风大幅度自然掀动并带弧形折角阴影
      const drawCalendar = (a, wind) => {
        const nowObj = new Date()
        const monthText = (this.properties.calMonthLabel || ((nowObj.getMonth() + 1) + '月')) + (this.properties.dateWeek ? ' · ' + this.properties.dateWeek : '')
        const dayText = this.properties.calDay || String(this._todayDay || nowObj.getDate()).padStart(2, '0')
        const dow = nowObj.getDay()
        const wkChars = ['日', '一', '二', '三', '四', '五', '六']
        // 基础翘角 12px，随微风与阵风明显掀动至 24px（肉眼清晰可见纸角翻起又轻落）
        const breeze = 0.5 + 0.5 * Math.sin(W_ANG * u * 1.5 - 0.6)
        const curl = clamp(12 + breeze * 4.5 + Math.abs(a) * 18 + wind * 14, 11, 25)

        k.save()
        k.translate(70, 22)
        // 双挂绳
        strokePoly([[0, 0], [-15, 13]], false, FP * 1.2)
        strokePoly([[0, 0], [15, 13]], false, FP * 1.2)
        // 底部厚纸叠层
        fillStrokePoly([[-33, 17], [37, 17], [37, 112], [-33, 112]], FP * 1.2)
        fillStrokePoly([[-35, 15], [35, 15], [35, 109], [-35, 109]], FP * 1.2)

        // 主日历页（右下明显掀起的弧形折角，露出底层下一页纸面）
        const cxCut = 37 - curl
        const cyCut = 106 - curl * 0.92
        fillStrokePoly([[-37, 13], [37, 13], [37, cyCut], [cxCut, 106], [-37, 106]], SP)

        // 掀起纸角下方的底层微影（固定暗影色，避免夜间发白）
        k.save()
        k.globalAlpha = GA * (isDarkRoom ? 0.32 : 0.14)
        polyPath(k, [[cxCut, 106], [37, cyCut], [37, 106]], true)
        k.fillStyle = css(INK_DARK)
        k.fill()
        k.restore()

        // 顶部朱砂红栏
        fillStrokePoly([[-37, 13], [37, 13], [37, 32], [-37, 32]], SP * 0.9, C.red)
        // 两个金属装订孔
        fillStrokeOval(-18, 18.5, 1.8, 1.8, FP)
        fillStrokeOval(18, 18.5, 1.8, 1.8, FP)
        // 撕页压痕虚线
        k.save()
        k.setLineDash([2, 2])
        strokePoly([[-34, 35], [34, 35]], false, FP, 0.45)
        k.restore()

        // 顶部月·周白字
        k.fillStyle = C.paper
        k.font = '700 10px sans-serif'
        k.textAlign = 'center'
        k.textBaseline = 'middle'
        k.fillText(monthText, 0, 24.5, 66)

        // 中部大号日期数字
        k.fillStyle = C.ink
        k.font = '700 32px Georgia, serif'
        k.fillText(dayText, 0, 56)

        // 细分隔线
        strokePoly([[-28, 74], [28, 74]], false, FP, 0.35)

        // 下部星期排布条（当日朱砂圆点高亮）
        k.font = '600 7px sans-serif'
        for (let i = 0; i < 7; i++) {
          const wx = -27 + i * 9
          if (i === dow) {
            k.beginPath()
            k.arc(wx, 82.5, 4.4, 0, TAU)
            k.fillStyle = C.red
            k.fill()
            k.fillStyle = C.paper
          } else {
            k.fillStyle = C.ink
            k.globalAlpha = GA * 0.58
          }
          k.fillText(wkChars[i], wx, 83)
          k.globalAlpha = GA
        }

        // 底部迷你月历小点阵（避开右下掀角处避免穿帮）
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 7; c++) {
            const dx = -28 + c * 9
            const dy = 91 + r * 5
            if (dx > cxCut - 4 && dy > cyCut - 2) continue
            const isCur = r === 0 && c === dow
            k.globalAlpha = GA * (isCur ? 0.95 : 0.28)
            k.fillStyle = isCur ? C.red : C.ink
            k.fillRect(dx, dy, isCur ? 3.2 : 2.2, isCur ? 3.2 : 2.2)
          }
        }
        k.globalAlpha = GA

        // 翻起的纸角背面（带柔和弧线卷边 + 淡茶纸背晕染，压在点阵之上更立体）
        const tipX = cxCut + curl * 0.22
        const tipY = cyCut - curl * 0.08
        k.beginPath()
        k.moveTo(cxCut, 106)
        k.quadraticCurveTo(cxCut + curl * 0.08, cyCut + curl * 0.35, tipX, tipY)
        k.quadraticCurveTo(cxCut + curl * 0.58, cyCut + curl * 0.06, 37, cyCut)
        k.closePath()
        k.fillStyle = C.paper
        k.fill()
        k.globalAlpha = GA * 0.12
        k.fillStyle = C.tea
        k.fill()
        k.globalAlpha = GA
        k.lineWidth = FP * 1.35
        k.strokeStyle = C.ink
        k.stroke()

        k.restore()
        fillStrokeOval(70, 22, 2, 2, FP)
      }

      // 方案 4（1:1 精细复刻版）：四层外扩手账纸片（雏菊邮票花笺 / 活页撕口牛皮笺 / 圆形邮戳票根 / 波浪星纹明信片）+ 真实金属回形针 + 手撕格纹和纸胶带 + 暖宣纸立体主卡与荧光叠影标题
      const drawWallNote = (wind) => {
        const cx = 234
        const cy = 84
        const sway = clamp(wind * 2.0, 0, 2.2)

        k.save()

        // 辅助：给任意纸片铺设「暖宣纸做旧边缘水彩晕染」质感（暗色室内自动减淡防止脏灰）
        const washPaperCard = (x, y, w, h, strength) => {
          const factor = isDarkRoom ? 0.35 : 1
          const gr = k.createLinearGradient(x, y, x + w, y + h)
          gr.addColorStop(0, cssA(TEA, 0.02 * strength * factor))
          gr.addColorStop(0.65, cssA(TEA, 0.09 * strength * factor))
          gr.addColorStop(1, cssA(TEA, 0.2 * strength * factor))
          k.fillStyle = gr
          k.fillRect(x, y, w, h)
        }

        // 辅助：纸片统一暗色落影（暗色室内绝不发白）
        const shadowAlpha = isDarkRoom ? 0.32 : 0.085
        const shadowCol = css(INK_DARK)

        // 辅助：绘制真实日式「手撕锯齿边缘 + 半透明经纬交叉格纹（Gingham Plaid）」和纸胶带
        const drawPlaidTape = (tx, ty, w, h, ang, baseRgb, darkRgb) => {
          k.save()
          k.translate(tx, ty)
          k.rotate(ang)
          const hw = w / 2
          const hh = h / 2

          // 锯齿手撕胶带外轮廓
          const traceTape = () => {
            k.beginPath()
            k.moveTo(-hw, -hh)
            k.lineTo(hw, -hh)
            k.lineTo(hw - 1.6, -hh * 0.35)
            k.lineTo(hw + 0.8, hh * 0.15)
            k.lineTo(hw - 1.2, hh * 0.65)
            k.lineTo(hw, hh)
            k.lineTo(-hw, hh)
            k.lineTo(-hw + 1.5, hh * 0.5)
            k.lineTo(-hw - 0.8, 0)
            k.lineTo(-hw + 1.4, -hh * 0.5)
            k.closePath()
          }

          // 胶带柔和底影
          k.save()
          k.translate(0.8, 1.2)
          traceTape()
          k.fillStyle = cssA(INK_DARK, 0.1 * GA)
          k.fill()
          k.restore()

          // 裁剪胶带区域，绘制真实经纬交叉半透明格子纹
          k.save()
          traceTape()
          k.clip()
          k.fillStyle = cssA(baseRgb, 0.42 * GA)
          k.fillRect(-hw - 2, -hh - 2, w + 4, h + 4)
          // 竖条纹
          k.fillStyle = cssA(darkRgb, 0.34 * GA)
          for (let sx = -hw; sx <= hw; sx += 5.4) {
            k.fillRect(sx, -hh - 1, 2.7, h + 2)
          }
          // 横条纹（与竖条纹叠加自然变深，形成真实格纹布/和纸质感）
          k.fillStyle = cssA(darkRgb, 0.32 * GA)
          for (let sy = -hh + 0.5; sy <= hh; sy += 4.6) {
            k.fillRect(-hw - 1, sy, w + 2, 2.2)
          }
          k.restore()

          // 极轻外轮廓收边
          traceTape()
          k.globalAlpha = GA * 0.45
          k.lineWidth = FP * 0.9
          k.strokeStyle = C.ink
          k.stroke()
          k.restore()
        }

        // 辅助：极简手绘空心四芒星
        const drawSpark = (sx, sy, r, col, filled) => {
          k.save()
          k.strokeStyle = col || C.ink
          k.fillStyle = col || C.ink
          k.lineWidth = 0.85
          k.beginPath()
          k.moveTo(sx, sy - r)
          k.quadraticCurveTo(sx + r * 0.2, sy - r * 0.2, sx + r, sy)
          k.quadraticCurveTo(sx + r * 0.2, sy + r * 0.2, sx, sy + r)
          k.quadraticCurveTo(sx - r * 0.2, sy + r * 0.2, sx - r, sy)
          k.quadraticCurveTo(sx - r * 0.2, sy - r * 0.2, sx, sy - r)
          k.closePath()
          if (filled) k.fill()
          else k.stroke()
          k.restore()
        }

        // 辅助：空心五角星（右下角纸片用）
        const drawFiveStar = (sx, sy, r) => {
          k.save()
          k.beginPath()
          for (let i = 0; i < 10; i++) {
            const rad = i % 2 === 0 ? r : r * 0.44
            const ang = -Math.PI / 2 + (i * Math.PI) / 5
            const px = sx + Math.cos(ang) * rad
            const py = sy + Math.sin(ang) * rad
            if (i === 0) k.moveTo(px, py)
            else k.lineTo(px, py)
          }
          k.closePath()
          k.lineWidth = 0.85
          k.strokeStyle = C.ink
          k.stroke()
          k.restore()
        }

        // ── 底层纸片 ①：左上方复古雏菊 + 齿孔邮票信笺（微倾 -11°，大方露出左与上缘） ──
        k.save()
        k.translate(cx - 56, cy - 26)
        k.rotate(-0.19)
        const p1w = 68
        const p1h = 62
        // 阴影
        k.globalAlpha = GA * shadowAlpha
        k.fillStyle = shadowCol
        k.fillRect(-p1w / 2 + 2, -p1h / 2 + 2.5, p1w, p1h)
        k.globalAlpha = GA
        // 纸面 + 做旧暖茶水彩晕染
        fillStrokePoly([[-p1w / 2, -p1h / 2], [p1w / 2, -p1h / 2], [p1w / 2, p1h / 2], [-p1w / 2, p1h / 2]], FP * 1.3)
        washPaperCard(-p1w / 2, -p1h / 2, p1w, p1h, 1.15)
        // 左侧完整手绘多瓣雏菊（8 瓣花 + 花芯 + 弯茎 + 双叶）
        const fx = -19
        const fy = -11
        k.strokeStyle = C.ink
        k.lineWidth = 0.85
        k.beginPath()
        k.moveTo(fx, fy + 4)
        k.quadraticCurveTo(fx - 3, fy + 16, fx + 1, fy + 28)
        k.stroke()
        // 两片小叶子
        k.beginPath()
        k.moveTo(fx - 1, fy + 15)
        k.quadraticCurveTo(fx - 9, fy + 10, fx - 10, fy + 16)
        k.quadraticCurveTo(fx - 6, fy + 19, fx - 1, fy + 15)
        k.moveTo(fx - 1, fy + 19)
        k.quadraticCurveTo(fx + 6, fy + 14, fx + 7, fy + 20)
        k.quadraticCurveTo(fx + 3, fy + 22, fx - 1, fy + 19)
        k.fillStyle = C.paper
        k.fill()
        k.stroke()
        // 8 片雏菊花瓣
        for (let p = 0; p < 8; p++) {
          const ang = (p * Math.PI) / 4
          k.save()
          k.translate(fx + Math.cos(ang) * 5.2, fy + Math.sin(ang) * 5.2)
          k.rotate(ang)
          fillStrokeOval(0, 0, 3.2, 1.5, FP * 0.9)
          k.restore()
        }
        fillStrokeOval(fx, fy, 2.5, 2.5, FP, C.tea)
        // 右上方精致齿孔复古邮票（四周真实半圆锯齿白边 + 内画框 + 复古小图）
        const stX = 4
        const stY = -25
        const stW = 24
        const stH = 26
        k.fillStyle = C.paper
        k.fillRect(stX, stY, stW, stH)
        k.save()
        k.setLineDash([1.6, 1.6])
        k.lineWidth = 1.0
        k.strokeStyle = C.ink
        k.strokeRect(stX, stY, stW, stH)
        k.restore()
        k.globalAlpha = GA * 0.24
        k.fillStyle = C.tea
        k.fillRect(stX + 3, stY + 3, stW - 6, stH - 6)
        k.globalAlpha = GA * 0.55
        k.strokeStyle = C.ink
        k.lineWidth = FP
        k.strokeRect(stX + 3, stY + 3, stW - 6, stH - 6)
        // 邮票内微型小山与日轮剪影
        k.beginPath()
        k.moveTo(stX + 4, stY + stH - 5)
        k.lineTo(stX + 10, stY + 13)
        k.lineTo(stX + 15, stY + 18)
        k.lineTo(stX + 20, stY + 14)
        k.lineTo(stX + stW - 4, stY + stH - 5)
        k.stroke()
        fillStrokeOval(stX + 16, stY + 8, 2.1, 2.1, FP * 0.8, C.red)
        k.globalAlpha = GA
        k.restore()

        // ── 底层纸片 ②：右上方活页撕口牛皮便签（微倾 +7°，清晰露出活页半圆凹口与横格） ──
        k.save()
        k.translate(cx + 50, cy - 26)
        k.rotate(0.12)
        const p2w = 62
        const p2h = 54
        // 带左侧 3 个真实活页撕纸半圆缺口的轮廓
        const traceBinder = (ox, oy) => {
          const lx = -p2w / 2 + ox
          const rx = p2w / 2 + ox
          const ty = -p2h / 2 + oy
          const by = p2h / 2 + oy
          k.beginPath()
          k.moveTo(lx, ty)
          k.lineTo(rx, ty)
          k.lineTo(rx, by)
          k.lineTo(lx, by)
          // 左侧三个活页半圆凹口（从下往上）
          k.lineTo(lx, ty + 39)
          k.arc(lx, ty + 36, 3, Math.PI / 2, -Math.PI / 2, true)
          k.lineTo(lx, ty + 25)
          k.arc(lx, ty + 22, 3, Math.PI / 2, -Math.PI / 2, true)
          k.lineTo(lx, ty + 11)
          k.arc(lx, ty + 8, 3, Math.PI / 2, -Math.PI / 2, true)
          k.closePath()
        }
        k.save()
        k.globalAlpha = GA * shadowAlpha
        traceBinder(2, 2.5)
        k.fillStyle = shadowCol
        k.fill()
        k.restore()

        k.save()
        traceBinder(0, 0)
        k.fillStyle = C.paper
        k.fill()
        k.clip()
        washPaperCard(-p2w / 2, -p2h / 2, p2w, p2h, 1.3)
        // 淡淡笔记本横线
        for (let ly = -16; ly <= 16; ly += 8) {
          strokePoly([[-20, ly], [25, ly]], false, FP, 0.28)
        }
        k.restore()
        traceBinder(0, 0)
        k.lineWidth = FP * 1.3
        k.strokeStyle = C.ink
        k.stroke()
        k.restore()

        // ── 底层纸片 ③：左下方复古双环邮戳票根（微倾 -8°，清晰露出邮戳） ──
        k.save()
        k.translate(cx - 46, cy + 36)
        k.rotate(-0.14)
        const p3w = 56
        const p3h = 40
        k.globalAlpha = GA * shadowAlpha
        k.fillStyle = shadowCol
        k.fillRect(-p3w / 2 + 2, -p3h / 2 + 2.5, p3w, p3h)
        k.globalAlpha = GA
        fillStrokePoly([[-p3w / 2, -p3h / 2], [p3w / 2, -p3h / 2], [p3w / 2, p3h / 2], [-p3w / 2, p3h / 2]], FP * 1.25)
        washPaperCard(-p3w / 2, -p3h / 2, p3w, p3h, 1.2)
        // 复古双环邮戳（带内部横线与小字模拟）
        k.save()
        k.globalAlpha = GA * 0.48
        k.strokeStyle = C.ink
        k.lineWidth = 0.85
        k.beginPath()
        k.arc(-6, 5, 11, 0, TAU)
        k.stroke()
        k.beginPath()
        k.arc(-6, 5, 7.6, 0, TAU)
        k.stroke()
        strokePoly([[-13, 3.5], [1, 3.5]], false, FP, 0.5)
        strokePoly([[-12, 6.8], [0, 6.8]], false, FP, 0.5)
        // 右侧 3 道邮戳波浪线
        for (let w = 0; w < 3; w++) {
          const wy = 1 + w * 4
          k.beginPath()
          k.moveTo(7, wy)
          k.quadraticCurveTo(12, wy - 2, 16, wy)
          k.quadraticCurveTo(20, wy + 2, 24, wy)
          k.stroke()
        }
        k.restore()
        k.restore()

        // ── 底层纸片 ④：右下方波浪邮纹 + 五角星明信片（微倾 +5°，随微风轻动） ──
        k.save()
        k.translate(cx + 50, cy + 32)
        k.rotate(0.09 + sway * 0.004)
        const p4w = 66
        const p4h = 52
        k.globalAlpha = GA * shadowAlpha
        k.fillStyle = shadowCol
        k.fillRect(-p4w / 2 + 2, -p4h / 2 + 2.5, p4w, p4h)
        k.globalAlpha = GA
        fillStrokePoly([[-p4w / 2, -p4h / 2], [p4w / 2, -p4h / 2], [p4w / 2, p4h / 2], [-p4w / 2, p4h / 2]], FP * 1.25)
        washPaperCard(-p4w / 2, -p4h / 2, p4w, p4h, 1.1)
        // 右上角 4 道波浪邮戳水波纹
        k.save()
        k.globalAlpha = GA * 0.42
        k.strokeStyle = C.ink
        k.lineWidth = 0.8
        for (let w = 0; w < 4; w++) {
          const wy = -17 + w * 4.5
          k.beginPath()
          k.moveTo(4, wy)
          k.quadraticCurveTo(12, wy - 2.5, 19, wy)
          k.quadraticCurveTo(25, wy + 2.5, 30, wy)
          k.stroke()
        }
        // 底部两道信笺横线 + 右下角空心五角星 + 小圆点
        strokePoly([[-24, 13], [12, 13]], false, FP, 0.35)
        strokePoly([[-24, 19], [6, 19]], false, FP, 0.35)
        drawFiveStar(20, 15, 4.5)
        k.fillStyle = C.ink
        k.beginPath()
        k.arc(10, 18, 1.1, 0, TAU)
        k.fill()
        k.restore()
        k.restore()

        // ── 前景主角卡片（微倾 -4°，126 × 82，暖宣纸立体纸感 + 金属回形针 + 跨纸手撕格纹胶带） ──
        k.save()
        k.translate(cx, cy + 2)
        k.rotate(-0.07)
        const mw = 126
        const mh = 82
        const mx0 = -mw / 2
        const my0 = -mh / 2

        // 多层柔和叠纸投影（固定深暗影，暗色室内绝不发白）
        k.save()
        k.globalAlpha = GA * (isDarkRoom ? 0.24 : 0.07)
        k.fillStyle = shadowCol
        k.fillRect(mx0 + 4.5, my0 + 6, mw, mh)
        k.globalAlpha = GA * (isDarkRoom ? 0.36 : 0.11)
        k.fillRect(mx0 + 2, my0 + 3, mw, mh)
        k.restore()

        // 主卡有机微弧宣纸轮廓（告别死板几何矩形）
        const traceMain = () => {
          k.beginPath()
          k.moveTo(mx0 + 1, my0 + 0.5)
          k.quadraticCurveTo(0, my0 - 0.8, mx0 + mw - 0.5, my0 + 0.5)
          k.quadraticCurveTo(mx0 + mw + 0.8, 0, mx0 + mw - 0.5, my0 + mh - 0.5)
          k.quadraticCurveTo(0, my0 + mh + 0.8, mx0 + 0.5, my0 + mh - 0.5)
          k.quadraticCurveTo(mx0 - 0.8, 0, mx0 + 1, my0 + 0.5)
          k.closePath()
        }

        // 宣纸底色 + 细腻左上清亮→右下暖润水彩纸感 + 极细手工纸纤维微点
        k.save()
        traceMain()
        k.fillStyle = C.paper
        k.fill()
        k.clip()
        washPaperCard(mx0, my0, mw, mh, 0.55)
        // 右下角极柔和暖茶纸韵晕染
        const cornerGlow = k.createRadialGradient(mx0 + mw - 10, my0 + mh - 8, 2, mx0 + mw - 10, my0 + mh - 8, 46)
        cornerGlow.addColorStop(0, cssA(TEA, 0.12 * GA))
        cornerGlow.addColorStop(1, cssA(TEA, 0))
        k.fillStyle = cornerGlow
        k.fillRect(mx0, my0, mw, mh)
        // 极细宣纸手工纸纤维小点
        k.fillStyle = C.tea
        k.globalAlpha = GA * 0.16
        const pts = [[14, 18], [108, 24], [24, 68], [96, 62], [62, 12]]
        for (let i = 0; i < pts.length; i++) {
          k.beginPath()
          k.arc(mx0 + pts[i][0], my0 + pts[i][1], 0.85, 0, TAU)
          k.fill()
        }
        k.restore()

        // 主卡柔和手绘钢笔边线
        traceMain()
        k.globalAlpha = GA * 0.86
        k.lineWidth = SP * 0.9
        k.strokeStyle = C.ink
        k.stroke()
        k.globalAlpha = GA

        // 主卡右上角昼夜小点缀（白天极简朱砂小星 / 夜间明亮蛾眉月+微光）
        k.save()
        const ix = mx0 + mw - 22
        const iy = my0 + 16
        if (P.night > 0.55) {
          const mg = k.createRadialGradient(ix, iy, 1, ix, iy, 10)
          mg.addColorStop(0, cssA(MOON_COL, 0.32 * GA))
          mg.addColorStop(1, cssA(MOON_COL, 0))
          k.fillStyle = mg
          k.beginPath()
          k.arc(ix, iy, 10, 0, TAU)
          k.fill()
          k.fillStyle = css(MOON_COL)
          k.globalAlpha = GA * 0.94
          k.beginPath()
          k.arc(ix, iy, 4.2, -Math.PI / 2, Math.PI / 2, false)
          k.ellipse(ix, iy, 2.2, 4.2, 0, Math.PI / 2, -Math.PI / 2, true)
          k.closePath()
          k.fill()
          k.fillStyle = css(BULB_LIT)
          k.beginPath()
          k.arc(ix - 7, iy - 2, 1.1, 0, TAU)
          k.fill()
          k.beginPath()
          k.arc(ix - 5, iy + 3.5, 0.85, 0, TAU)
          k.fill()
        }
        k.restore()

        // ★ 主卡文字高定手账排版：荧光手账笔划叠色 + 立体偏移暖影大楷体 + 双道手绘笔锋下划线
        const greetText = (this.properties.greet || '下午好') + '，'
        const nameText = this.properties.teacherName || '老师'

        // 第一行：半透明暖杏/琥珀荧光手账笔划（Marker 叠色底） + 轻盈副问候
        k.save()
        k.globalAlpha = GA * (isDarkRoom ? 0.3 : 0.25)
        k.fillStyle = isDarkRoom ? css(BULB_LIT) : C.tea
        k.beginPath()
        k.moveTo(-38, -14)
        k.quadraticCurveTo(0, -17, 34, -13)
        k.lineTo(32, -5.5)
        k.quadraticCurveTo(-2, -8.5, -40, -6.5)
        k.closePath()
        k.fill()
        k.restore()

        k.fillStyle = C.ink
        k.globalAlpha = GA * 0.86
        k.font = '700 15px "STKaiti", "KaiTi", "Songti SC", serif'
        k.textAlign = 'center'
        k.textBaseline = 'middle'
        k.fillText(greetText, -2, -16, mw - 28)

        // 第二行主角称呼：双层海报立体叠影大楷体（朱砂暖影底层 + 深墨加粗顶层）
        const nameSize = nameText.length > 5 ? 18.5 : (nameText.length > 3 ? 21.5 : 25.5)
        k.font = '800 ' + nameSize + 'px "STKaiti", "KaiTi", "Songti SC", serif'
        k.textAlign = 'center'
        k.textBaseline = 'middle'
        k.globalAlpha = GA * (isDarkRoom ? 0.42 : 0.24)
        k.fillStyle = C.red
        k.fillText(nameText, 2, 12.5, mw - 24)
        k.globalAlpha = GA
        k.fillStyle = C.ink
        k.fillText(nameText, 0, 11, mw - 24)

        // 名字下方：双道手绘笔锋下划线（暖茶宽笔触 + 朱砂灵动细弧）
        k.save()
        k.globalAlpha = GA * 0.36
        k.strokeStyle = C.tea
        k.lineWidth = 3.0
        k.beginPath()
        k.moveTo(-34, 26.5)
        k.quadraticCurveTo(0, 24, 34, 27)
        k.stroke()
        k.globalAlpha = GA * 0.78
        k.strokeStyle = C.red
        k.lineWidth = 1.25
        k.beginPath()
        k.moveTo(-28, 29.5)
        k.quadraticCurveTo(2, 27, 32, 30)
        k.stroke()
        k.restore()

        // 左上角真实立体金属回形针（先画纸面压痕微影，再画双环金属丝 + 亮面细高光）
        k.save()
        k.translate(mx0 + 18, my0 + 2)
        k.rotate(-0.14)
        // 压痕微影
        k.save()
        k.translate(1.2, 1.5)
        k.strokeStyle = cssA(INK_DARK, 0.16 * GA)
        k.lineWidth = 2.0
        k.beginPath()
        k.moveTo(-3.6, -11); k.lineTo(-3.6, 12); k.arc(0, 12, 3.6, Math.PI, 0, true); k.lineTo(3.6, -9)
        k.stroke()
        k.restore()
        // 金属丝本体
        k.strokeStyle = C.ink
        k.lineWidth = 1.8
        k.globalAlpha = GA * 0.88
        k.beginPath()
        k.moveTo(-3.6, -11)
        k.lineTo(-3.6, 12)
        k.arc(0, 12, 3.6, Math.PI, 0, true)
        k.lineTo(3.6, -9)
        k.arc(0.8, -9, 2.8, 0, Math.PI, true)
        k.lineTo(-2.0, 7)
        k.stroke()
        // 金属高光丝线
        k.strokeStyle = C.paper
        k.lineWidth = 0.65
        k.globalAlpha = GA * 0.65
        k.beginPath()
        k.moveTo(-4.0, -9); k.lineTo(-4.0, 10)
        k.moveTo(3.2, -7); k.lineTo(3.2, 10)
        k.stroke()
        k.restore()

        // 右上角：暖朱红格纹手撕和纸胶带（暗色室内自适应深酒红，浅色傍晚保持明快）
        const t1Base = isDarkRoom ? [146, 72, 58] : [215, 118, 92]
        const t1Dark = isDarkRoom ? [112, 46, 36] : [178, 66, 44]
        drawPlaidTape(mx0 + mw - 10, my0 + 3, 34, 10.5, 0.56, t1Base, t1Dark)
        // 右下角：暖杏橘格纹手撕和纸胶带（暗色室内自适应深琥珀棕）
        const t2Base = isDarkRoom ? [148, 108, 68] : [224, 174, 118]
        const t2Dark = isDarkRoom ? [114, 76, 42] : [176, 114, 58]
        drawPlaidTape(mx0 + mw - 12, my0 + mh - 2, 30, 9.5, -0.68, t2Base, t2Dark)

        k.restore()

        // 拼贴四周散落的极简手绘空心四芒星与小圆点（严格对齐原图松弛呼吸感）
        k.save()
        k.globalAlpha = GA * (isDarkRoom ? 0.82 : 0.55)
        const starCol = isDarkRoom ? css(BULB_LIT) : C.ink
        drawSpark(cx - 94, cy + 16, 4.8, starCol, false)
        drawSpark(cx + 8, cy - 52, 4.6, starCol, false)
        drawSpark(cx + 88, cy - 12, 4.4, starCol, false)
        drawSpark(cx + 90, cy + 16, 3.4, C.red, false)
        k.fillStyle = starCol
        const dots = [[cx - 88, cy + 28, 1.3], [cx - 8, cy - 48, 1.2], [cx + 82, cy - 26, 1.1]]
        for (let i = 0; i < dots.length; i++) {
          k.beginPath()
          k.arc(dots[i][0], dots[i][1], dots[i][2], 0, TAU)
          k.fill()
        }
        k.restore()

        k.restore()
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
        strokePoly([[0, 198 + DY], [24, 198 + DY]], false, FP, 0.55)
        strokePoly([[32, 198 + DY], [502, 198 + DY]], false, FP, 0.7)
        strokePoly([[510, 198 + DY], [CW, 198 + DY]], false, FP, 0.55)
      }

      // 笔筒置于台灯左侧（x=42），稳立于左桌角
      const drawPencils = () => {
        const p = P3(42, 0, 16)
        const x = p[0]
        const y = p[1]
        strokePoly([[x - 3, y - 18], [x - 9, y - 38]], false, SP)
        strokePoly([[x + 1, y - 18], [x + 3, y - 42]], false, SP)
        strokePoly([[x + 4, y - 18], [x + 12, y - 34]], false, SP)
        fillStrokePoly([[x - 8, y - 20], [x - 7, y], [x + 7, y], [x + 8, y - 20]], SP)
        fillStrokeOval(x, y - 20, 8, 2, FP)
      }

      // 盆栽绿植移至阳光窗台右侧，随微风轻摇，桌面右侧腾给天气木牌
      const drawPlant = (s) => {
        const x = 468
        const y = WIN.y1 + 1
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
        fillStrokeOval(134, 78 + DY, 6, 3.4, FP, css(mc(C.paperArr, BULB_LIT, on)))

        // 可抽拉开关拉绳（垂在灯罩下方，随微风与手势轻摆）
        const cordSway = st.cur * 6
        const cordTopX = 126
        const cordTopY = 80 + DY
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

        // 红色灯罩（整体左移，彻底避开正中宣纸墙贴）
        fillStrokePoly([[116, 50 + DY], [138, 46 + DY], [154, 74 + DY], [114, 82 + DY]], SP, C.red)
        strokePoly([[119, 54 + DY], [140, 50 + DY]], false, FP, 0.8)
        fillStrokeOval(LAMP.head[0], LAMP.head[1], 2.2, 2.2, SP)
      }

      const drawRoom = (full) => {
        k.globalAlpha = GA
        k.fillStyle = C.paper
        k.fillRect(-2, -2, CW + 4, CH + 4)
        // 无边框方案 A：浅色模式（含傍晚/夜间）保持温润暖茶微晕；暗色模式铺极轻深琥珀书房氛围光
        const wash = k.createRadialGradient(270, 152, 24, 270, 156, 265)
        if (!isDarkRoom) {
          wash.addColorStop(0, cssA(TEA, 0.068))
          wash.addColorStop(0.75, cssA(TEA, 0.026))
          wash.addColorStop(1, cssA(TEA, 0))
        } else {
          wash.addColorStop(0, cssA(TEA, 0.09))
          wash.addColorStop(0.72, cssA(TEA, 0.035))
          wash.addColorStop(1, cssA(TEA, 0))
        }
        k.fillStyle = wash
        k.fillRect(0, 0, CW, CH)
        strokePoly([[0, BACK - 30], [344, BACK - 30]], false, FP, 0.45)
        strokePoly([[512, BACK - 30], [CW, BACK - 30]], false, FP, 0.45)
        if (full) drawOutside()
        drawWindowFrame()
        drawCurtain(st.cur)
        drawPlant(st.leaf)
        drawCalendar(st.cal, st.wind)
        drawWallNote(st.wind)
        drawDesk()
        drawPencils()
        drawBook()
        drawCup(st.wind)
        drawWeatherStand()
        drawLamp(st.on, st.pullY)
      }

      k.save()
      k.lineCap = 'round'
      k.lineJoin = 'round'
      useCol(base)
      drawRoom(true)

      // 灯光：恢复原作克制聚焦的 5 层叠画椭圆光圈（聚焦书本与桌面，绝不过大）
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
          k.ellipse(212, 138 + DY, 126 * f, 42 * f, 0, 0, TAU)
          k.clip()
          GA = (c1 - c0) / (1 - c0)
          drawRoom(false)
          k.restore()
        }
        GA = 1
        useCol(base)

        // 灯罩光锥（同步随台灯左移）
        const g = k.createLinearGradient(0, 78 + DY, 0, 156 + DY)
        g.addColorStop(0, cssA(CONE_COL, clamp(0.54 + boost * 0.9, 0, 0.85)))
        g.addColorStop(1, cssA(CONE_COL, 0.06))
        k.globalAlpha = clamp(a * (0.78 + boost * 0.8), 0, 1)
        polyPath(k, [[115, 81 + DY], [154, 74 + DY], [322, 150 + DY], [98, 158 + DY]], true)
        k.fillStyle = g
        k.fill()

        // 灯泡周围暖光晕
        const glowR = 24 + boost * 28
        const gb = k.createRadialGradient(134, 79 + DY, 0, 134, 79 + DY, glowR)
        gb.addColorStop(0, cssA(CONE_COL, clamp(0.76 + boost * 0.8, 0, 0.96)))
        gb.addColorStop(1, cssA(CONE_COL, 0))
        k.globalAlpha = clamp(st.on * Math.max(P.lamp, 0.65), 0, 1)
        k.fillStyle = gb
        k.beginPath()
        k.arc(134, 79 + DY, glowR, 0, TAU)
        k.fill()
        k.globalAlpha = 1
      }
      k.restore()
    },

    onNoteTap() {
      this.triggerEvent('flipseal')
    },

    onWeatherTap() {
      this.triggerEvent('refreshweather')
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
