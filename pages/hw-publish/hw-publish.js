const { getRole } = require('../../utils/role')
const haptic = require('../../utils/haptic')
const { schedule, student, homework } = require('../../utils/api')
const aiIntent = require('../../utils/ai-intent')
const tabNav = require('../../utils/tab-nav')
const A = require('../../utils/adapter')

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function todayStr() {
  const d = new Date()
  return d.getFullYear() + '-' + A.pad(d.getMonth() + 1) + '-' + A.pad(d.getDate())
}

/** 本地日期 + 时间 → Date；解析失败返回 null，别拿 Invalid Date 去比大小 */
function parseDue(date, time) {
  if (!date) return null
  const raw = /^\d{1,2}:\d{2}$/.test(String(time || '')) ? String(time) : '23:59'
  const parts = raw.split(':')
  const t = String(parts[0]).padStart(2, '0') + ':' + String(parts[1]).padStart(2, '0')
  const d = new Date(String(date).replace(/\//g, '-') + 'T' + t + ':00')
  return isNaN(d.getTime()) ? null : d
}

function wordOf(h) {
  if (h < 6) return '凌晨'
  if (h < 12) return '上午'
  if (h < 18) return '下午'
  return '晚上'
}

function dueInfo(date, time) {
  const t = /^\d{1,2}:\d{2}$/.test(String(time || '')) ? String(time) : '23:59'
  const d = parseDue(date, t)
  if (!d) {
    return { has: false, md: '--/--', week: '未设', word: '截止', time: t, tip: '还没选截止时间', late: false }
  }
  const diff = d.getTime() - Date.now()
  const hours = diff / 36e5
  let tip
  if (diff <= 0) tip = '已过截止，换一个时间'
  else if (hours < 1) tip = '不到 1 小时'
  else if (hours < 24) tip = '距截止 ' + Math.floor(hours) + ' 小时'
  else tip = '距截止 ' + Math.floor(hours / 24) + ' 天'
  return {
    has: true,
    md: A.pad(d.getMonth() + 1) + '/' + A.pad(d.getDate()),
    week: WEEK[d.getDay()],
    word: wordOf(d.getHours()),
    time: t,
    tip,
    late: diff <= 0
  }
}

Page({
  data: {
    denied: false,
    loading: true,
    error: '',
    courses: [],
    courseIdx: 0,
    courseName: '',
    title: '',
    req: '',
    date: todayStr(),
    time: '23:59',
    students: [],
    rosterOffIds: [],
    extraIds: [],
    recipients: [],
    rosterSel: 0,
    allOn: true,
    extras: [],
    rosterKnown: true,
    rosterCount: 0,
    rosterText: '',
    rosterHint: '按课次名单',
    total: 0,
    ctaText: '贴上去 · 发给课次名单',
    footHint: '',
    dueMD: '',
    dueWeek: '',
    timeWord: '',
    dueTip: '',
    dueLate: false,
    preview: { tag: '', title: '', titleEmpty: true, meta: '', dots: [], bar: false, frac: '', when: '' },
    submitting: false,
    errText: ''
  },

  onLoad(q) {
    this._alive = true
    this._createdHwId = null
    this._presetCourseId = q && q.courseId ? Number(q.courseId) || 0 : 0
    this._presetScheduleId = q && q.scheduleId ? Number(q.scheduleId) || 0 : 0
    if ((getRole() || 'student') !== 'teacher') {
      this.setData({ loading: false, denied: true })
      return
    }
    this.loadAll()
  },

  onUnload() {
    this._alive = false
    if (this._backTimer) {
      clearTimeout(this._backTimer)
      this._backTimer = null
    }
  },

  onShow() {
    if (this.data.denied) return
    // 对话里已经问过一遍的，别再让用户在表单里敲第二次
    aiIntent.greet('/pages/hw-publish/hw-publish', (it) => this.fillFromAi(it))
  },

  /** 只填后端确实带过来的那几项；对不上号的（「本周五」这类没换算成日期的）一律不猜 */
  fillFromAi(it) {
    const p = it.params || {}
    const patch = {}
    if (p.title) patch.title = p.title
    if (p.content) patch.req = p.content
    const dl = A.toLocal(p.deadline)
    if (dl) {
      patch.date = A.iso(dl)
      // A.hhmm 吃的是后端时间字符串，给它 Date 会被再 toLocal 一次变成 Invalid；这里自己拼
      patch.time = A.pad(dl.getHours()) + ':' + A.pad(dl.getMinutes())
    }

    let touched = false
    if (Object.keys(patch).length) {
      this.sync(patch)
      touched = true
    }
    if (p.course) {
      this._aiCourse = p.course
      if (this.pickAiCourse()) touched = true
    }
    return touched
  },

  /** 课程下拉是异步加载的：认不全就留着，等 loadAll 收尾再试一次 */
  pickAiCourse() {
    const key = this._aiCourse
    const courses = this.data.courses
    if (!key || !courses.length) return false
    const idx = courses.findIndex((c) => {
      const name = String(c.name || '')
      return !!name && (name.indexOf(key) >= 0 || key.indexOf(name) >= 0)
    })
    if (idx < 0) return false
    this._aiCourse = ''
    this.sync({ courseIdx: idx, courseName: courses[idx].label })
    return true
  },

  onPullDownRefresh() {
    if (this.data.denied) { wx.stopPullDownRefresh(); return }
    this.loadAll().finally(() => wx.stopPullDownRefresh())
  },

  async loadAll() {
    this.setData({ loading: true, error: '' })
    try {
      // 课程下拉 = 老师本人课次（含已上过的课；排除已取消）
      const [lessons, options] = await Promise.all([
        schedule.list({ page: 1, pageSize: 100, from: '2020-01-01', to: '2030-01-01' }),
        student.options()
      ])
      if (!this._alive) return
      const arr = Array.isArray(lessons) ? lessons : ((lessons && lessons.items) || [])
      const seen = {}
      const courses = []
      arr.forEach((x) => {
        if (x.status === 4 || !x.id || seen[x.id]) return
        seen[x.id] = 1
        // students 是课次名单：决定「发给谁」和能否发布；旧接口没有时退回 studentCount
        const roster = Array.isArray(x.students) ? x.students : null
        const rosterCount = roster ? roster.length : (typeof x.studentCount === 'number' ? x.studentCount : 0)
        const rosterList = roster
          ? roster.map((s) => ({ id: s.id, name: s.realName || s.name || '学员' }))
          : []
        const avList = rosterList.slice(0, 3).map((s) => ({ ch: String(s.name).slice(0, 1), name: s.name }))
        const avMore = Math.max(0, rosterCount - avList.length)
        const mdStr = A.ymd(x.startTime).slice(5)
        const timeStr = A.hhmm(x.startTime) + '-' + A.hhmm(x.endTime)
        const roomStr = x.location || ''
        courses.push({
          id: x.id,
          courseId: x.courseId,
          name: x.courseName || '课程',
          ini: String(x.courseName || '课').slice(0, 1),
          md: mdStr,
          timeStr,
          room: roomStr,
          avList,
          avMore,
          metaLine: [mdStr + ' ' + timeStr, roomStr, rosterCount ? (rosterCount + ' 位学员') : ''].filter(Boolean).join(' · '),
          label: (x.courseName || '课程') + ' · ' + mdStr + ' ' + timeStr,
          rosterKnown: !!roster,
          roster: rosterList,
          rosterIds: roster ? roster.map((s) => s.id) : [],
          rosterCount,
          rosterText: (roster || typeof x.studentCount === 'number') ? rosterCount + ' 人' : '按名单'
        })
      })
      const opts = Array.isArray(options) ? options : ((options && options.items) || [])

      // 下拉刷新时尽量停在原来那节课上；首次进入时若路由带了 scheduleId/courseId 则预选对应课次
      const keep = this.data.courses[this.data.courseIdx]
      let idx = 0
      if (keep) {
        const hit = courses.findIndex((c) => c.id === keep.id)
        if (hit >= 0) idx = hit
      } else if (this._presetScheduleId) {
        const hit = courses.findIndex((c) => c.id === this._presetScheduleId)
        if (hit >= 0) idx = hit
        this._presetScheduleId = 0
      } else if (this._presetCourseId) {
        const hit = courses.findIndex((c) => Number(c.courseId) === this._presetCourseId)
        if (hit >= 0) idx = hit
        this._presetCourseId = 0
      }

      this.sync({
        courses,
        courseIdx: idx,
        courseName: courses[idx] ? courses[idx].label : '',
        students: opts.map((s) => ({ id: s.id, name: s.realName || '学员' })),
        loading: false
      })
      this.pickAiCourse()   // 课程名可能比这份下拉列表先到，也可能后到：两边都试一次，谁到位谁选上
    } catch (e) {
      this.setData({ loading: false, error: (e && e.message) || '课次与学员加载失败' })
    }
  },

  /**
   * 所有随课程/学员/标题/截止变化的东西都在这里重算：
   * 课次名单 ∪ 补发学员 = 实收人数；预览票根与底部按钮都从这一份派生，避免两处口径漂移
   */
  sync(patch) {
    const d = Object.assign({}, this.data, patch || {})
    const c = d.courses[d.courseIdx] || null
    const rosterKnown = !!(c && c.rosterKnown)
    const rosterCount = c ? (c.rosterCount || 0) : 0

    const rosterSet = {}
    if (c && c.rosterKnown) (c.rosterIds || []).forEach((id) => { rosterSet[String(id)] = 1 })
    const picked = {}
    ;(d.extraIds || []).forEach((id) => { picked[String(id)] = 1 })
    const offSet = {}
    ;(d.rosterOffIds || []).forEach((id) => { offSet[String(id)] = 1 })

    // 本节课全体学员默认全选；取消勾选的记在 rosterOffIds 里，提交时作为排除名单
    const recipients = (c && c.rosterKnown ? (c.roster || []) : []).map((s) => ({
      id: s.id,
      name: s.name,
      sel: !offSet[String(s.id)]
    }))
    const rosterOffIds = recipients.filter((s) => !s.sel).map((s) => s.id)
    const rosterSel = recipients.filter((s) => s.sel).length
    const allOn = recipients.length > 0 && rosterSel === recipients.length

    const extras = (d.students || [])
      .filter((s) => !rosterSet[String(s.id)])
      .map((s) => ({ id: s.id, name: s.name, sel: !!picked[String(s.id)] }))
    const extraIds = extras.filter((s) => s.sel).map((s) => s.id)
    const extraSel = extraIds.length
    const total = rosterKnown ? rosterSel + extraSel : rosterCount + extraSel

    const due = dueInfo(d.date, d.time)
    const title = String(d.title || '').trim()

    let ctaText = '贴上去 · 发给课次名单'
    if (!c) ctaText = '贴上去 · 先选课次'
    else if (rosterKnown && rosterCount === 0) ctaText = '贴上去 · 先加学员'
    else if (total === 0) ctaText = '贴上去 · 至少选一人'
    else if (rosterKnown) ctaText = '贴上去 · 发给 ' + total + ' 人'
    else if (extraSel) ctaText = '贴上去 · 名单内 + 补发 ' + extraSel + ' 人'

    let footHint = '选好课次后，学生 / 家长同步可见'
    if (c) {
      if (rosterKnown && rosterCount === 0) footHint = '这节课名单为空 · 先去课次里加人'
      else if (total === 0) footHint = '至少留一名学员，否则这份作业没人收到'
      else if (rosterKnown) footHint = '贴上去后 ' + total + ' 人收到 · 学生 / 家长同步可见'
      else if (extraSel) footHint = '贴上去后按课次名单 + 补发 ' + extraSel + ' 人 · 学生 / 家长同步可见'
      else footHint = '贴上去后按课次名单发送 · 学生 / 家长同步可见'
    }

    let rosterHint = '按课次名单'
    if (c) {
      if (c.rosterKnown) rosterHint = '本节课 ' + rosterCount + ' 人'
      else if (c.rosterText === '按名单') rosterHint = '按课次名单'
      else rosterHint = '名单约 ' + rosterCount + ' 人'
    }

    const dots = []
    if (total > 0 && total <= 8) {
      for (let i = 0; i < total; i++) dots.push(i)
    }

    const preview = {
      tag: c ? c.name : '未选课次',
      title: title || '还没写标题',
      titleEmpty: !title,
      meta: (total ? total + ' 人' : '按课次名单') + ' · ' +
        (due.has ? due.week + ' ' + due.time + ' 截止' : '未设截止'),
      dots,
      bar: total > 8,
      frac: total ? '0 / ' + total : '',
      when: due.has ? due.md + ' ' + due.time : '未设截止'
    }

    this.setData(Object.assign({}, patch, {
      recipients,
      rosterSel,
      allOn,
      rosterOffIds,
      extras,
      extraIds,
      rosterKnown,
      rosterCount,
      rosterText: c ? (c.rosterText || '') : '',
      rosterHint,
      total,
      ctaText,
      footHint,
      dueMD: due.md,
      dueWeek: due.week,
      timeWord: due.word,
      dueTip: due.tip,
      dueLate: due.late,
      preview
    }))
  },

  onCourse(e) {
    const idx = Number(e.detail.value)
    const c = this.data.courses[idx]
    this.sync({ courseIdx: idx, courseName: c ? c.label : '', rosterOffIds: [], extraIds: [], errText: '' })
  },

  selectCourseCard(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const c = this.data.courses[idx]
    if (!c) return
    haptic.light()
    this.sync({ courseIdx: idx, courseName: c.label, rosterOffIds: [], extraIds: [], errText: '' })
  },

  toggleRecipient(e) {
    const id = e.currentTarget.dataset.id
    const key = String(id)
    const off = this.data.rosterOffIds
    const has = off.some((x) => String(x) === key)
    this.sync({
      rosterOffIds: has ? off.filter((x) => String(x) !== key) : off.concat([id]),
      errText: ''
    })
  },

  toggleAll() {
    // 全选 = 清空排除名单；全不选 = 名单内所有人全部排除
    this.sync({
      rosterOffIds: this.data.allOn ? this.data.recipients.map((s) => s.id) : [],
      errText: ''
    })
  },

  toggleExtra(e) {
    const id = e.currentTarget.dataset.id
    const key = String(id)
    const has = this.data.extraIds.some((x) => String(x) === key)
    const ids = has
      ? this.data.extraIds.filter((x) => String(x) !== key)
      : this.data.extraIds.concat([id])
    this.sync({ extraIds: ids, errText: '' })
  },

  _syncLeaveAlert(dirty) {
    try {
      if (dirty && !this._leaveAlertOn) {
        this._leaveAlertOn = true
        wx.enableAlertBeforeUnload({ message: '作业草稿尚未发布，确定离开吗？' })
      } else if (!dirty && this._leaveAlertOn) {
        this._leaveAlertOn = false
        wx.disableAlertBeforeUnload()
      }
    } catch (e) {}
  },

  onTitle(e) {
    const raw = e.detail.value
    const trimmed = String(raw || '').trim()
    this.setData({
      title: raw,
      errText: '',
      'preview.title': trimmed || '还没写标题',
      'preview.titleEmpty': !trimmed
    })
    if (trimmed) this._syncLeaveAlert(true)
  },
  onReq(e) {
    const val = e.detail.value
    this.setData({ req: val })
    if (val && val.trim()) this._syncLeaveAlert(true)
  },
  onDate(e) { this.sync({ date: e.detail.value, errText: '' }) },
  onTime(e) { this.sync({ time: e.detail.value, errText: '' }) },

  submit() {
    if (this.data.submitting) return
    const d = this.data
    const c = d.courses[d.courseIdx]

    const fail = (msg) => {
      haptic.heavy()
      this.setData({ errText: msg })
      wx.showToast({ title: msg, icon: 'none' })
    }
    if (!c) return fail('还没有可布置的课次，先去排一节课')
    if (c.rosterKnown && c.rosterCount === 0) return fail('这节课还没有学员，先在课次里加人')
    if (d.rosterKnown && d.total === 0) return fail('一个学员都没选，至少留一人（或补发一名）')
    if (!String(d.title || '').trim()) return fail('给作业起个标题吧')
    const due = parseDue(d.date, d.time)
    if (!due) return fail('选一下截止日期')
    if (due.getTime() <= Date.now()) return fail('截止时间已经过了，换一个时间')

    const extraIds = d.extraIds
    this.setData({ submitting: true, errText: '' })
    // 后端契约是 UTC（doc 44.1）：本地时间 → Date → toISOString，
    // 直接拼「YYYY-MM-DDTHH:mm:ss」会被当成 UTC，截止时间会差 8 小时
    const deadline = due.toISOString()
    // 若上次 create 已成功但补发 assign 失败，重试时复用 _createdHwId 避免重复建作业
    const ensureCreated = this._createdHwId
      ? Promise.resolve(this._createdHwId)
      : homework.create({
          title: String(d.title).trim(),
          courseId: c.courseId,
          scheduleId: c.id,
          content: d.req,
          deadline,
          scoreEnabled: true,
          maxScore: 5,
          excludeStudentIds: d.rosterOffIds
        }).then((id) => {
          const hwId = (id && id.id) ? id.id : id
          this._createdHwId = hwId
          return hwId
        })

    ensureCreated.then((hwId) => {
      // 课次名单由后端自动布置，这里只补发名单外的学员（后端按并集去重）
      if (extraIds.length && hwId) return homework.assign(hwId, extraIds, deadline)
      return null
    }).then(() => {
      this._createdHwId = null
      if (!this._alive) return
      this._syncLeaveAlert(false)
      haptic.medium()
      wx.showToast({ title: '已贴到作业墙', icon: 'none' })
      this._backTimer = setTimeout(() => {
        if (this._alive) wx.navigateBack()
      }, 700)
    }).catch((e) => {
      if (!this._alive) return
      this.setData({ submitting: false })
      const baseMsg = (e && e.message) || '发布失败'
      const msg = this._createdHwId ? '作业已创建，但补发学员失败：' + baseMsg + '（点按钮可重试补发）' : baseMsg
      this.setData({ errText: msg })
      wx.showToast({ title: msg, icon: 'none' })
    })
  },

  goHome() {
    tabNav.go('/pages/home/home')
  }
})
