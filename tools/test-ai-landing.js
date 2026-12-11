/* AI 待办「去处理」落地 回归测试
 * ────────────────────────────────────────────────────────────
 * 覆盖（对应「点去处理只是跳页面、什么也不干」这条缺陷）：
 *  ① 交接包语义：写一次 / 只有收件页能取 / 读后即清 / 60 秒过期
 *  ② greet 出声规则：页面自己办成了就不再重复弹提示，办不成必须替它说出来
 *  ③ 直达优先：卡片带 ids 时直接打开那一条的详情页，不去列表
 *  ④ 定位：课表翻到 AI 说的那一周那一天
 *  ⑤ 高亮：作业列表点亮 AI 指的那一份（先认 id，退回标题）
 *  ⑥ 预填：布置作业 / 发布通知把对话里已知的内容填进表单
 *  ⑦ 开表单：「安排一节课」要真的弹出排课层并填好课程/时间/学员/地点
 *  ⑧ 配对契约：每个落地页都真的接了货（require + greet 同源）
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')

let fails = 0
function ok(cond, msg) {
  if (cond) console.log('[OK] ' + msg)
  else { console.log('[FAIL] ' + msg); fails++ }
}

/* ═══════ 运行时桩：小程序宿主提供的几个全局 ═══════ */
const nav = { to: [], tab: [] }
const toasts = []
const store = {}
global.wx = {
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = v },
  removeStorageSync: (k) => { delete store[k] },
  getWindowInfo: () => ({ statusBarHeight: 20, windowWidth: 375, windowHeight: 667, safeArea: { bottom: 667 } }),
  getSystemInfoSync: () => ({ statusBarHeight: 20, windowWidth: 375, windowHeight: 667, safeArea: { bottom: 667 } }),
  showToast: (o) => toasts.push(o && o.title),
  switchTab: (o) => nav.tab.push(o.url),
  navigateTo: (o) => nav.to.push(o.url),
  navigateBack: () => {},
  pageScrollTo: () => {},
  setNavigationBarTitle: () => {},
  onHide: () => {},
  onAppShow: () => {},
  request: () => {},
  uploadFile: () => {},
  previewImage: () => {},
  setClipboardData: () => {},
  getStorage: () => {},
  nextTick: (cb) => cb && cb()
}
global.getApp = () => global.__app
global.__app = { globalData: {}, requireAuth: () => true }
let captured = null
global.Page = (opts) => { captured = opts }
global.Component = () => {}
global.wx.getUpdateManager = () => ({ onCheckForUpdate() {}, onUpdateReady() {}, applyUpdate() {} })

/** 把 /pages/x/x 这种路由换成仓库里的 js 路径 */
const routeFile = (route) => route.replace('/pages/', 'pages/') + '.js'

/** 把 Page(options) 实例化成一个可驱动的对象 */
function instantiate(file, overrides) {
  captured = null
  delete require.cache[require.resolve(path.join(ROOT, file))]
  require(path.join(ROOT, file))
  if (!captured) throw new Error(file + ' 没有调用 Page()')
  const p = Object.assign({}, captured, {
    data: JSON.parse(JSON.stringify(captured.data || {})),
    setData(patch, cb) {
      Object.keys(patch).forEach((k) => { this.data[k] = patch[k] })
      if (cb) cb()
    }
  })
  Object.assign(p, overrides || {})
  return p
}

const SCHEDULE = '/pages/schedule/schedule'
const HOMEWORK = '/pages/homework/homework'
const HW_PUBLISH = '/pages/hw-publish/hw-publish'
const NOTICE_PUBLISH = '/pages/notice-publish/notice-publish'
const STUDENTS = '/pages/students/students'

/* ═══════ 1. 交接包语义 ═══════ */
console.log('── 交接包 set / takeFor ──')
const aiIntent = require(path.join(ROOT, 'utils/ai-intent.js'))

global.__app = { globalData: {} }
aiIntent.set(SCHEDULE, { action: 'schedule.cancel', fields: { 课次: '周三 18:00' }, from: '2026-10-28' })
ok(aiIntent.forPage(SCHEDULE), '写入后目的地页是收件人')
ok(!aiIntent.forPage(HOMEWORK), '别的页面抢不到（课表的交接不会被作业页认走）')

const got = aiIntent.takeFor(SCHEDULE)
ok(got && got.action === 'schedule.cancel' && got.from === '2026-10-28', '收件页取到完整交接包')
ok(aiIntent.takeFor(SCHEDULE) === null, '读后即清：同一个包不会被认第二次')

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now() - aiIntent.TTL_MS - 1, fields: {} }
ok(aiIntent.takeFor(SCHEDULE) === null, '超过 60 秒无人认领即作废（用户中途取消不该诈尸）')

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), fields: { 课次: '周三 18:00' }, from: '2026-10-28', to: '2026-11-01' }
ok(aiIntent.describe(aiIntent.takeFor(SCHEDULE)) === '周三 18:00 · 2026-10-28 ~ 2026-11-01',
  '提示只念后端确实给出的那几项（含日期范围）')

/* ═══════ 2. greet：谁做事谁说话 ═══════ */
console.log('── greet 出声规则 ──')
global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), fields: { 课次: '周三' }, from: '2026-10-28' }
toasts.length = 0
aiIntent.greet(SCHEDULE, () => true)
ok(toasts.length === 0, '页面已经用看得见的方式接手了 → 不再叠一句 toast')

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), fields: { 课次: '周三' }, from: '2026-10-28' }
aiIntent.greet(SCHEDULE, () => false)
ok(toasts.length === 1 && /AI 带来了：周三 · 2026-10-28/.test(toasts[0]),
  '页面办不成 → 公共层替它把带到什么说出来')

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), fields: {} }
aiIntent.greet(SCHEDULE, () => { throw new Error('boom') })
ok(toasts.length === 2 && toasts[1] === 'AI 把你带到了这里',
  '页面处理时炸了也要出声（兜底那句 > 静默）')

aiIntent.set(SCHEDULE, { fields: { a: 1 } })
ok(aiIntent.takeFor(HOMEWORK) === null && aiIntent.forPage(SCHEDULE), '取错收件人不吞包')

/* ═══════ 3. ai-chat：直达优先 ═══════ */
console.log('── 去处理按钮 ──')
const chat = instantiate('pages/ai-chat/ai-chat.js', { persist() {} })
const tap = (todo) => {
  nav.to.length = 0
  nav.tab.length = 0
  global.__app.globalData.aiIntent = null
  chat.goTodo({ currentTarget: { dataset: { todo } } })
}

tap({ anchor: 'lesson', action: 'schedule.cancel', ids: { schedule: '115' }, miniPage: SCHEDULE })
ok(nav.to[0] === '/pages/lesson-detail/lesson-detail?id=115', '★ 课次有 id → 直接打开那一节课（不再去列表翻）')
ok(global.__app.globalData.aiIntent === null, '直达时不留交接包（避免下次进课表页弹无关提示）')

tap({ anchor: 'lesson', action: 'feedback.write', ids: { schedule: '88' }, miniPage: SCHEDULE })
ok(nav.to[0] === '/pages/lesson-note/lesson-note?id=88', '写反馈直达反馈页（比课次详情又近一步）')

tap({ anchor: 'homework', action: 'homework.delete', ids: { homework: '31' }, miniPage: HOMEWORK })
ok(nav.to[0] === '/pages/hw-detail/hw-detail?id=31', '作业有 id → 打开那一份')

tap({ anchor: 'homework', action: 'homework.review', ids: { submission: '9' }, miniPage: HOMEWORK })
ok(nav.to.length === 0 && nav.tab[0] === HOMEWORK, '只有 submission id、对不上详情页 → 老实去作业列表')
const handoff = global.__app.globalData.aiIntent
ok(handoff && handoff.page === HOMEWORK && handoff.action === 'homework.review' && handoff.ids.submission === '9',
  '★ 卡片已知信息随交接包送达目标页（ids/params/from 都在）')

tap({ anchor: 'notice', action: 'notice.publish', ids: {}, params: { title: '周三放假' }, miniPage: NOTICE_PUBLISH })
ok(nav.to[0] === NOTICE_PUBLISH && global.__app.globalData.aiIntent.page === NOTICE_PUBLISH,
  '非 tab 页也走交接（正文可能很长，塞 query 会顶爆 URL）')

tap({ anchor: '', action: 'x.y', ids: {}, miniPage: '' })
ok(nav.to.length === 0 && nav.tab.length === 0 && /还没有对应页面/.test(toasts[toasts.length - 1] || ''),
  '没有对应页面时给一句实话，不假装跳了')

tap({ anchor: '', action: 'course.manage', ids: {}, miniPage: '', webRoute: '/courses' })
ok(/要在网页端完成/.test(toasts[toasts.length - 1] || ''), '只有网页端页面的（课程管理）说清去哪儿做')

// 降级：老基础库可能把 dataset 里的对象当成字符串送来，跳转不能跟着一起丢
nav.to.length = 0
nav.tab.length = 0
global.__app.globalData.aiIntent = null
chat.goTodo({ currentTarget: { dataset: { page: HOMEWORK, todo: '{"action":"homework.delete"}' } } })
ok(nav.tab[0] === HOMEWORK, '★ dataset 里对象没到位时退回 data-page，至少照常跳')
ok(global.__app.globalData.aiIntent.page === HOMEWORK && Object.keys(global.__app.globalData.aiIntent).length === 2,
  '降级时交接包只留 page/at，不被字符串按字符拆成一堆乱码键')

/* ═══════ 4. 课表定位 ═══════ */
console.log('── 课表：翻到那一周 ──')
const A = require(path.join(ROOT, 'utils/adapter.js'))
const refresh = []
const sched = instantiate('pages/schedule/schedule.js', { refreshWeek() { refresh.push(1); return Promise.resolve() } })

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), from: '2026-10-28', fields: { 课次: '周三' } }
toasts.length = 0
refresh.length = 0
sched.onShow()
const mondayTarget = A.iso(A.mondayOf(new Date(2026, 9, 28)))
const mondayNow = A.iso(A.mondayOf(new Date()))
const wantOffset = Math.round((new Date(mondayTarget) - new Date(mondayNow)) / 604800000)
ok(sched.data.offset === wantOffset, '★ 按 from 换算到对应那一周（offset=' + wantOffset + '）')
ok(sched.data.activeKey === '2026-10-28', '选中的就是那一天')
ok(refresh.length === 1, '只拉一次数据（定位优先，不白跑「本周」）')
ok(toasts.length === 0, '页面自己动了 → 不再重复出声')

global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), from: '下周三', fields: {} }
refresh.length = 0
toasts.length = 0
sched.onShow()
ok(refresh.length === 1, 'from 不是标准日期 → 不猜，正常刷本周')
ok(toasts.length === 1, '没定位成功时仍要告诉用户带来了什么')

const twoWeeks = A.iso(A.addDays(A.mondayOf(new Date()), 14))
global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), from: twoWeeks, fields: {} }
sched.onShow()
ok(sched.data.offset === 2 && sched.data.activeKey === twoWeeks, '两周后的课 → 真的翻到两周后那一周（不是停在今天）')

/* ═══════ 5. 作业高亮 ═══════ */
console.log('── 作业：点亮那一份 ──')
const hw = instantiate('pages/homework/homework.js', { loadData() { return Promise.resolve() } })
global.__app.globalData.aiIntent = { page: HOMEWORK, at: Date.now(), ids: { homework: '31' }, params: {} }
hw.onShow()
ok(hw._aiKey && hw._aiKey.id === '31', '先认 id')
ok(hw.aiHit({ id: 31, title: '第三课练习' }) && !hw.aiHit({ id: 32, title: '第三课练习' }), 'id 命中唯一那条')

global.__app.globalData.aiIntent = { page: HOMEWORK, at: Date.now(), ids: {}, params: { homework: '口算' } }
hw.onShow()
ok(hw.aiHit({ id: 7, title: '每日口算' }) && !hw.aiHit({ id: 8, title: '作文' }), '没 id 时退回标题匹配')

const cards = hw.buildCards([{ id: 7, title: '每日口算', studentCount: 2, submittedCount: 1 }, { id: 8, title: '作文', studentCount: 1, submittedCount: 0 }], 'teacher')
ok(cards[0].ai === true && cards[1].ai === false, '卡片视图模型带出 ai 标记（WXML 靠它上色）')

global.__app.globalData.aiIntent = null
hw.onShow()
ok(!hw._aiKey, '上一次的点亮不带到这一次（切回来还亮着就成了误标）')

/* ═══════ 6. 表单预填 ═══════ */
console.log('── 布置作业 / 发布通知：预填 ──')
const hwp = instantiate(HW_PUBLISH.replace('/pages/', 'pages/'), { loadAll() { return Promise.resolve() } })
global.__app.globalData.aiIntent = {
  page: HW_PUBLISH,
  at: Date.now(),
  params: { title: '第三课课后练习', content: '完成 12 页', deadline: '2026-10-30T23:59:00', course: '三年级数学' }
}
toasts.length = 0
hwp.onShow()
ok(hwp.data.title === '第三课课后练习' && hwp.data.req === '完成 12 页', '★ 标题与内容落进表单（对话里问过一遍的不再敲）')
ok(hwp.data.date === '2026-10-30' && hwp.data.time === '23:59', '截止时间换算成表单的日期 + 时分')
ok(toasts.length === 0, '表单填好了就够明白，不再叠提示')

hwp.data.courses = [{ id: 1, name: '二年级语文', label: '二年级语文 · 10-20 18:00' }, { id: 2, name: '三年级数学', label: '三年级数学 · 10-21 19:00' }]
hwp._aiCourse = '三年级数学'
ok(hwp.pickAiCourse() && hwp.data.courseIdx === 1, '课程按下拉选项名匹配（列表后到也能选上）')
ok(!hwp.pickAiCourse(), '选过之后不重复改选')

const hwp2 = instantiate(HW_PUBLISH.replace('/pages/', 'pages/'), { loadAll() { return Promise.resolve() } })
global.__app.globalData.aiIntent = { page: HW_PUBLISH, at: Date.now(), params: { deadline: '本周五', title: '' } }
toasts.length = 0
hwp2.onShow()
ok(hwp2.data.date !== '本周五' && toasts.length === 1, '「本周五」这种没换算的日期不硬填，改由公共层出声')

const np = instantiate(NOTICE_PUBLISH.replace('/pages/', 'pages/'), { load() { return Promise.resolve() } })
global.__app.globalData.aiIntent = { page: NOTICE_PUBLISH, at: Date.now(), params: { title: '周三放假', content: '下午三点接娃', audience: '家长' } }
np.onShow()
ok(np.data.title === '周三放假' && np.data.content === '下午三点接娃', '通知标题与正文预填')
ok(np.data.targetRoles.length === np.data.audience.length || np.data.audience.length === 0,
  '可见范围留给人拍板（AI 不替用户勾选投放对象）')

/* ═══════ 7. 学员页按名字筛 ═══════ */
console.log('── 学员：按名字筛 ──')
const st = instantiate(STUDENTS.replace('/pages/', 'pages/'), { load() { return Promise.resolve() } })
global.__app.globalData.aiIntent = { page: STUDENTS, at: Date.now(), params: { student: '李四' }, fields: {} }
toasts.length = 0
st.onShow()
ok(st.data.keyword === '李四', '★ 学员没有 id 级解析器 → 名字填进搜索框，列表只剩那一个')
ok(toasts.length === 0, '筛好了就不再重复出声')

global.__app.globalData.aiIntent = { page: STUDENTS, at: Date.now(), params: {}, fields: { 学员: '王梓璇' } }
st.onShow()
ok(st.data.keyword === '王梓璇', 'params 缺失时退回卡片上那行中文标签')

/* ═══════ 8. 配对契约：每个落地页都真接了货 ═══════ */
console.log('── 落地页配对契约 ──')
const landed = [SCHEDULE, HOMEWORK, HW_PUBLISH, NOTICE_PUBLISH, STUDENTS, '/pages/notice/notice', '/pages/mine/mine', '/pages/confirm/confirm']
landed.forEach((route) => {
  const file = route.replace('/pages/', 'pages/') + '.js'
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8')
  ok(/require\(['"]\.\.\/\.\.\/utils\/ai-intent['"]\)/.test(src) && /aiIntent\.greet\(['"]/.test(src),
    route + ' 已 require 并在 onShow 里接货')
})

const wxml = fs.readFileSync(path.join(ROOT, 'pages/ai-chat/ai-chat.wxml'), 'utf8')
ok(/data-todo="\{\{card\.todo\}\}"/.test(wxml), 'WXML 把整张待办交给 goTodo（含 anchor/ids/params）')
const hwwxml = fs.readFileSync(path.join(ROOT, 'pages/homework/homework.wxml'), 'utf8')
ok(/\{\{ai \? 'on-ai' : ''\}\}/.test(hwwxml), '作业卡模板带高亮类')
const hwwxss = fs.readFileSync(path.join(ROOT, 'pages/homework/homework.wxss'), 'utf8')
const rule = hwwxss.match(/\.on-ai::before\s*\{[^}]*\}/)
ok(!!rule && /var\(--sk-yellow-text\)/.test(rule[0]), '高亮用设计令牌 --sk-yellow-text（不新造颜色）')

/* ═══════ 9. 「安排一节课」：打开排课弹层并预填 ═══════
 * 课程与学员是异步拉回来的，预填只能排在拉取之后 → 这一段必须等微任务，
 * 放在文件末尾并把收尾统计一起搬进来，否则断言会跑在 setData 之前。
 */
console.log('── 排课：打开表单并预填 ──')
const api = require(path.join(ROOT, 'utils/api.js'))
api.course.options = async () => [
  { id: 11, courseName: 'RE阅读课程', durationMinutes: 90 },
  { id: 12, courseName: '数学思维', durationMinutes: 45 }
]
api.student.options = async () => [{ id: 21, realName: '钱雨婷' }, { id: 22, realName: '王子璇' }]
const settle = () => new Promise((r) => setTimeout(r, 0))
const createCard = (params, extra) => Object.assign(
  { page: SCHEDULE, at: Date.now(), action: 'schedule.create', params: params, fields: {} },
  extra || {}
)

;(async () => {
  const s1 = instantiate('pages/schedule/schedule.js', { refreshWeek() { return Promise.resolve() } })
  global.__app.globalData.aiIntent = createCard(
    { course: 'RE阅读课程', student: '钱雨婷', time: '2026-10-28 08:00' },
    { from: '2026-10-28', to: '2026-10-28', fields: { 学生: '钱雨婷', 时间: '2026-10-28 08:00', 课程: 'RE阅读课程' } }
  )
  toasts.length = 0
  s1.onShow()
  await settle()
  ok(s1.data.addOn === true, '★「安排一节课」真的打开了排课弹层（不再只把用户丢在课表页）')
  ok(s1.data.date === '2026-10-28' && s1.data.time === '08:00', '日期与开始时间预填成卡片上那一栏')
  ok(s1.data.courseIdx === 0 && s1.data.courses[0].name === 'RE阅读课程', '课程按名字对上下拉选项')
  ok(s1.data.courses[s1.data.courseIdx].dur === 90, '时长直接取自课程（90 分钟）')
  ok(s1.data.endTime === '09:30', '结束时刻按 08:00 + 90 分钟算出')
  ok(s1._studentIds.join() === '21' && s1.data.students[0].sel === true && s1.data.students[1].sel === false,
    '只勾上卡片里那位学员')
  ok(toasts.length === 0, '表单已经打开 = 页面自己办成了，不再补一句兜底提示')

  // 第二张卡：课程列表已经在内存里，预填走同步分支，不能因为「加载过」就丢掉
  global.__app.globalData.aiIntent = createCard({
    course: '数学思维', student: '王子璇、钱雨婷', time: '周五 16:30', location: '三号教室'
  })
  toasts.length = 0
  s1.onShow()
  ok(s1.data.courseIdx === 1 && s1.data.courses[s1.data.courseIdx].dur === 45, '已加载过时同样能换到 45 分钟的课')
  ok(s1.data.endTime === '17:15', '换课后结束时刻重算为 16:30 + 45')
  ok(s1.data.time === '16:30' && s1.data.location === '三号教室', '时间与地点跟着预填')
  ok(s1.data.date === '2026-10-28', '「周五 16:30」这种认不出绝对日期 → 保留原值，不填垃圾')
  ok(s1._studentIds.slice().sort().join() === '21,22', '顿号隔开的多位学员全部勾上')

  // 对不上的课程/学员：宁可留默认，也不清空用户已经选中的东西
  const beforeIds = s1._studentIds.slice()
  global.__app.globalData.aiIntent = createCard({ course: '钢琴课', student: '查无此人', time: '明天早上' })
  s1.onShow()
  ok(s1.data.courseIdx === 1, '课程名对不上 → 不动已选中的课程')
  ok(s1._studentIds.join() === beforeIds.join() && s1.data.time === '16:30',
    '学员/时间对不上 → 不清勾选、不改时间（猜错比不填更容易被直接提交）')

  // 别的动作不许打开这张表单
  const s2 = instantiate('pages/schedule/schedule.js', { refreshWeek() { return Promise.resolve() } })
  global.__app.globalData.aiIntent = { page: SCHEDULE, at: Date.now(), action: 'schedule.cancel', from: '2026-10-28', fields: {} }
  s2.onShow()
  await settle()
  ok(s2.data.addOn === false, '取消课次这类只做定位，不该弹出排课表单')

  console.log('')
  if (fails) { console.log('═══ 失败 ' + fails + ' 项 ═══'); process.exit(1) }
  console.log('═══ AI 待办落地 全部通过 ═══')
})()

