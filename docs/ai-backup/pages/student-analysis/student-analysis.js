const { getRole } = require('../../utils/role')
const { student } = require('../../utils/api')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')

/** 课次状态 → 柱子的颜色与高度：出勤最高，迟到居中，缺勤与请假压低 */
const TREND = {
  1: { cls: 'g', h: 92 },
  2: { cls: 'y', h: 64 },
  3: { cls: 'b', h: 24 },
  4: { cls: 'r', h: 34 }
}

/**
 * 扫描流水线：五步，顺序就是服务端真实的计算顺序（读记录 → 算指标 → 让模型写解读）。
 * 逐条点亮比一句「正在分析…」有用 —— 它告诉老师慢在哪一步，
 * 也让最长那次等待（模型写解读）有个可见的位置。
 */
const SCAN_STEPS = [
  { k: 'read', t: '读取课次与出勤' },
  { k: 'att', t: '统计出勤率' },
  { k: 'hw', t: '核对作业提交' },
  { k: 'hours', t: '计算课时进度' },
  { k: 'ai', t: '生成教学解读' }
]

/** 每一步的停留时长：模型那步最慢，但节奏不宜超过 700ms，否则感觉更慢 */
const SCAN_TICK = 620

/**
 * 把百分比翻成一句判词。
 * 光给 91% 老师还得自己定标准；给「很稳定」才知道该不该找家长。
 */
function verdictOf(rate) {
  if (rate == null) return { t: '暂无数据', c: 'none' }
  if (rate >= 90) return { t: '很稳定', c: 'ok' }
  if (rate >= 75) return { t: '较稳定', c: 'ok' }
  if (rate >= 60) return { t: '需留意', c: 'warn' }
  return { t: '需关注', c: 'bad' }
}

Page({
  data: {
    denied: false,
    id: null,
    loading: true,
    error: '',
    done: false,
    avatarBad: false,
    // 扫描态
    scanSteps: [],
    scanPct: 0,
    scanLabel: '',
    // 结果态动效驱动
    barsReady: false,
    animAtt: 0,
    animHw: 0,
    animHours: 0,
    // 结果态
    verdict: '',
    verdictCls: '',
    scaleOn: 0,
    scaleCls: 'n',
    aiSec: 0,
    // 「当前状态」三格 + 趋势首尾日期
    lastDate: '',
    streak: 0,
    trendStartDate: '',
    trendEndDate: '',
    s: { name: '', initials: '', grade: '', school: '', no: '', active: true, remainingHours: 0 },
    m: {
      attendanceTotal: 0,
      attendanceOnTime: 0,
      attendanceRate: null,
      attendanceLate: 0,
      attendanceAbsent: 0,
      attendanceLeave: 0,
      homeworkTotal: 0,
      homeworkDone: 0,
      homeworkRate: null,
      feedbackCount: 0,
      courseCount: 0,
      courseHoursUsed: 0,
      courseHoursTotal: 0,
      courseHoursRate: null
    },
    courses: [],
    trend: [],
    feedbacks: [],
    ai: { available: false, summary: '', risks: [], actions: [], elapsedMs: 0 }
  },

  onLoad(q) {
    this._alive = true
    this._reqSeq = 0
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    const id = q && q.id ? q.id : null
    if (!id) {
      this.setData({ loading: false, error: '缺少学员 id' })
      return
    }
    this.setData({ id })
    this.load()
  },

  onUnload() {
    this._alive = false
    this.clearTimers()
  },

  clearTimers() {
    this.stopScan()
    if (this._numTimer) {
      clearInterval(this._numTimer)
      this._numTimer = null
    }
    if (this._barTimer) {
      clearTimeout(this._barTimer)
      this._barTimer = null
    }
    if (this._finishTimer) {
      clearTimeout(this._finishTimer)
      this._finishTimer = null
    }
  },

  /* ══════ 扫描动画 ══════ */

  startScan() {
    this.stopScan()
    this.setData({
      scanSteps: SCAN_STEPS.map((s, i) => ({ k: s.k, t: s.t, v: '', state: i === 0 ? 'run' : 'wait' })),
      scanPct: 6,
      scanLabel: '正在' + SCAN_STEPS[0].t + '…'
    })
    let i = 0
    this._scanTimer = setInterval(() => {
      if (!this._alive) {
        this.stopScan()
        return
      }
      i++
      if (i >= SCAN_STEPS.length) {
        this.stopScan()
        return
      }
      this.setData({
        scanSteps: SCAN_STEPS.map((s, k) => ({
          k: s.k,
          t: s.t,
          v: k < i ? '✓' : '',
          state: k < i ? 'done' : k === i ? 'run' : 'wait'
        })),
        // 先爬到 92%，剩下的 8% 留给「真的算完了」那一刻 —— 提前跑满会让人以为卡住
        scanPct: Math.round((i / SCAN_STEPS.length) * 92),
        scanLabel: '正在' + SCAN_STEPS[i].t + '…'
      })
    }, SCAN_TICK)
  },

  stopScan() {
    if (this._scanTimer) {
      clearInterval(this._scanTimer)
      this._scanTimer = null
    }
  },

  finishScan() {
    this.stopScan()
    if (!this._alive) return
    this.setData({
      scanSteps: SCAN_STEPS.map((s) => ({ k: s.k, t: s.t, v: '✓', state: 'done' })),
      scanPct: 100,
      scanLabel: '分析完成，正在展开报告…'
    })
  },

  /* ══════ 结果数字滚动 & 进度生长 ══════ */

  _animateNumbers(att, hw, hours) {
    if (this._numTimer) {
      clearInterval(this._numTimer)
      this._numTimer = null
    }
    if (this._barTimer) {
      clearTimeout(this._barTimer)
      this._barTimer = null
    }

    const tAtt = att == null ? 0 : Number(att) || 0
    const tHw = hw == null ? 0 : Number(hw) || 0
    const tHours = hours == null ? 0 : Number(hours) || 0

    // 稍等 90ms 再点亮十格尺、进度条与出勤脉络柱，确保初始 0% 帧已绘制，产生平滑生长动画
    this._barTimer = setTimeout(() => {
      this._barTimer = null
      if (!this._alive) return
      this.setData({ barsReady: true })
    }, 90)

    const totalFrames = 16
    let frame = 0
    this._numTimer = setInterval(() => {
      if (!this._alive) {
        clearInterval(this._numTimer)
        this._numTimer = null
        return
      }
      frame++
      const progress = Math.min(1, frame / totalFrames)
      const eased = 1 - Math.pow(1 - progress, 3)
      if (frame >= totalFrames) {
        clearInterval(this._numTimer)
        this._numTimer = null
        this.setData({
          animAtt: tAtt,
          animHw: tHw,
          animHours: tHours
        })
        return
      }
      this.setData({
        animAtt: Math.round(tAtt * eased),
        animHw: Math.round(tHw * eased),
        animHours: Math.round(tHours * eased)
      })
    }, 30)
  },

  /* ══════ 取数 ══════ */

  async load() {
    const seq = ++this._reqSeq
    this.clearTimers()
    this.setData({
      loading: true,
      error: '',
      barsReady: false,
      animAtt: 0,
      animHw: 0,
      animHours: 0,
      avatarBad: false
    })
    this.startScan()
    try {
      const d = await student.studentAnalysis(this.data.id)
      if (!this._alive || seq !== this._reqSeq) return

      const stu = d.student || {}
      const metrics = d.metrics || {}
      // 后端按时间**倒序**返回（最新在前）。打卡格是从左往右读时间的，
      // 不翻过来就成了「10-28 → 10-15」的倒放
      const rawTrend = (d.trend || []).slice().reverse()

      // 连续到课：从最新一次往前数，出勤(1) 或 迟到(2) 都算到了
      let streak = 0
      for (let i = rawTrend.length - 1; i >= 0; i--) {
        const st = rawTrend[i].status
        if (st === 1 || st === 2) streak++
        else break
      }
      const lastDate = rawTrend.length ? rawTrend[rawTrend.length - 1].date : ''

      // 柱状脉络最多取近 12 次课，窄屏也舒展不拥挤
      const recentTrend = rawTrend.slice(-12)
      const trend = recentTrend.map((p) => {
        const t = TREND[p.status] || TREND[4]
        return {
          date: p.date,
          label: p.label,
          cls: t.cls,
          h: t.h
        }
      })
      const trendStartDate = recentTrend.length ? recentTrend[0].date : ''
      const trendEndDate = recentTrend.length > 1 ? recentTrend[recentTrend.length - 1].date : ''

      const ai = d.ai || { available: false, summary: '', risks: [], actions: [], elapsedMs: 0 }
      const rate = metrics.attendanceRate === undefined ? null : metrics.attendanceRate
      const hwRate = metrics.homeworkRate === undefined ? null : metrics.homeworkRate
      const hoursRate = metrics.courseHoursRate === undefined ? null : metrics.courseHoursRate
      const vd = verdictOf(rate)

      this.finishScan()
      // 让「五步全亮 + 100%」这一拍看得见（约 260ms）；
      // 再快就成了「闪一下直接跳结果」，五步流水线白做
      await new Promise((r) => {
        this._finishTimer = setTimeout(() => {
          this._finishTimer = null
          r()
        }, 260)
      })
      if (!this._alive || seq !== this._reqSeq) return

      haptic.light()
      this.setData({
        loading: false,
        done: true,
        verdict: vd.t,
        verdictCls: vd.c,
        scaleOn: rate == null ? 0 : Math.max(0, Math.min(10, Math.round(rate / 10))),
        // 量表颜色跟着判词走（≥75 绿 / ≥60 琥珀 / 其余朱红），避免「91% 好成绩配个红条」
        scaleCls: rate == null ? 'n' : rate >= 75 ? 'g' : rate >= 60 ? 'y' : 'r',
        aiSec: ai.elapsedMs ? Math.round(ai.elapsedMs / 100) / 10 : 0,
        lastDate,
        streak,
        trendStartDate,
        trendEndDate,
        s: {
          name: stu.name || '学员',
          initials: (stu.name || '学')[0],
          grade: stu.grade || '',
          school: stu.school || '',
          no: stu.studentNo || '',
          avatar: stu.avatarUrl || '',
          active: stu.active !== false,
          remainingHours: stu.remainingHours || 0
        },
        m: {
          attendanceTotal: metrics.attendanceTotal || 0,
          attendanceOnTime: metrics.attendanceOnTime || 0,
          attendanceRate: rate,
          attendanceLate: metrics.attendanceLate || 0,
          attendanceAbsent: metrics.attendanceAbsent || 0,
          attendanceLeave: metrics.attendanceLeave || 0,
          homeworkTotal: metrics.homeworkTotal || 0,
          homeworkDone: metrics.homeworkDone || 0,
          homeworkRate: hwRate,
          feedbackCount: metrics.feedbackCount || 0,
          courseCount: metrics.courseCount || 0,
          courseHoursUsed: metrics.courseHoursUsed || 0,
          courseHoursTotal: metrics.courseHoursTotal || 0,
          courseHoursRate: hoursRate
        },
        courses: d.courses || [],
        trend,
        feedbacks: d.feedbacks || [],
        ai
      }, () => {
        if (!this._alive || seq !== this._reqSeq) return
        this._animateNumbers(rate, hwRate, hoursRate)
      })
    } catch (e) {
      if (!this._alive || seq !== this._reqSeq) return
      this.clearTimers()
      this.setData({ loading: false, error: (e && e.message) || '分析失败' })
    }
  },

  reload() {
    if (this.data.loading) return
    haptic.light()
    this.load()
  },

  copyReport() {
    const { s, m, verdict, ai } = this.data
    const lines = [`【${s.name || '学员'} · 档案分析报告】`]
    const attText = m.attendanceRate == null ? '暂无' : `${m.attendanceRate}%（${verdict}）`
    const hwText = m.homeworkRate == null ? '暂无' : `${m.homeworkRate}%（完成 ${m.homeworkDone}/${m.homeworkTotal}）`
    const hrText = m.courseHoursRate == null ? '暂无' : `${m.courseHoursRate}%（已用 ${m.courseHoursUsed}/${m.courseHoursTotal} 课时）`
    lines.push(`出勤率：${attText}`)
    lines.push(`作业完成率：${hwText}`)
    lines.push(`课时进度：${hrText}`)

    if (ai && ai.available) {
      if (ai.summary) {
        lines.push('')
        lines.push(`AI 教学解读：${ai.summary}`)
      }
      if (ai.risks && ai.risks.length) {
        lines.push('')
        lines.push('主要风险：')
        ai.risks.forEach((r, idx) => lines.push(`${idx + 1}. ${r}`))
      }
      if (ai.actions && ai.actions.length) {
        lines.push('')
        lines.push('下一步建议：')
        ai.actions.forEach((a, idx) => lines.push(`${idx + 1}. ${a}`))
      }
    }

    haptic.light()
    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => {
        wx.showToast({ title: ai && ai.available ? '已复制解读' : '已复制指标', icon: 'success' })
      },
      fail: () => {
        wx.showToast({ title: '复制失败', icon: 'none' })
      }
    })
  },

  onAvatarError() {
    this.setData({ 's.avatar': '', avatarBad: true })
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
