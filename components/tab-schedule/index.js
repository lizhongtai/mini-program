const sk = require('../../utils/sk')
const tabNav = require('../../utils/tab-nav')
const haptic = require('../../utils/haptic')
const badge = require('../../utils/badge')
const aiIntent = require('../../utils/ai-intent')
const A = require('../../utils/adapter')
const { schedule, course: courseApi, student } = require('../../utils/api')
const { getRole } = require('../../utils/role')

/**
 * 课表 —— 真实数据 + 全部可点：
 *   · 本周课次来自 /api/schedules?from&to（pageSize 100 覆盖一周）
 *   · 日期格 / 节奏柱点击 = 切换查看的那一天
 *   · 「再添一节课」打开排课弹层（课程 / 日期 / 时间 / 地点 / 学员），走 /api/schedules
 *
 * 时间契约：后端存 UTC（doc 44.1），写入必须 toISOString()，
 * 否则落库时间差 8 小时（web 端 toApiDateTime 同口径）。
 */

/** 课次状态 → 时间轴行配色（沿用原型三色语言 + 灰 = 取消类） */
function lessonSkin(st) {
  if (st === 2) return { color: 'var(--red)', bg: 'var(--sk-red-face)', dot: 'var(--red)', sc: 'live' }
  if (st === 1) return { color: 'var(--green)', bg: '', dot: 'var(--green)', sc: 'wait' }
  if (st === 3) return { color: 'var(--blue)', bg: '', dot: 'var(--blue)', sc: 'done' }
  // 取消 / 调课 / 请假：用 --ink3-text 而不是 --ink3。
  // --ink3 是「弱化图形」档（深色下 #676156，压 10px 字只有 ~2.7:1），
  // 印章与时间列都是**文字**，必须用正文档令牌才站得住。
  return { color: 'var(--ink3-text)', bg: '', dot: 'var(--sk-line-strong)', sc: 'void' }
}

function isoDate(d) {
  return A.iso(d)
}

Component({
  options: {
    styleIsolation: 'apply-shared'
  },

  data: {
    topPad: 100,
    veilH: 100,
    bottomPad: 80,
    role: 'student',
    offset: 0,
    activeKey: '',
    rangeText: '',
    dateTop: '',
    dateSub: '',
    monthText: '',
    weekNo: 0,
    days: [],
    bars: [],
    lessons: [],
    dayTitle: '',
    dayRange: '',
    weekSub: '',
    addHint: '',
    expandedId: '',
    nowInsertIdx: -1,
    nowTimeStr: '',
    loading: true,
    loadError: '',
    // 底部便签：本周空档
    freeNote: null,
    // 排课弹层
    addOn: false,
    courses: [],
    courseIdx: -1,
    date: '',
    time: '18:00',
    endTime: '',
    location: '',
    students: [],
    submitting: false,
    addErr: '',
    weekAnim: '',
    weekSeq: 0,
    dayAnimCls: 'a'
  },

  observers: {
    addOn(v) {
      this.triggerEvent('lockscroll', { locked: !!v })
    }
  },

  lifetimes: {
    attached() {
      if (typeof this.onTabLoad === 'function') this.onTabLoad()
    },
    detached() {
      if (typeof this.onTabUnload === 'function') this.onTabUnload()
    }
  },

  methods: {
    getTabBar() {
      return tabNav.getTabBar()
    },

    goRange() {
      wx.navigateTo({ url: '/pages/schedule-range/schedule-range' })
    },

    onTabLoad() {
      this._alive = true
      this._weekReqSeq = 0
      const m = sk.metrics()
      this.setData({
        topPad: m.topPad,
        veilH: m.topPad,
        bottomPad: m.bottomPad,
        role: getRole() || 'student',
        activeKey: isoDate(new Date())
      })
    },

    onTabHide() {
      clearTimeout(this._weekAnimTimer)
    },

    onTabUnload() {
      this._alive = false
      clearTimeout(this._weekAnimTimer)
    },

    onTabShow() {
      sk.syncTab(this, 1)
      badge.apply(this)   // 角标常驻：从全局共享态回填本页 tab-bar 实例
      const role = getRole() || 'student'
      if (role !== this.data.role) this.setData({ role })
      // AI 待办交接：先翻到它说的那一周；「安排一节课」这类还得把排课弹层打开并预填
      aiIntent.greet('/pages/schedule/schedule', (it) => {
        const jumped = this.landAiWeek(it)
        const opened = this.landAiCreate(it)
        return jumped || opened
      })
      if (!this._aiJumped) this.refreshWeek()
      this._aiJumped = false
    },

    /**
     * 把课表翻到 AI 说的那一天。
     * 只按 yyyy-MM-dd 自己拼本地 Date：交给 new Date(str) 会被当成 UTC 读，
     * 用户说的 28 号有可能被翻到 27 号那一周。
     * @returns {boolean} 真的动了才交给公共层省掉提示
     */
    landAiWeek(it) {
      const key = String(it.from || '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
      const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)))
      if (isNaN(d.getTime())) return false

      this._aiJumped = true
      this.setData(
        { offset: Math.round((A.mondayOf(d) - A.mondayOf(new Date())) / 604800000), activeKey: key },
        () => this.refreshWeek()
      )
      return true
    },

    /**
     * 「安排一节课」的待办不该只把人丢到课表页 —— 这一页本来就有排课弹层，
     * 卡片也带齐了课程 / 学员 / 时间，直接打开并预填，用户只剩点提交。
     * 参数认不出来的部分照实留空：预填错的时间比不填更容易被直接提交出去。
     * @returns {boolean} 这张卡确实是排课才接管
     */
    landAiCreate(it) {
      if (String(it.action || '') !== 'schedule.create') return false
      const p = it.params || {}
      const when = String(p.time || p.schedule || '')
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(it.from || ''))
        ? String(it.from).slice(0, 10)
        : when.slice(0, 10)
      const hm = when.match(/(\d{1,2}):(\d{2})/)
      this._aiForm = {
        course: String(p.course || '').trim(),
        student: String(p.student || p.students || '').trim(),
        location: String(p.location || '').trim(),
        date: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '',
        time: hm ? A.pad(Number(hm[1])) + ':' + hm[2] : ''
      }
      this.addLesson()
      return true
    },

    /**
     * 把 landAiCreate 存的参数灌进已打开的弹层。
     * 必须在 addLesson 的两条返回路径后各调一次：课程列表是异步拉的，
     * 早一步匹配就拿到空数组，预填静默失败、用户看到的还是默认值。
     */
    applyAiForm() {
      const f = this._aiForm
      if (!f) return
      this._aiForm = null
      const patch = {}
      const ci = f.course
        ? this.data.courses.findIndex((c) => c.name && (c.name.indexOf(f.course) >= 0 || f.course.indexOf(c.name) >= 0))
        : -1
      if (ci >= 0) patch.courseIdx = ci
      if (f.date) patch.date = f.date
      if (f.time) patch.time = f.time
      if (f.location) patch.location = f.location
      // 课程或开始时间变了，结束时刻跟着重算；时长只认课程，弹层里没有第二处可改
      const ci2 = patch.courseIdx !== undefined ? patch.courseIdx : this.data.courseIdx
      patch.endTime = endClock(this.data.courses[ci2], patch.time || this.data.time)
      this.setData(patch)

      if (!f.student || !this.data.students.length) return
      const names = f.student.split(/[,，、;；\s]+/).filter(Boolean)
      const selected = []
      const students = this.data.students.map((s) => {
        const sel = names.some((n) => s.name === n || s.name.indexOf(n) >= 0)
        if (sel) selected.push(s.id)
        return Object.assign({}, s, { sel })
      })
      // 一个都没对上就别动勾选：清掉用户原本选中的学员，比少预填一项更糟
      if (selected.length) {
        this.setData({ students })
        this._studentIds = selected
      }
    },

    onTabPullDownRefresh() {
      this.refreshWeek().finally(() => wx.stopPullDownRefresh())
    },

    /* ---------- 周导航（带日历翻页方向动效） ---------- */
    _playWeekAnim(cls) {
      clearTimeout(this._weekAnimTimer)
      const seq = (this.data.weekSeq || 0) + 1
      this.setData({ weekAnim: '', weekSeq: seq }, () => {
        if (!this._alive) return
        this._weekAnimTimer = setTimeout(() => {
          if (!this._alive) return
          this.setData({ weekAnim: cls })
          this._weekAnimTimer = setTimeout(() => {
            if (this._alive) this.setData({ weekAnim: '' })
          }, 420)
        }, 24)
      })
    },

    prevWeek() {
      haptic.light()
      this._playWeekAnim('days--prev')
      const nextCls = this.data.dayAnimCls === 'a' ? 'b' : 'a'
      this.setData({ offset: this.data.offset - 1, expandedId: '', dayAnimCls: nextCls }, () => this.refreshWeek())
    },

    nextWeek() {
      haptic.light()
      this._playWeekAnim('days--next')
      const nextCls = this.data.dayAnimCls === 'a' ? 'b' : 'a'
      this.setData({ offset: this.data.offset + 1, expandedId: '', dayAnimCls: nextCls }, () => this.refreshWeek())
    },

    toToday() {
      haptic.light()
      this._playWeekAnim('days--today')
      const nextCls = this.data.dayAnimCls === 'a' ? 'b' : 'a'
      this.setData({ offset: 0, activeKey: isoDate(new Date()), expandedId: '', dayAnimCls: nextCls }, () => this.refreshWeek())
    },

    /** 一周的起止（Date 对象） */
    weekRange(offset) {
      const monday = A.mondayOf(new Date())
      monday.setDate(monday.getDate() + (offset || 0) * 7)
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59)
      return { from: monday, to: sunday }
    },

    async refreshWeek(localOnly) {
      const reqSeq = ++this._weekReqSeq
      const offset = this.data.offset
      const { from, to } = this.weekRange(offset)
      const fromKey = isoDate(from)
      const toKey = isoDate(to)
      const todayK = isoDate(new Date())

      // 本周里的默认选中日：今天在本周选今天，否则选周一
      let active = this.data.activeKey
      const activeInRange = active >= fromKey && active <= toKey
      if (!activeInRange) active = todayK >= fromKey && todayK <= toKey ? todayK : fromKey

      const useLocal = Boolean(localOnly && this._weekLessons && this._weekRangeKey === (fromKey + ':' + toKey))
      if (!useLocal) this.setData({ loading: true, loadError: '' })
      try {
        let lessons
        if (useLocal) {
          lessons = this._weekLessons
        } else {
          const r = await schedule.list({ page: 1, pageSize: 100, from: from.toISOString(), to: to.toISOString() })
          if (!this._alive || reqSeq !== this._weekReqSeq) return
          const items = (r && r.items) || []
          this._rawWeekItems = items
          lessons = A.toLessons(items)
          this._weekLessons = lessons
          this._weekRangeKey = fromKey + ':' + toKey
        }

        // 按天归组
        const byDay = {}
        lessons.forEach((l) => {
          const k = l.d || ''
          if (!k || k < fromKey || k > toKey) return
          ;(byDay[k] = byDay[k] || []).push(l)
        })

        const counts = []
        const days = sk.weekDays(offset).map((d, i) => {
          const k = isoDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i))
          const c = (byDay[k] || []).length
          counts.push(c)
          return Object.assign({}, d, {
            key: k,
            on: k === active,
            cnt: c ? c + ' 节' : ''
          })
        })

        const maxCnt = Math.max.apply(null, counts.concat([1]))
        const bars = counts.map((v, i) => ({
          key: days[i].key,
          h: v ? Math.round(6 + (v / maxCnt) * 22) : 4,
          zero: !v,
          on: days[i].key === active
        }))

        const dayLessons = (byDay[active] || []).slice().sort((a, b) => (a.s || '').localeCompare(b.s || ''))
        const role = this.data.role
        const rows = dayLessons.map((l, idx) => {
          const skin = lessonSkin(l.st)
          const seal = (l.lb || '').split('')
          // 计算课程时长（分钟）
          let durText = ''
          if (l.s && l.e && l.s.indexOf(':') > 0 && l.e.indexOf(':') > 0) {
            const sp = l.s.split(':')
            const ep = l.e.split(':')
            const mins = (Number(ep[0]) * 60 + Number(ep[1])) - (Number(sp[0]) * 60 + Number(sp[1]))
            if (mins > 0 && mins <= 480) durText = mins + '分钟'
          }
          // 学员圆章头像（老师看学员，学生/家长看任课老师）
          const names = Array.isArray(l.names) ? l.names : []
          const avList = role === 'teacher'
            ? names.slice(0, 3).map((nm) => ({ ch: String(nm || '?').slice(0, 1), name: nm }))
            : (l.t ? [{ ch: String(l.t).slice(0, 1), name: l.t }] : [])
          const whoText = role === 'teacher'
            ? (names.length ? names.slice(0, 2).join('、') + (l.cnt > 2 ? ' 等 ' + l.cnt + ' 人' : ' · ' + (l.cnt || names.length) + ' 人') : (l.cnt ? l.cnt + ' 名学员' : '待排学员'))
            : (l.t ? '任课 · ' + l.t : '任课老师待定')
          // 签到进度条（一格一人，最多 8 格）
          const cnt = Number(l.cnt) || 0
          const signed = Number(l.signed) || 0
          const progCells = cnt ? Math.min(cnt, 8) : 0
          const progW = cnt ? Math.min(100, Math.round((signed / cnt) * 100)) : 0
          const progText = cnt ? '已签 ' + signed + ' / ' + cnt : ''
          const noteText = (l.note || (l.raw && l.raw.remark) || '').trim()

          return {
            id: l.id,
            time: l.s,
            end: l.e,
            durText,
            color: skin.color,
            bg: skin.bg,
            dot: skin.dot,
            seal: seal,
            sealCls: 'stp--' + skin.sc,
            title: l.n || '课程',
            room: l.r || '教室待定',
            avList,
            whoText,
            progCells,
            progW,
            progText,
            noteText,
            delayMs: Math.min(idx, 6) * 55
          }
        })

        const total = lessons.filter((l) => l.st !== 4).length
        const done = lessons.filter((l) => l.st === 3).length

        // 空档便签：找本周没课的第一天
        let freeNote = null
        const freeIdx = counts.findIndex((c) => !c)
        if (freeIdx >= 0) {
          freeNote = {
            t: '周' + '一二三四五六日'[freeIdx] + '空着',
            s: role_freeText(this.data.role)
          }
        } else {
          freeNote = { t: '本周排满 ' + total + ' 节', s: '注意休息，别把嗓子讲哑了' }
        }

        const activeDay = dayLessons.length ? dayLessons[0] : null
        let nowInsertIdx = -1
        let nowTimeStr = ''
        if (active === todayK && rows.length) {
          const now = new Date()
          nowTimeStr = A.pad(now.getHours()) + ':' + A.pad(now.getMinutes())
          nowInsertIdx = rows.findIndex((r) => (r.time || '') > nowTimeStr)
          if (nowInsertIdx < 0) nowInsertIdx = rows.length
        }
        this.setData({
          days,
          bars,
          lessons: rows,
          activeKey: active,
          nowInsertIdx,
          nowTimeStr,
          rangeText: sk.weekRangeText(offset),
          monthText: (from.getMonth() + 1) + '月，',
          weekNo: weekOfYear(from),
          dateTop: from.getFullYear() + '年' + (from.getMonth() + 1) + '月',
          dateSub: sk.weekRangeShort(offset),
          addHint: mdShort(active),
          dayTitle: dayTitleOf(active, activeDay, days),
          dayRange: dayLessons.length
            ? dayLessons[0].s + ' — ' + dayLessons[dayLessons.length - 1].e
            : (active === todayK ? '今天还没有课' : '这天还没排课'),
          weekSub: '这一页排了 ' + total + ' 节课 · ' + done + ' 已上完',
          freeNote,
          loading: false
        })

        this._weekLessons = lessons
      } catch (e) {
        if (!this._alive || reqSeq !== this._weekReqSeq) return
        this.setData({
          loading: false,
          loadError: (e && e.message) || '课表加载失败',
          lessons: [],
          days: sk.weekDays(offset).map((d, i) => Object.assign({}, d, {
            key: isoDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)),
            on: i === 0, cnt: ''
          })),
          bars: [],
          addHint: mdShort(active),
          dayTitle: '没能读到课表',
          dayRange: '',
          freeNote: null
        })
      }
    },

    /** 日期格 / 节奏柱点击 → 同周内直接本地重算零延迟切日 */
    pickDay(e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.activeKey) return
      haptic.light()
      const nextCls = this.data.dayAnimCls === 'a' ? 'b' : 'a'
      this.setData({ activeKey: key, expandedId: '', dayAnimCls: nextCls }, () => this.refreshWeek(true))
    },

    goLessonNote(e) {
      haptic.light()
      wx.navigateTo({ url: '/pages/lesson-note/lesson-note?id=' + (e.currentTarget.dataset.id || '') })
    },

    goLessonLeave(e) {
      haptic.light()
      wx.navigateTo({ url: '/pages/leave-apply/leave-apply?scheduleId=' + (e.currentTarget.dataset.id || '') })
    },

    /* ---------- 排课弹层 ---------- */
    async addLesson() {
      if (this.data.role !== 'teacher') {
        wx.showToast({ title: '排课要老师账号来', icon: 'none' })
        return
      }
      if (this.data.addOn) { this.applyAiForm(); return }
      this.setData({
        addOn: true,
        addErr: '',
        date: this.data.activeKey,
        submitting: false,
        endTime: endClock(this.data.courses[this.data.courseIdx], this.data.time)
      })
      if (this._coursesLoaded) {
        const curC = this.data.courses[this.data.courseIdx]
        if (curC) {
          this._applyCourseStudents(curC)
          this._ensureCourseBoundStudents(curC.id)
        }
        this.applyAiForm()
        return
      }
      try {
        const [cs, ss] = await Promise.all([
          courseApi.options().catch(() => []),
          student.options().catch(() => [])
        ])
        const cArr = Array.isArray(cs) ? cs : ((cs && cs.items) || [])
        const sArr = Array.isArray(ss) ? ss : ((ss && ss.items) || [])
        // 从本周已加载课次中按 courseId 汇总真实学员 ID 与名单，既供卡片头像展示，也供选课后自动勾选绑定学生
        const byCourseStus = {}
        const byCourseStuIds = {}
        const rawScheds = (this._rawWeekItems && this._rawWeekItems.length ? this._rawWeekItems : (this._weekLessons || []))
        ;(Array.isArray(rawScheds) ? rawScheds : []).forEach((it) => {
          const cid = (it.raw && it.raw.courseId) || it.courseId
          if (!cid) return
          if (!byCourseStus[cid]) byCourseStus[cid] = []
          if (!byCourseStuIds[cid]) byCourseStuIds[cid] = []
          const rStus = Array.isArray(it.students) ? it.students : ((it.raw && Array.isArray(it.raw.students)) ? it.raw.students : [])
          rStus.forEach((s) => {
            const sid = s && (s.studentId != null ? s.studentId : s.id)
            const nm = s && (s.realName || s.name)
            if (sid != null && byCourseStuIds[cid].indexOf(String(sid)) < 0) byCourseStuIds[cid].push(String(sid))
            if (nm && byCourseStus[cid].indexOf(nm) < 0) byCourseStus[cid].push(nm)
          })
          const names = Array.isArray(it.names) ? it.names : []
          names.forEach((nm) => { if (nm && byCourseStus[cid].indexOf(nm) < 0) byCourseStus[cid].push(nm) })
        })

        const list = cArr.map((c) => {
          const name = c.courseName || c.name || '课程'
          const dur = Number(c.durationMinutes || c.duration || 60)
          const subject = c.subject || c.courseSubject || c.subjectName || c.categoryName || ''
          const courseType = c.courseTypeName || c.typeName || (c.courseType === 1 ? '一对一' : (c.courseType === 2 ? '班课' : ''))
          const teacherList = Array.isArray(c.teachers) ? c.teachers.map((t) => (typeof t === 'string' ? t : (t && (t.realName || t.name || t.teacherName)))).filter(Boolean) : []
          const teacher = teacherList.length ? teacherList.join('、') : (c.teacherName || c.defaultTeacherName || '')
          const room = c.defaultLocation || c.location || c.classroom || ''
          const rawStus = Array.isArray(c.students) ? c.students
            : (Array.isArray(c.enrolledStudents) ? c.enrolledStudents : [])
          let stuIds = rawStus.map((s) => (s && typeof s === 'object' ? (s.studentId != null ? s.studentId : s.id) : null)).filter((v) => v != null).map(String)
          if (!stuIds.length && Array.isArray(c.studentIds)) stuIds = c.studentIds.filter((v) => v != null).map(String)
          if (!stuIds.length && byCourseStuIds[c.id]) stuIds = byCourseStuIds[c.id].slice()
          let stuNames = rawStus.map((s) => (typeof s === 'string' ? s : (s.realName || s.name || ''))).filter(Boolean)
          if (!stuNames.length && Array.isArray(c.studentNames)) stuNames = c.studentNames.filter(Boolean)
          if (!stuNames.length && byCourseStus[c.id]) stuNames = byCourseStus[c.id].slice()
          const stuCnt = c.studentCount != null ? Number(c.studentCount)
            : (c.enrolledCount != null ? Number(c.enrolledCount) : (stuNames.length || null))
          const avList = stuNames.slice(0, 3).map((nm) => ({ ch: String(nm).slice(0, 1), name: nm }))
          const avMore = Math.max(0, (stuCnt || stuNames.length) - avList.length)
          const desc = (c.description || c.remark || '').trim()
          const metaParts = []
          if (subject) metaParts.push(subject)
          if (courseType) metaParts.push(courseType)
          metaParts.push(dur + '分钟')
          if (room) metaParts.push(room)
          if (teacher) metaParts.push(teacher)
          if (stuCnt != null && stuCnt > 0) metaParts.push(stuCnt + '人班')
          const pickerLabel = name + ' · ' + [subject, dur + '分钟', room].filter(Boolean).join(' · ')
          return {
            id: c.id,
            name,
            ini: String(name).slice(0, 1),
            dur,
            subject,
            courseType,
            teacher,
            room,
            stuCnt,
            stuIds,
            stuNames,
            avList,
            avMore,
            desc,
            metaLine: metaParts.join(' · '),
            label: pickerLabel
          }
        })
        const firstRoom = list[0] && list[0].room ? list[0].room : ''
        const baseStudents = sArr.map((s) => ({ id: s.id, name: s.realName || '学员', sel: false }))
        const bound = this._matchBoundStudents(list[0], baseStudents)
        const patch = {
          courses: list,
          students: bound.students,
          courseIdx: list.length ? 0 : -1,
          endTime: endClock(list[0], this.data.time)
        }
        this._studentIds = bound.selectedIds
        if (!this.data.location && firstRoom) patch.location = firstRoom
        this.setData(patch)
        this._coursesLoaded = true
        if (list[0]) this._ensureCourseBoundStudents(list[0].id)
      } catch (e) {
        this.setData({ addErr: (e && e.message) || '课程与学员加载失败' })
      }
      // 课程是异步拉回来的，预填只能排在它后面，否则匹配到的是空列表
      this.applyAiForm()
    },

    closeAdd() {
      this.setData({ addOn: false })
    },

    noop() {},

    onCourse(e) {
      const idx = Number(e.detail.value)
      this._pickCourseIdx(idx)
    },

    selectCourseCard(e) {
      const idx = Number(e.currentTarget.dataset.idx)
      haptic.light()
      this._pickCourseIdx(idx)
    },

    _matchBoundStudents(course, studentList) {
      const list = Array.isArray(studentList) ? studentList : []
      if (!course || !list.length) {
        return { students: list.map((s) => Object.assign({}, s, { sel: false })), selectedIds: [] }
      }
      const idSet = Array.isArray(course.stuIds) ? course.stuIds.map(String) : []
      const nameSet = Array.isArray(course.stuNames) ? course.stuNames : []
      const selectedIds = []
      const students = list.map((s) => {
        const hitById = idSet.length > 0 && idSet.indexOf(String(s.id)) >= 0
        const hitByName = !hitById && nameSet.length > 0 && nameSet.indexOf(s.name) >= 0
        const sel = !!(hitById || hitByName)
        if (sel) selectedIds.push(s.id)
        return { id: s.id, name: s.name, sel }
      })
      return { students, selectedIds }
    },

    _applyCourseStudents(course) {
      const bound = this._matchBoundStudents(course, this.data.students || [])
      this._studentIds = bound.selectedIds
      this.setData({ students: bound.students })
    },

    _pickCourseIdx(idx) {
      const prev = this.data.courses[this.data.courseIdx]
      const next = this.data.courses[idx]
      if (!next) return
      const bound = this._matchBoundStudents(next, this.data.students || [])
      this._studentIds = bound.selectedIds
      const patch = {
        courseIdx: idx,
        addErr: '',
        endTime: endClock(next, this.data.time),
        students: bound.students
      }
      // 如果教室未手填（或仍是上一门课的默认教室），自动带出新课程默认教室
      const curLoc = (this.data.location || '').trim()
      if ((!curLoc || (prev && curLoc === prev.room)) && next.room) {
        patch.location = next.room
      }
      this.setData(patch)
      this._ensureCourseBoundStudents(next.id)
    },

    /** 异步解析当前课程绑定的真实学员（course.detail -> 本周课次 -> 该课程近期排课 -> 学员在读课程），解析后自动勾选并补齐卡片头像 */
    async _ensureCourseBoundStudents(courseId) {
      if (!courseId) return
      const cid = String(courseId)
      const seq = (this._boundSeq = (this._boundSeq || 0) + 1)
      this._courseBoundCache = this._courseBoundCache || {}

      const applyBound = (info) => {
        if (!this._alive || seq !== this._boundSeq) return
        const courses = this.data.courses || []
        const curIdx = this.data.courseIdx
        const cIdx = courses.findIndex((c) => String(c.id) === cid)
        if (cIdx < 0) return
        const cur = courses[cIdx]
        const stuIds = info.stuIds || []
        const stuNames = info.stuNames || []
        const avList = stuNames.slice(0, 3).map((nm) => ({ ch: String(nm).slice(0, 1), name: nm }))
        const avMore = Math.max(0, Math.max(cur.stuCnt || 0, stuNames.length, stuIds.length) - avList.length)
        const updatedCourse = Object.assign({}, cur, {
          stuIds,
          stuNames,
          stuCnt: cur.stuCnt || stuIds.length || stuNames.length || null,
          avList: avList.length ? avList : cur.avList,
          avMore: avList.length ? avMore : cur.avMore
        })
        const patch = {}
        patch['courses[' + cIdx + ']'] = updatedCourse
        if (cIdx === curIdx && !this._aiForm) {
          const bound = this._matchBoundStudents(updatedCourse, this.data.students || [])
          this._studentIds = bound.selectedIds
          patch.students = bound.students
        }
        this.setData(patch)
      }

      if (this._courseBoundCache[cid]) {
        applyBound(this._courseBoundCache[cid])
        return
      }

      const stuIds = []
      const stuNames = []
      const addStu = (id, name) => {
        if (id != null && id !== '' && stuIds.indexOf(String(id)) < 0) stuIds.push(String(id))
        if (name && stuNames.indexOf(String(name)) < 0) stuNames.push(String(name))
      }
      const extractFromArr = (arr) => {
        if (!Array.isArray(arr)) return
        arr.forEach((s) => {
          if (typeof s === 'string') { addStu(null, s); return }
          if (typeof s === 'number') { addStu(s, ''); return }
          if (s && typeof s === 'object') {
            addStu(s.studentId != null ? s.studentId : s.id, s.realName || s.studentName || s.name || '')
          }
        })
      }

      // 1. 先合并已有课程对象上的学员信息
      const existing = (this.data.courses || []).find((c) => String(c.id) === cid)
      if (existing) {
        ;(existing.stuIds || []).forEach((id) => addStu(id, ''))
        ;(existing.stuNames || []).forEach((nm) => addStu(null, nm))
      }

      // 2. 查课程详情 /api/courses/:id
      if (!stuIds.length && courseApi && typeof courseApi.detail === 'function') {
        try {
          const d = await courseApi.detail(courseId)
          if (d) {
            extractFromArr(d.students || d.enrolledStudents || d.courseStudents || d.studentList)
            if (Array.isArray(d.studentIds)) d.studentIds.forEach((id) => addStu(id, ''))
          }
        } catch (e) {}
      }

      // 3. 若课程详情未返回学员，再查该课程最近排课记录
      if (!stuIds.length && schedule && typeof schedule.list === 'function') {
        try {
          const r = await schedule.list({ page: 1, pageSize: 5, courseId })
          const items = Array.isArray(r) ? r : ((r && r.items) || [])
          items.forEach((it) => {
            extractFromArr(it.students)
            if (Array.isArray(it.studentIds)) it.studentIds.forEach((id) => addStu(id, ''))
          })
        } catch (e) {}
      }

      // 4. 终极兜底：通过学员在读课程反查（/api/students/:id/courses，最多查 20 位并发）
      if (!stuIds.length && student && typeof student.courses === 'function') {
        const allStus = (this.data.students || []).slice(0, 20)
        try {
          const resList = await Promise.all(allStus.map((s) => student.courses(s.id).catch(() => [])))
          resList.forEach((cs, idx) => {
            const arr = Array.isArray(cs) ? cs : ((cs && cs.items) || [])
            const enrolled = arr.some((c) => String(c.courseId != null ? c.courseId : c.id) === cid)
            if (enrolled) addStu(allStus[idx].id, allStus[idx].name)
          })
        } catch (e) {}
      }

      // 若只拿到了 stuIds，从全量学生表补齐姓名以便渲染小头像
      if (stuIds.length && !stuNames.length) {
        ;(this.data.students || []).forEach((s) => {
          if (stuIds.indexOf(String(s.id)) >= 0) addStu(s.id, s.name)
        })
      }

      const info = { stuIds, stuNames }
      this._courseBoundCache[cid] = info
      applyBound(info)
    },

    onDate(e) {
      this.setData({ date: e.detail.value, addErr: '' })
    },

    onTime(e) {
      const time = e.detail.value
      this.setData({ time, addErr: '', endTime: endClock(this.data.courses[this.data.courseIdx], time) })
    },

    onLocation(e) {
      this.setData({ location: e.detail.value })
    },

    toggleStudent(e) {
      haptic.light()
      const id = e.currentTarget.dataset.id
      const selected = []
      const students = this.data.students.map((s) => {
        const sel = s.id === id ? !s.sel : s.sel
        if (sel) selected.push(s.id)
        return { id: s.id, name: s.name, sel }
      })
      this.setData({ students, addErr: '' })
      this._studentIds = selected
    },

    async submitAdd() {
      if (this.data.submitting) return
      const d = this.data
      const c = d.courses[d.courseIdx]
      if (!c) {
        this.setData({ addErr: '还没有课程，先到管理端建一门' })
        return
      }
      if (!d.date) {
        this.setData({ addErr: '选一下上课日期' })
        return
      }
      if (!d.time) {
        this.setData({ addErr: '选一下开始时间' })
        return
      }
      const dp = String(d.date).split('-').map(Number)
      const tp = String(d.time).split(':').map(Number)
      const start = new Date(dp[0], (dp[1] || 1) - 1, dp[2] || 1, tp[0] || 0, tp[1] || 0, 0)
      if (isNaN(start.getTime())) {
        this.setData({ addErr: '日期或时间格式有误' })
        return
      }
      this.setData({ submitting: true, addErr: '' })
      const dur = c.dur || 60
      const end = new Date(start.getTime() + dur * 60000)
      try {
        await schedule.create({
          courseId: c.id,
          studentIds: this._studentIds || [],
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          location: (d.location || '').trim()
        })
        const resetStudents = (this.data.students || []).map((s) => Object.assign({}, s, { sel: false }))
        this.setData({ addOn: false, submitting: false, location: '', students: resetStudents })
        this._studentIds = []
        haptic.medium()
        wx.showToast({ title: '已排课', icon: 'none' })
        this.refreshWeek()
      } catch (e) {
        haptic.heavy()
        this.setData({ submitting: false, addErr: (e && e.message) || '排课失败' })
      }
    },

    goLesson(e) {
      haptic.light()
      wx.navigateTo({ url: '/pages/lesson-detail/lesson-detail?id=' + (e.currentTarget.dataset.id || '') })
    }
  }
})

/** 周数（与原型一致的计算） */
function weekOfYear(d) {
  const date = d || new Date()
  const start = new Date(date.getFullYear(), 0, 1)
  return Math.ceil(((date - start) / 86400000 + start.getDay() + 1) / 7)
}

/** 开始时刻 + 课程时长 → 结束时刻；跨过零点时前缀「次日」 */
function endClock(course, time) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || '')
  if (!course || !m) return ''
  const end = Number(m[1]) * 60 + Number(m[2]) + (course.dur || 60)
  return (end >= 1440 ? '次日 ' : '') + A.pad(Math.floor((end % 1440) / 60)) + ':' + A.pad(end % 60)
}

/** yyyy-MM-dd → 「10/29」：加课条右侧的「排到 …」，与弹层预填同一天 */
function mdShort(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '')
  return m ? Number(m[2]) + '/' + Number(m[3]) : ''
}

/** 选中日标题：「周六 · 三节连排」/「今天 · 2 节课」 */
function dayTitleOf(key, firstLesson, days) {
  const day = A.toLocal(key + 'T00:00:00')
  const todayK = isoDate(new Date())
  const w = day ? '周' + '日一二三四五六'[day.getDay()] : ''
  if (key === todayK) {
    return '今天' + (firstLesson ? ' · ' + firstLesson.n : ' · 还没有课')
  }
  return w + (firstLesson ? ' · ' + firstLesson.n : ' · 没有排课')
}

function role_freeText(role) {
  if (role === 'teacher') return '正好约个补课，或早点回家'
  if (role === 'parent') return '这天不用接送，安排点别的'
  return '这天没有课，可以玩一会儿'
}
