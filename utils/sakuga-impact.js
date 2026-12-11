// Motion Prompt #1-266 · MIT License (c) 2026 Justin Finkelman · https://github.com/finktheartist/sakuga-vfx
//
// 冲击按钮 / Impact button
// 分类: 界面与网页 / 反馈 / 动漫特效
// 改编自 Sakuga VFX（Justin Finkelman），适配微信小程序 Canvas 2D（无 Path2D / DOM 依赖）与手账主题色令牌。
// 保留参考实现的形状、运动路径、时序、缓动和全部运动参数。

const TAU = Math.PI * 2
const SANS = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Helvetica Neue', Arial, sans-serif"
const SFX_FONT = "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Source Han Sans SC', sans-serif"

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const mix = (a, b, t) => a + (b - a) * t
const out3 = (t) => 1 - Math.pow(1 - t, 3)
const inn3 = (t) => t * t * t
const back = (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2)
const frac = (x) => x - Math.floor(x)
const hash = (i) => frac(Math.sin(i * 12.9898 + 78.233) * 43758.5453)

const rng = (seed) => {
  let i = 0
  return (a, b) => {
    const v = hash(seed * 131.7 + (i++) * 7.31 + 0.5)
    return b === undefined ? (v * 2 - 1) * a : a + (b - a) * v
  }
}

// 弹簧解析解：t 秒时从 from 弹向 to 的位置；刚度 kk、阻尼 d 对应原作 Spring(k, d)
function spring(t, from, to, kk = 300, d = 20) {
  if (t <= 0) return from
  const w0 = Math.sqrt(kk)
  const z = d / (2 * w0)
  if (z >= 1) return to + (from - to) * Math.exp(-w0 * t) * (1 + w0 * t)
  const wd = w0 * Math.sqrt(1 - z * z)
  return to + (from - to) * Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t))
}

function rr(k, x, y, w, h, r) {
  k.beginPath()
  k.moveTo(x + r, y)
  k.arcTo(x + w, y, x + w, y + h, r)
  k.arcTo(x + w, y + h, x, y + h, r)
  k.arcTo(x, y + h, x, y, r)
  k.arcTo(x, y, x + w, y, r)
  k.closePath()
}

// 一团圆（无 Path2D 兼容版）：先描边，再填暗面，亮面错开填充；arcs 加积云内部弧线
function blob(k, P, cs, lw = 1.5, lx = -1, arcs = false) {
  const trace = () => {
    k.beginPath()
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]
      if (c[2] > 0.3) {
        k.moveTo(c[0] + c[2], c[1])
        k.arc(c[0], c[1], c[2], 0, TAU)
      }
    }
  }
  k.save()
  trace()
  k.lineWidth = lw * 2
  k.strokeStyle = P.line
  k.stroke()
  k.restore()

  k.save()
  trace()
  k.clip()
  k.fillStyle = P.shade
  k.fill()
  const r = cs[0] ? cs[0][2] : 8
  k.save()
  k.translate(lx * r * 0.2, -r * 0.26)
  trace()
  k.fillStyle = P.fill
  k.fill()
  k.restore()
  if (arcs) {
    k.strokeStyle = P.line
    k.lineWidth = lw * 0.75
    k.beginPath()
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]
      if (c[2] > 3) {
        k.moveTo(c[0] + Math.cos(-2.7) * c[2], c[1] + Math.sin(-2.7) * c[2])
        k.arc(c[0], c[1], c[2], -2.7, -0.5)
      }
    }
    k.stroke()
  }
  k.restore()
}

// 任意多边形的两色画法（无 Path2D 兼容版）：描边 + 暗面打底 + 亮面错开 off 填
function shape(k, P, traceFn, lw = 1.5, off = 3, fill) {
  const f = fill || P.fill
  k.save()
  traceFn()
  k.lineWidth = lw * 2
  k.strokeStyle = P.line
  k.stroke()
  k.restore()

  k.save()
  traceFn()
  k.clip()
  k.fillStyle = P.shade
  k.fill()
  k.translate(-off * 0.7, -off)
  traceFn()
  k.fillStyle = f
  k.fill()
  k.restore()
}

const _puffCache = Object.create(null)
const _burstCache = Object.create(null)
const _shardCache = Object.create(null)

// 烟团：n 个圆鼓出来（带回弹），一边转一边飘，最后缩没
function puff(k, P, t, x, y, seed, opts = {}) {
  const n = opts.n !== undefined ? opts.n : 5
  const size = opts.size !== undefined ? opts.size : 13
  const vx = opts.vx !== undefined ? opts.vx : 0
  const vy = opts.vy !== undefined ? opts.vy : -18
  const life = opts.life !== undefined ? opts.life : 0.8
  const spread = opts.spread !== undefined ? opts.spread : 1
  const q = t / life
  if (q < 0 || q > 1) return
  const cacheKey = seed + ':' + n + ':' + size.toFixed(2) + ':' + spread
  let lobes = _puffCache[cacheKey]
  if (!lobes) {
    const R = rng(seed)
    lobes = [{ a: 0, d: 0, r: size, ph: 0, sp: 1 }]
    for (let i = 0; i < n; i++) {
      lobes.push({
        a: (i / n) * TAU + R(0.6),
        d: R(0.25, 0.9) * size * spread,
        r: R(0.55, 1) * size,
        ph: R(0, TAU),
        sp: R(0.6, 1.3)
      })
    }
    _puffCache[cacheKey] = lobes
  }
  const grow = back(clamp(t / 0.22))
  const die = 1 - inn3(clamp((q - 0.55) / 0.45))
  const o = out3(q)
  const px = x + vx * o * life
  const py = y + vy * o * life
  const cs = lobes.map((l) => [
    px + Math.cos(l.a + t * 0.9 * l.sp) * l.d * (0.5 + o * 0.9),
    py + Math.sin(l.a + t * 0.9 * l.sp) * l.d * (0.5 + o * 0.9) - o * 5 * l.sp,
    l.r * grow * die * (1 + Math.sin(t * 9 + l.ph) * 0.05)
  ])
  blob(k, P, cs, 1.5, 0.5, true)
}

// 冲击星：强调色冲击针、暗面大星、亮面小星；收尾时星角越变越细直到消失
function burst(k, P, t, x, y, seed, opts = {}) {
  const r = opts.r !== undefined ? opts.r : 44
  const spikes = opts.spikes !== undefined ? opts.spikes : 13
  const life = opts.life !== undefined ? opts.life : 0.34
  const q = t / life
  if (q < 0 || q > 1) return
  const cacheKey = seed + ':' + spikes
  let geom = _burstCache[cacheKey]
  if (!geom) {
    const R = rng(seed)
    const j = []
    const pins = []
    for (let i = 0; i < spikes * 2; i++) j.push(i % 2 ? R(0.34, 0.5) : R(0.75, 1.15))
    const rot = R(0, TAU)
    for (let i = 0; i < 8; i++) pins.push({ a: i / 8 * TAU + R(0.5), l: R(1.25, 1.75), w: R(0.03, 0.055) })
    geom = { j, pins, rot }
    _burstCache[cacheKey] = geom
  }
  const j = geom.j
  const pins = geom.pins
  const rot = geom.rot

  const traceStar = (S, turn, inner) => () => {
    k.beginPath()
    for (let i = 0; i < j.length; i++) {
      const m = j[i]
      const a = rot + turn + (i / j.length) * TAU
      const d = S * (i % 2 ? m * inner : m)
      const px = x + Math.cos(a) * d
      const py = y + Math.sin(a) * d
      if (i === 0) k.moveTo(px, py)
      else k.lineTo(px, py)
    }
    k.closePath()
  }

  const S = r * out3(clamp(q / 0.3))
  const hollow = 1 + inn3(clamp((q - 0.35) / 0.65)) * 1.3
  const r0 = S * 0.6 * Math.min(1.9, hollow)

  k.save()
  k.fillStyle = P.accent
  k.beginPath()
  for (let i = 0; i < pins.length; i++) {
    const pn = pins[i]
    const l = S * pn.l
    if (l <= r0) continue
    k.moveTo(x + Math.cos(pn.a - pn.w) * r0, y + Math.sin(pn.a - pn.w) * r0)
    k.lineTo(x + Math.cos(pn.a) * l, y + Math.sin(pn.a) * l)
    k.lineTo(x + Math.cos(pn.a + pn.w) * r0, y + Math.sin(pn.a + pn.w) * r0)
  }
  k.fill()
  k.restore()

  const traceBig = traceStar(S * 1.16, 0.19, hollow)
  k.save()
  traceBig()
  k.fillStyle = P.shade
  k.fill()
  k.strokeStyle = P.line
  k.lineWidth = 1.2
  k.stroke()
  k.restore()

  shape(k, P, traceStar(S * 0.84, 0, hollow), 1.4, 3)
}

// 晶片：细长多边形，翻着飞出去再落下
function shards(k, P, t, x, y, seed, opts = {}) {
  const n = opts.n !== undefined ? opts.n : 7
  const speed = opts.speed !== undefined ? opts.speed : 190
  const size = opts.size !== undefined ? opts.size : 5
  const life = opts.life !== undefined ? opts.life : 0.75
  const dir = opts.dir !== undefined ? opts.dir : -Math.PI / 2
  const arc = opts.arc !== undefined ? opts.arc : Math.PI
  const grav = opts.grav !== undefined ? opts.grav : 420
  const cacheKey = seed + ':' + n + ':' + speed + ':' + size + ':' + life + ':' + dir.toFixed(3) + ':' + arc.toFixed(3)
  let items = _shardCache[cacheKey]
  if (!items) {
    const R = rng(seed)
    const basePts = [[-1.4, 0.1], [-0.6, -0.7], [1.2, -0.45], [1.5, 0.15], [0.4, 0.75]]
    items = []
    for (let i = 0; i < n; i++) {
      const a = dir + R(arc / 2)
      const v = speed * R(0.5, 1.15)
      const s = size * R(0.6, 1.4)
      const spin = R(7)
      const li = life * R(0.7, 1)
      const pts = basePts.map((pt) => [pt[0] * R(0.8, 1.2), pt[1] * R(0.8, 1.2)])
      items.push({ a, v, s, spin, li, pts })
    }
    _shardCache[cacheKey] = items
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const a = it.a
    const v = it.v
    const s = it.s
    const spin = it.spin
    const li = it.li
    const pts = it.pts
    const q = t / li
    if (q < 0 || q > 1) continue
    const px = x + Math.cos(a) * v * t
    const py = y + Math.sin(a) * v * t + grav * t * t
    const sc = s * (1 - inn3(clamp((q - 0.6) / 0.4)))
    if (sc <= 0.1) continue
    k.save()
    k.translate(px, py)
    k.rotate(spin * t + a)
    const tracePoly = () => {
      k.beginPath()
      for (let m = 0; m < pts.length; m++) {
        if (m === 0) k.moveTo(pts[m][0] * sc, pts[m][1] * sc)
        else k.lineTo(pts[m][0] * sc, pts[m][1] * sc)
      }
      k.closePath()
    }
    shape(k, P, tracePoly, 1.1, sc * 0.45)
    if (sc > 2.5) {
      k.strokeStyle = P.line
      k.lineWidth = 0.9
      k.beginPath()
      k.moveTo(pts[1][0] * sc, pts[1][1] * sc)
      k.lineTo(pts[4][0] * sc, pts[4][1] * sc)
      k.stroke()
    }
    k.restore()
  }
}

// 指示楔：几根尖朝目标的强调色小楔，冲出去再收掉
function ticks(k, P, t, x, y, opts = {}) {
  const n = opts.n !== undefined ? opts.n : 3
  const r = opts.r !== undefined ? opts.r : 16
  const len = opts.len !== undefined ? opts.len : 9
  const dir = opts.dir !== undefined ? opts.dir : -0.9
  const life = opts.life !== undefined ? opts.life : 0.4
  const fan = opts.fan !== undefined ? opts.fan : 0.42
  const q = t / life
  if (q < 0 || q > 1) return
  const a = out3(clamp(q / 0.5))
  const b = inn3(clamp((q - 0.4) / 0.6))
  k.save()
  k.fillStyle = P.accent
  k.beginPath()
  for (let i = 0; i < n; i++) {
    const an = dir + (i - (n - 1) / 2) * fan
    const r0 = r + len * b * 1.25
    const r1 = r + len * a * 1.25
    const hw = 0.07 + 2.2 / (r1 + 8)
    if (r1 - r0 < 0.6) continue
    k.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0)
    k.lineTo(x + Math.cos(an - hw) * r1, y + Math.sin(an - hw) * r1)
    k.lineTo(x + Math.cos(an + hw) * r1, y + Math.sin(an + hw) * r1)
  }
  k.fill()
  k.restore()
}

// 烟圈：疙疙瘩瘩的扁圈，一边飘走一边缩小
function donut(k, P, t, x, y, seed, opts = {}) {
  const r = opts.r !== undefined ? opts.r : 20
  const vx = opts.vx !== undefined ? opts.vx : 30
  const vy = opts.vy !== undefined ? opts.vy : -50
  const life = opts.life !== undefined ? opts.life : 1
  const tilt = opts.tilt !== undefined ? opts.tilt : -0.25
  const q = t / life
  if (q < 0 || q > 1) return
  const ph = hash(seed + 0.37) * TAU
  const s = back(clamp(t / 0.22)) * (1 - inn3(clamp((q - 0.6) / 0.4)))
  if (s < 0.03) return
  const px = x + vx * out3(q) * life
  const py = y + vy * out3(q) * life
  const hole = 0.42 + 0.22 * q
  const ct = Math.cos(tilt)
  const st = Math.sin(tilt)

  const traceRing = () => {
    k.beginPath()
    const rings = [[1, 0.09], [hole, 0.05]]
    for (let ri = 0; ri < rings.length; ri++) {
      const m = rings[ri][0]
      const bump = rings[ri][1]
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * TAU
        const d = r * s * m * (1 + bump * Math.sin(a * 9 + ph + t * 2))
        const ex = Math.cos(a) * d
        const ey = Math.sin(a) * d * 0.52
        const rx = px + ex * ct - ey * st
        const ry = py + ex * st + ey * ct
        if (i === 0) k.moveTo(rx, ry)
        else k.lineTo(rx, ry)
      }
      k.closePath()
    }
  }

  k.save()
  traceRing()
  k.lineWidth = 3
  k.strokeStyle = P.line
  k.stroke()
  k.restore()

  k.save()
  traceRing()
  k.clip('evenodd')
  k.fillStyle = P.shade
  k.fill('evenodd')
  k.translate(r * 0.06, -r * 0.2)
  traceRing()
  k.fillStyle = P.fill
  k.fill('evenodd')
  k.restore()
}

// 颤动弧：刚停住的东西旁边那两道小弧
function wob(k, P, t, x, y, opts = {}) {
  const dir = opts.dir !== undefined ? opts.dir : 1
  const r = opts.r !== undefined ? opts.r : 16
  const life = opts.life !== undefined ? opts.life : 0.45
  const q = t / life
  if (q < 0 || q > 1) return
  const lw = 2.2 * (1 - q)
  if (lw < 0.2) return
  const c = dir > 0 ? 0 : Math.PI
  k.save()
  k.strokeStyle = P.line
  k.lineWidth = lw
  k.lineCap = 'round'
  k.beginPath()
  const ds = [0, 7]
  for (let i = 0; i < ds.length; i++) {
    const q2 = r + ds[i] + out3(q) * 8
    const cx = x - dir * r
    k.moveTo(cx + Math.cos(c - 0.45) * q2, y + Math.sin(c - 0.45) * q2)
    k.arc(cx, y, q2, c - 0.45, c + 0.45)
  }
  k.stroke()
  k.restore()
}

// 闪光：四角星张开再合上
function kira(k, P, t, x, y, opts = {}) {
  const r = opts.r !== undefined ? opts.r : 9
  const life = opts.life !== undefined ? opts.life : 0.6
  const q = t / life
  if (q < 0 || q > 1) return
  const s = r * Math.pow(Math.sin(q * Math.PI), 0.6)
  const c = s * 0.16
  k.save()
  k.translate(x, y)
  k.rotate(Math.sin(t * 3) * 0.2)
  k.beginPath()
  k.moveTo(0, -s)
  k.quadraticCurveTo(c, -c, s * 0.7, 0)
  k.quadraticCurveTo(c, c, 0, s)
  k.quadraticCurveTo(-c, c, -s * 0.7, 0)
  k.quadraticCurveTo(-c, -c, 0, -s)
  k.closePath()
  k.fillStyle = P.fill
  k.fill()
  k.strokeStyle = P.accent
  k.lineWidth = 2
  k.stroke()
  k.restore()
}

// 拟声字：「砰！」落地大一号弹回（弹簧 0.2→1，刚度 520、阻尼 17），停留轻抖，尾段 14% 缩没
function sfx(k, P, t, text, x, y, opts = {}) {
  const width = opts.width !== undefined ? opts.width : 110
  const rot = opts.rot !== undefined ? opts.rot : -0.12
  const life = opts.life !== undefined ? opts.life : 1.05
  const col = opts.col || P.ink
  const edge = opts.edge || P.fill
  const q = t / life
  if (q < 0 || q > 1) return
  const sc = spring(t, 0.2, 1, 520, 17) * (1 - inn3(clamp((q - 0.86) / 0.14)))
  if (sc <= 0.01) return
  k.save()
  k.font = '900 100px ' + SFX_FONT
  const mw = k.measureText(text).width || 100
  const fs = (100 * width) / mw
  k.translate(x + Math.sin(t * 31) * 0.8, y + Math.cos(t * 27) * 0.8)
  k.rotate(rot + Math.sin(t * 6) * 0.03)
  k.scale(sc, sc)
  k.font = 'italic 900 ' + fs.toFixed(1) + 'px ' + SFX_FONT
  k.textAlign = 'center'
  k.textBaseline = 'middle'
  k.lineJoin = 'round'
  k.strokeStyle = edge
  k.lineWidth = fs * 0.16
  k.strokeText(text, 0, 0)
  k.fillStyle = col
  k.fillText(text, 0, 0)
  k.restore()
}

// 复古手账潮玩风冲击按钮：保留 150×46 px、粗边 3.2 px、圆角 15 px、右 6 下 7 实心投影与全部运动参数
// 融合手账主题渐变漆面、内虚线缝边、立体果冻高光、底部厚边与绝对居中对勾
function skButton(k, P, x, y, w, h, opts = {}) {
  const sx = opts.sx !== undefined ? opts.sx : 1
  const sy = opts.sy !== undefined ? opts.sy : 1
  const tilt = opts.tilt !== undefined ? opts.tilt : 0
  const inv = !!opts.inv
  const label = opts.label || '拆开扭蛋'
  const ok = opts.ok !== undefined ? opts.ok : 0
  const alpha = opts.alpha !== undefined ? opts.alpha : 1
  if (alpha <= 0.01) return

  k.save()
  k.globalAlpha = clamp(alpha, 0, 1)
  k.translate(x, y)
  k.rotate(tilt)
  k.scale(sx, sy)

  // 1. 实心硬投影（右 6 px，下 7 px）
  if (!inv) {
    k.fillStyle = P.btnShadow || P.shade
    rr(k, -w / 2 + 6, -h / 2 + 7, w, h, 15)
    k.fill()
  }

  // 2. 按钮主体填充（常态：主题色立体烤漆渐变；反色帧：高对比爆闪反色）
  if (inv) {
    k.fillStyle = P.invBg || P.fill
  } else if (P.btnBgTop && P.btnBgBot) {
    const grad = k.createLinearGradient(0, -h / 2, 0, h / 2)
    grad.addColorStop(0, P.btnBgTop)
    grad.addColorStop(1, P.btnBgBot)
    k.fillStyle = grad
  } else {
    k.fillStyle = P.btnBg || P.fill
  }
  rr(k, -w / 2, -h / 2, w, h, 15)
  k.fill()

  // 3. 按钮内部立体细节（裁切在圆角按钮内）
  if (!inv) {
    k.save()
    rr(k, -w / 2, -h / 2, w, h, 15)
    k.clip()

    // 底部 5.5px 立体按键厚边压暗
    if (P.btnLip) {
      k.fillStyle = P.btnLip
      k.fillRect(-w / 2, h / 2 - 5.5, w, 6)
    }

    // 顶部果冻烤漆双高光（主高光条 + 右侧高光圆点）
    if (P.hi) {
      k.fillStyle = P.hi
      k.globalAlpha = clamp(alpha, 0, 1) * 0.52
      rr(k, -w / 2 + 12, -h / 2 + 4, w - 38, 4.5, 2.25)
      k.fill()
      k.beginPath()
      k.arc(w / 2 - 17, -h / 2 + 6.2, 2.3, 0, TAU)
      k.fill()
    }

    // 手账内虚线缝边（与扭蛋机/签卡形成家族质感）
    k.globalAlpha = clamp(alpha, 0, 1) * 0.42
    k.strokeStyle = P.btnDash || P.fill
    k.lineWidth = 1.2
    if (typeof k.setLineDash === 'function') k.setLineDash([4, 3.5])
    rr(k, -w / 2 + 4.5, -h / 2 + 4.5, w - 9, h - 9, 11)
    k.stroke()
    if (typeof k.setLineDash === 'function') k.setLineDash([])

    k.restore()
  }

  // 4. 3.2 px 粗墨线外框
  rr(k, -w / 2, -h / 2, w, h, 15)
  k.strokeStyle = P.ink
  k.lineWidth = 3.2
  k.stroke()

  // 5. 左侧手账星芒 + 文字 + 右侧对勾（整体严格水平 & 垂直居中）
  const okv = clamp(ok, 0, 1.35)
  const okShown = okv > 0.01
  const textCol = inv ? (P.invText || P.ink) : (P.btnText || P.ink)
  const decoCol = inv ? (P.accent || P.ink) : (P.btnDeco || P.accent)

  k.font = '800 16.5px ' + SANS
  k.textAlign = 'center'
  k.textBaseline = 'middle'
  const tw = k.measureText(label).width

  const starW = 11
  const starGap = 6
  const checkGap = 7
  const checkW = 15
  const okFactor = okShown ? Math.min(1, okv) : 0
  const totalW = starW + starGap + tw + (okShown ? (checkGap + checkW) * okFactor : 0)
  const startX = -totalW / 2

  // 左侧精致四角星芒
  const starX = startX + starW / 2
  k.save()
  k.translate(starX, -0.5)
  k.fillStyle = decoCol
  k.beginPath()
  k.moveTo(0, -5.5)
  k.quadraticCurveTo(1.2, -1.2, 5.2, 0)
  k.quadraticCurveTo(1.2, 1.2, 0, 5.5)
  k.quadraticCurveTo(-1.2, 1.2, -5.2, 0)
  k.quadraticCurveTo(-1.2, -1.2, 0, -5.5)
  k.closePath()
  k.fill()
  k.restore()

  // 居中按钮文字（微偏移 -0.5 消除小程序字体基线偏下）
  const textX = startX + starW + starGap + tw / 2
  k.fillStyle = textCol
  k.fillText(label, textX, 0)

  // 对勾：紧随文字右侧并严格垂直居中
  if (okShown) {
    const cx = startX + starW + starGap + tw + checkGap * okFactor + (checkW / 2) * okFactor
    k.save()
    k.translate(cx, 0)
    k.scale(okv, okv)
    k.beginPath()
    k.moveTo(-6, 0.5)
    k.lineTo(-1.5, 5)
    k.lineTo(6.5, -5)
    k.strokeStyle = inv ? P.ink : (P.checkCol || P.accent)
    k.lineWidth = 3.8
    k.lineCap = 'round'
    k.lineJoin = 'round'
    k.stroke()
    k.restore()
  }
  k.restore()
}

/**
 * 渲染一帧完整的「冲击按钮（Impact button）」#1-266
 *
 * state:
 *   - mode: 'idle' | 'pressing' | 'released'
 *   - pressAge: 按下经过的秒数（mode === 'pressing'）
 *   - pressDur: 按下持续的总秒数（用于控制上方 3 根粉楔的 life = pressDur + 0.12）
 *   - relAge: 松手经过的秒数（mode === 'released'）
 *   - okDelay: 松手后多久弹出对勾
 *   - fadeStart / fadeDur: 松手后按钮本体平滑淡出的起止秒数
 *   - label: 按钮文字（默认 '拆开扭蛋'）
 *   - sfxText: 拟声字（默认 '砰！'）
 *   - bx, by: 按钮中心坐标
 */
function renderImpactButton(k, P, state) {
  const BX = state.bx
  const BY = state.by
  const BW = 150
  const BH = 46
  const mode = state.mode || 'idle'
  const pressAge = state.pressAge || 0
  const pressDur = state.pressDur || 0.32
  const relAge = state.relAge || 0
  const okDelay = state.okDelay !== undefined ? state.okDelay : 0.22
  const okOut = state.okOut !== undefined ? state.okOut : 2.2
  const fadeStart = state.fadeStart !== undefined ? state.fadeStart : 0.34
  const fadeDur = state.fadeDur !== undefined ? state.fadeDur : 0.24
  const label = state.label || '拆开扭蛋'
  const sfxText = state.sfxText || '砰！'

  let s = 1
  let pop = 1
  let tilt = 0
  let inv = false
  let ok = 0
  let btnAlpha = 1

  if (mode === 'pressing') {
    s = spring(pressAge, 1, 0.78)
  } else if (mode === 'released') {
    if (relAge < 0.2) {
      s = spring(relAge, 0.6, 1)
    } else {
      s = spring(relAge - 0.2, 1.22, 1)
    }
    pop = spring(relAge, 1.24, 1)
    tilt = spring(relAge, -5 * Math.PI / 180, 0)
    inv = relAge >= 0 && relAge < 0.19
    if (relAge >= okDelay) {
      ok = relAge < okOut
        ? spring(relAge - okDelay, 0, 1)
        : spring(relAge - okOut, 1, 0)
    }
    if (relAge > fadeStart) {
      const fq = clamp((relAge - fadeStart) / fadeDur, 0, 1)
      btnAlpha = 1 - out3(fq)
      pop *= mix(1, 0.9, out3(fq))
    }
  }

  const sx = pop * (1 + (1 - s) * 0.6)
  const sy = pop * s

  // 背后冲击星（半径 88 px，17 尖角，0.48s 展开）
  if (mode === 'released') {
    burst(k, P, relAge, BX, BY, 11, { r: 88, spikes: 17, life: 0.48 })
  }

  // 按钮本体（支持平滑淡出，不硬切）
  if (btnAlpha > 0.01) {
    skButton(k, P, BX, BY, BW, BH, { sx, sy, tilt, inv, label, ok, alpha: btnAlpha })
  }

  // 按住时上方 3 根粉楔指着按钮
  const tickAge = mode === 'pressing' ? pressAge : (mode === 'released' ? pressDur + relAge : -1)
  if (tickAge >= 0) {
    ticks(k, P, tickAge, BX, BY - 26, {
      n: 3,
      r: 6,
      len: 14,
      dir: -Math.PI / 2,
      life: pressDur + 0.12,
      fan: 0.5
    })
  }

  if (mode === 'released') {
    // 四角烟团
    const corners = [[-1, -0.5], [1, -1], [-1, 0.9], [1, 1]]
    for (let i = 0; i < corners.length; i++) {
      const dx = corners[i][0]
      const dy = corners[i][1]
      const R = rng(40 + i)
      puff(k, P, relAge, BX + dx * (BW / 2 + 6), BY + dy * 26, 40 + i, {
        size: R(12, 16),
        n: 5,
        vx: dx * 46,
        vy: dy * 30 - 6,
        life: R(0.75, 1.05)
      })
    }

    // 11 片晶片四散
    shards(k, P, relAge, BX, BY, 21, {
      n: 11,
      speed: 260,
      size: 9,
      life: 0.95,
      arc: TAU,
      grav: 300
    })

    // 上方砸下「砰！」（宽 110 px，0.2 → 1 弹簧）
    sfx(k, P, relAge, sfxText, BX + 8, BY - 72, {
      width: 110,
      rot: -0.12,
      life: 1.05
    })

    // 两侧粉楔
    ticks(k, P, relAge, BX - 96, BY - 62, { dir: -2.4, n: 2, r: 4, len: 22, life: 0.45 })
    ticks(k, P, relAge, BX + 110, BY - 52, { dir: -0.7, n: 2, r: 4, len: 22, life: 0.45 })

    // 松手 0.2s 后：两侧颤动弧、3 个烟圈往右上飘、底下各落 2 片晶片
    const t2 = relAge - 0.2
    if (t2 >= 0) {
      wob(k, P, t2, BX - BW / 2 - 8, BY, { dir: -1 })
      wob(k, P, t2, BX + BW / 2 + 8, BY, { dir: 1 })
      donut(k, P, t2, BX + 6, BY - 44, 31, { r: 30, vx: 22, vy: -52, life: 1.25 })
      donut(k, P, t2 - 0.09, BX + 54, BY - 50, 32, { r: 18, vx: 34, vy: -40, life: 1.1 })
      donut(k, P, t2 - 0.17, BX + 86, BY - 46, 33, { r: 10, vx: 40, vy: -30, life: 0.95 })
      shards(k, P, t2, BX - 30, BY + 30, 51, { n: 2, speed: 20, size: 6, dir: Math.PI / 2, arc: 1, grav: 380 })
      shards(k, P, t2, BX + 34, BY + 30, 52, { n: 2, speed: 20, size: 6, dir: Math.PI / 2, arc: 1, grav: 380 })
    }

    // 对勾出现时的闪光和小楔
    const tOk = relAge - okDelay
    if (tOk >= 0 && btnAlpha > 0.15) {
      kira(k, P, tOk, BX + BW / 2 - 18, BY, { r: 15, life: 1 })
      ticks(k, P, tOk, BX + BW / 2 - 4, BY - 12, { dir: -0.8, n: 2, r: 6, len: 12 })
    }
  }
}

module.exports = {
  TAU,
  spring,
  renderImpactButton,
  burst,
  puff,
  shards,
  sfx,
  donut,
  kira,
  ticks
}
