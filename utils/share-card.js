/**
 * 学员档案分享卡 · canvas 2d 绘制。
 *
 * 为什么单独成模块：这张卡要在两个地方用 —— 档案页跳过来的「分享档案」页，
 * 以及将来可能的批量导出。绘制是纯函数（给定数据就出图），
 * 不该绑在某个 Page 实例上。
 *
 * 颜色一律取 utils/theme.js 的 SHARE_CARD 镜像表：canvas 拿不到 CSS 变量。
 * 卡片固定用亮档 —— 它是一张「印出来的纸」，深色档下也保持米色，
 * 与档案封头在深色档仍保持暖亮面同一处理。
 */
const T = require('./theme')

function paintCard(ctx, W, H, d, att, org, avatarImg, padTop) {
  const C = T.SHARE_CARD
  const KAI = '"KaiTi", "STKaiti", sans-serif'
  const SANS = '-apple-system, "PingFang SC", sans-serif'
  const INK = C.ink
  const INK2 = C.ink2
  const INK3 = C.ink3
  const RED = C.red
  const PAPER = C.paper
  const CARD = C.card
  const X0 = 18
  const X1 = W - 18

  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }
  const dashed = (x1, y1, x2, y2) => {
    ctx.save()
    ctx.setLineDash([3, 3])
    ctx.lineWidth = 1
    ctx.strokeStyle = C.line22
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
    ctx.restore()
  }
  /** 小标签统一从这里出：字重、色、基线一次说死，避免各处 8px/9px 混着写 */
  const tag = (text, x, base, color, size, align, cx) => {
    ctx.fillStyle = color || INK3
    ctx.font = '800 ' + (size || 9.5) + 'px ' + SANS
    ctx.textAlign = align || 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(text, align === 'center' ? cx : x, base)
  }

  // 顶部留一条「卡外」纸边：胶带要**骑**在边框上，上半截必须画在卡外。
  // 不留这条边，胶带只能从画布顶边起笔 → 上半截被画布裁掉，看起来像「贴纸被切了一半」。
  const PAD = padTop || 0
  ctx.clearRect(0, 0, W, H + PAD)
  if (PAD > 0) {
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, W, H + PAD)
  }
  ctx.save()
  ctx.translate(0, PAD)

  // 纸底 + 双层墨线装帧 + 左侧朱红书脊
  ctx.fillStyle = PAPER
  roundRect(0, 0, W, H, 12)
  ctx.fill()

  // 左侧 4px 朱红书脊（手账档案袋风格）
  ctx.save()
  roundRect(0, 0, W, H, 12)
  ctx.clip()
  ctx.fillStyle = RED
  ctx.fillRect(0, 0, 5, H)
  ctx.restore()

  ctx.lineWidth = 2
  ctx.strokeStyle = INK
  roundRect(1, 1, W - 2, H - 2, 11)
  ctx.stroke()

  // 内层细线装帧框
  ctx.save()
  ctx.globalAlpha = 0.22
  ctx.lineWidth = 1
  ctx.strokeStyle = INK
  roundRect(6, 6, W - 12, H - 12, 8)
  ctx.stroke()
  ctx.restore()

  // 顶部胶带：中心落在 y = 1（卡片顶边框 y = 0 上），上半截在卡外 PAD=18 的米纸上，
  // 下半截稳稳压住边框线，绝不掉进卡片内部压住顶行文字。
  ctx.save()
  ctx.translate(W / 2, 1)
  ctx.rotate(-0.04)
  ctx.globalAlpha = 0.72
  ctx.fillStyle = C.tape
  ctx.beginPath()
  ctx.moveTo(-40, -10)
  ctx.lineTo(40, -10)
  ctx.lineTo(40, 10)
  ctx.lineTo(-40, 10)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.setLineDash([3, 2])
  ctx.lineWidth = 1
  ctx.strokeStyle = C.line25
  ctx.beginPath()
  ctx.moveTo(-40, -10)
  ctx.lineTo(-40, 10)
  ctx.moveTo(40, -10)
  ctx.lineTo(40, 10)
  ctx.stroke()
  ctx.restore()

  // ── 顶行：档案标识（年份取本机，不写死）+ 状态章 ──
  const now = new Date()
  tag('学员档案 · ' + now.getFullYear(), X0, 34, C.inkSoft, 10)

  ctx.save()
  ctx.translate(W - 42, 34)
  ctx.rotate(-0.17)
  ctx.strokeStyle = RED
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, 17, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(0, 0, 13, 0, Math.PI * 2)
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.fillStyle = RED
  ctx.font = '12px ' + KAI
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(d.stateText || '在读', 0, 1)
  ctx.restore()

  // ── 头像（照片或首字）：拍立得相框 + 微旋 ──
  ctx.save()
  ctx.translate(22, 52)
  ctx.rotate(-0.035)
  ctx.fillStyle = CARD
  ctx.fillRect(0, 0, 64, 72)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = C.line28
  ctx.strokeRect(0, 0, 64, 72)
  if (avatarImg && avatarImg.width > 0 && avatarImg.height > 0) {
    // aspectFill：按短边铺满后居中裁切
    const bw = 58
    const bh = 56
    const s = Math.max(bw / avatarImg.width, bh / avatarImg.height)
    const dw = avatarImg.width * s
    const dh = avatarImg.height * s
    ctx.save()
    ctx.beginPath()
    ctx.rect(3, 3, bw, bh)
    ctx.clip()
    ctx.drawImage(avatarImg, 3 + (bw - dw) / 2, 3 + (bh - dh) / 2, dw, dh)
    ctx.restore()
  } else {
    ctx.fillStyle = C.tape
    ctx.fillRect(3, 3, 58, 56)
    ctx.fillStyle = INK
    ctx.font = '28px ' + KAI
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(d.initials || '学', 32, 32)
  }
  ctx.restore()

  // 姓名：长名字先降字号再截断，不能顶穿右边框（档案里真有 8 字名字）
  const nameX = 98
  let nameSize = 24
  ctx.font = nameSize + 'px ' + KAI
  let nm = d.name || '学员'
  while (nameSize > 16 && ctx.measureText(nm).width > X1 - nameX) {
    nameSize -= 2
    ctx.font = nameSize + 'px ' + KAI
  }
  while (ctx.measureText(nm).width > X1 - nameX && nm.length > 1) nm = nm.slice(0, -1)
  ctx.fillStyle = C.onPaper
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(nm, nameX, 78)
  let sub = (d.grade || '') + (d.school ? (d.grade ? ' · ' : '') + d.school : '')
  if (sub) {
    ctx.font = '800 10px ' + SANS
    const maxSubW = X1 - nameX
    if (ctx.measureText(sub).width > maxSubW) {
      const chars = Array.from(sub)
      while (chars.length > 1 && ctx.measureText(chars.join('') + '…').width > maxSubW) {
        chars.pop()
      }
      sub = chars.join('') + '…'
    }
    tag(sub, nameX, 96, INK3, 10)
  }

  // 拍立得相框底边在 124 上下（带微旋），第一条规则必须压在它下面，不能穿过它
  let y = 134

  // ── 三格指标（带暖色便签底带，视觉更有分量）──
  const rate = att && att.rate != null ? att.rate + '%' : '—'
  const kpis = [
    [String(d.remaining != null ? d.remaining : 0), '剩余课时'],
    [String((d.courses || []).length), '在读课程'],
    [rate, '近期出勤']
  ]
  ctx.save()
  ctx.fillStyle = CARD
  roundRect(X0, y + 2, X1 - X0, 50, 8)
  ctx.fill()
  ctx.strokeStyle = C.line22
  ctx.lineWidth = 1
  roundRect(X0, y + 2, X1 - X0, 50, 8)
  ctx.stroke()
  ctx.restore()

  const colW = (X1 - X0) / kpis.length
  kpis.forEach((k, i) => {
    const col = X0 + colW * i
    if (i > 0) dashed(col, y + 10, col, y + 44)
    const cx = col + colW / 2
    ctx.fillStyle = INK
    ctx.font = '20px ' + KAI
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(k[0], cx, y + 30)
    tag(k[1], 0, y + 44, INK3, 9.5, 'center', cx)
  })
  y += 60

  // ── 出勤构成：十格出勤刻度尺 + 真实计数徽章 ──
  if (att && att.total) {
    const parts = [
      { t: '出勤 ' + att.onTime, c: C.green },
      { t: '迟到 ' + att.late, c: C.amber },
      { t: '缺勤 ' + att.absent, c: C.red },
      { t: '请假 ' + att.leave, c: C.blue }
    ].filter((p) => Number(p.t.split(' ')[1]) > 0)
    dashed(X0, y, X1, y)
    y += 14
    tag('近 ' + att.total + ' 次出勤表现', X0, y, INK3, 9.5)
    y += 8

    // 十格出勤刻度尺
    const segs = 10
    const gap = 3
    const segW = (X1 - X0 - gap * (segs - 1)) / segs
    const onSegs = att.rate == null ? 0 : Math.max(0, Math.min(10, Math.round(att.rate / 10)))
    const segCol = att.rate == null ? C.line22 : (att.rate >= 75 ? C.green : (att.rate >= 60 ? C.amber : C.red))
    for (let si = 0; si < segs; si++) {
      ctx.fillStyle = si < onSegs ? segCol : C.line22
      roundRect(X0 + si * (segW + gap), y, segW, 6, 2)
      ctx.fill()
    }
    y += 20

    ctx.font = '800 9.5px ' + SANS
    let cx = X0
    parts.forEach((p) => {
      const w = ctx.measureText(p.t).width + 14
      if (cx + w > X1) return
      ctx.strokeStyle = p.c
      ctx.lineWidth = 1.2
      roundRect(cx, y - 11, w, 16, 8)
      ctx.stroke()
      ctx.fillStyle = INK
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(p.t, cx + 7, y)
      cx += w + 6
    })
    y += 14
  }

  // ── 在读课程速览（最多展示前 2 门课 + 细进度条，让分享海报信息更饱满）──
  const topCourses = (d.courses || []).slice(0, 2)
  if (topCourses.length) {
    dashed(X0, y, X1, y)
    y += 14
    tag('在读课程', X0, y, INK3, 9.5)
    y += 15
    topCourses.forEach((c) => {
      ctx.fillStyle = INK
      ctx.font = '700 11px ' + SANS
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      let cn = String(c.name || '课程')
      const maxNameW = X1 - X0 - 70
      if (ctx.measureText(cn).width > maxNameW) {
        const chs = Array.from(cn)
        while (chs.length > 1 && ctx.measureText(chs.join('') + '…').width > maxNameW) chs.pop()
        cn = chs.join('') + '…'
      }
      ctx.fillText(cn, X0, y)
      const remTxt = '剩 ' + (c.rem != null ? c.rem : 0) + ' 课时'
      ctx.textAlign = 'right'
      ctx.fillStyle = c.low ? RED : INK2
      ctx.font = '800 10px ' + SANS
      ctx.fillText(remTxt, X1, y)
      y += 6
      if (c.hasBar) {
        ctx.fillStyle = C.line22
        roundRect(X0, y, X1 - X0, 4, 2)
        ctx.fill()
        ctx.fillStyle = c.low ? RED : C.green
        const fw = Math.max(6, ((X1 - X0) * Math.min(100, c.pct || 0)) / 100)
        roundRect(X0, y, fw, 4, 2)
        ctx.fill()
        y += 14
      } else {
        y += 8
      }
    })
  }

  // ── 学习计划：档案里唯一该给家长看的一段自由文本 ──
  // 上一版取的是 d.note（家长写给老师的排课备注），发回去等于把家长自己的话
  // 当成「老师的话」引用一遍。这里只认 learningGoal，没有就整块不画。
  const goal = d.goal || ''
  if (goal) {
    dashed(X0, y, X1, y)
    y += 14
    tag('学习计划', X0, y, INK3, 9.5)
    y += 18
    ctx.fillStyle = INK2
    ctx.font = '11.5px ' + KAI
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const lines = wrap(ctx, goal, X1 - X0)
    const shown = lines.slice(0, 3)
    if (lines.length > 3) {
      const chars = Array.from(shown[2])
      shown[2] = (chars.length > 1 ? chars.slice(0, -1).join('') : shown[2]) + '…'
    }
    shown.forEach((ln, i) => ctx.fillText(ln, X0, y + i * 19))
    // 按实际画了几行走位，第三行还要留出入 descender 的余量再压下一条规则
    y += (shown.length - 1) * 19 + 12
  }

  // ── 落款：编号章只出现一次（上一版章里一遍、右边又写一遍）──
  dashed(X0, y, X1, y)
  y += 14
  const box = 58
  ctx.fillStyle = CARD
  roundRect(X0, y, box, box, 4)
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = C.line35
  roundRect(X0, y, box, box, 4)
  ctx.stroke()
  // 底部一道齿孔：读起来是「贴上去的票」，不是「图没加载出来的空框」
  ctx.save()
  ctx.setLineDash([2, 2])
  ctx.lineWidth = 1
  ctx.strokeStyle = C.line28
  ctx.beginPath()
  ctx.moveTo(X0 + 8, y + box - 9)
  ctx.lineTo(X0 + box - 8, y + box - 9)
  ctx.stroke()
  ctx.restore()
  tag('档案编号', 0, y + 22, INK3, 9, 'center', X0 + box / 2)
  // 编号按框宽自适应：'STU20260018' 这种 11 位在 58px 的框里会伸到右边的机构名上。
  // 不截断而是缩字号 —— 编号要能跟家长对上号，少一位就没用了。
  const no = d.no || '未编学号'
  let noSize = 11
  ctx.fillStyle = INK
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '700 ' + noSize + 'px ' + SANS
  while (noSize > 7 && ctx.measureText(no).width > box - 8) {
    noSize -= 0.5
    ctx.font = '700 ' + noSize + 'px ' + SANS
  }
  ctx.fillText(no, X0 + box / 2, y + 40)

  const fx = X0 + box + 14
  let fy = y + 16
  if (org) {
    ctx.fillStyle = INK2
    ctx.font = '800 10.5px ' + SANS
    ctx.textAlign = 'left'
    ctx.fillText(String(org).slice(0, 16), fx, fy)
    fy += 16
  }
  const mm = now.getMonth() + 1
  const dd = now.getDate()
  tag(now.getFullYear() + '-' + (mm < 10 ? '0' + mm : mm) + '-' + (dd < 10 ? '0' + dd : dd) + ' 生成', fx, fy, INK3, 9.5)
  fy += 15
  tag('完整档案请在小程序内查看', fx, fy, INK3, 9.5)

  const bottom = Math.max(y + box, fy) + 22
  ctx.restore()
  return bottom + PAD
}

/** 按像素折行：支持换行符与 emoji 代理对 */
function wrap(ctx, text, maxW) {
  const out = []
  const paras = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  paras.forEach((para) => {
    if (!para) {
      out.push('')
      return
    }
    const chars = Array.from(para)
    let line = ''
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]
      const w = ctx.measureText(line + ch).width
      if (w > maxW && line) {
        out.push(line)
        line = ch
      } else {
        line += ch
      }
    }
    if (line) out.push(line)
  })
  return out
}

/**
 * 出勤概览：迟到算到课，请假与未签到(status=0)不计入分母，也不算缺勤。
 */
function sumAttendance(list) {
  const arr = list || []
  let onTime = 0
  let late = 0
  let leave = 0
  let absent = 0
  arr.forEach((it) => {
    const s = Number(it.status)
    if (s === 1) onTime++
    else if (s === 2) late++
    else if (s === 3) leave++
    else if (s === 4) absent++
  })
  const base = onTime + late + absent
  const recorded = base + leave
  return {
    ready: true,
    total: recorded,
    onTime: onTime,
    late: late,
    leave: leave,
    absent: absent,
    rate: base > 0 ? Math.round(((onTime + late) / base) * 100) : null
  }
}

module.exports = { paintCard, sumAttendance }
