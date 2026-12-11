/* 作业域逻辑回归：五星评价 / 逐份批改 / 布置作业全选与排除
 * 不需要开发者工具：用 Page / wx / api 桩在 Node 里跑页面方法。 */
const path = require('path')
const fs = require('fs')

const ROOT = path.resolve(__dirname, '..')
let fails = 0
let count = 0

function ok(cond, label, extra) {
  count++
  if (cond) {
    console.log('[OK] ' + label + (extra ? ' → ' + extra : ''))
  } else {
    fails++
    console.log('[FAIL] ' + label + (extra ? ' → ' + extra : ''))
  }
}

function eq(actual, expected, label) {
  ok(actual === expected, label, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected))
}

/* ── 桩：api / role / ai-intent ── */
const api = {
  schedule: { list: null },
  student: { options: null },
  homework: {
    detail: null,
    submissions: null,
    review: null,
    create: null,
    assign: null,
    uploadFile: null,
    submit: null,
    list: null,
    todo: null
  }
}

function stubModule(file, exports) {
  const abs = require.resolve(path.join(ROOT, file))
  require.cache[abs] = { id: abs, filename: abs, loaded: true, exports }
}
stubModule('utils/api.js', api)
stubModule('utils/role.js', { getRole: () => 'teacher', setRole: () => {} })
stubModule('utils/ai-intent.js', { greet: () => false })

global.wx = {
  showToast: (o) => { wx._toasts.push((o && o.title) || '') },
  _toasts: [],
  showLoading: () => {},
  hideLoading: () => {},
  stopPullDownRefresh: () => {},
  navigateBack: () => { wx._back = true },
  _back: false,
  getStorageSync: () => '',
  setStorageSync: () => {},
  chooseMedia: () => {},
  getRecorderManager: () => ({ onStop: () => {}, onError: () => {}, start: () => {}, stop: () => {} }),
  createInnerAudioContext: () => ({ play: () => {}, onEnded: () => {}, onError: () => {}, destroy: () => {} }),
  previewImage: () => {},
  previewMedia: () => {},
  showModal: () => {},
  setClipboardData: () => {},
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, statusBarHeight: 44 }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, height: 32, left: 278 })
}

function loadPage(file) {
  let def = null
  global.Page = (o) => { def = o }
  const abs = path.join(ROOT, file)
  delete require.cache[require.resolve(abs)]
  require(abs)
  if (!def) throw new Error('Page() 没有执行：' + file)
  return def
}

function makeInstance(def) {
  const p = Object.assign({}, def)
  p.data = JSON.parse(JSON.stringify(def.data))
  p.setData = function (patch, cb) {
    Object.assign(this.data, patch)
    if (cb) cb()
  }
  return p
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function detailSuite() {
  console.log('\n── 批改页：五星评价 + 逐份批改 ──')
  const def = loadPage('pages/hw-detail/hw-detail.js')

  const subs = [
    {
      id: 1, studentId: 11, studentName: '张三', status: 2,
      submitTime: '2026-10-30T02:00:00Z', content: '答案 A',
      files: [{ id: 31, fileName: 'a.jpg', viewUrl: 'https://x/a.jpg', mimeType: 'image/jpeg', size: 2048 }]
    },
    {
      id: 2, studentId: 12, studentName: '李四', status: 3,
      submitTime: '2026-10-30T03:00:00Z', score: 88, comment: '不错'
    },
    {
      id: 3, studentId: 13, studentName: '王五', status: 2,
      submitTime: '2026-10-30T01:00:00Z', content: '答案 C'
    }
  ]
  api.homework.detail = async () => ({
    scoreEnabled: true,
    maxScore: 100,
    deadline: '2026-11-05T15:59:00Z',
    students: [
      { studentId: 11, realName: '张三', status: 2 },
      { studentId: 12, realName: '李四', status: 3 },
      { studentId: 13, realName: '王五', status: 2 },
      { studentId: 14, realName: '赵六', status: 1 }
    ]
  })
  api.homework.submissions = async () => subs

  const p = makeInstance(def)
  p.data.role = 'teacher'
  p.data.id = 7
  await p.load()

  eq(p.data.queue.length, 3, '三份提交进入队列')
  eq(p.data.cur.name, '王五', '按提交时间升序，先批最早最早交的王五')
  eq(p.data.pendingCount, 2, '待批 2 份（李四已批）')
  eq(p.data.missingText, '赵六', '未交名单只剩赵六')
  eq(p.data.total, 4, '名单总数 4 人')
  eq(p.data.rating, 0, '新一份没有旧评价')
  eq(p.data.rateWord, '还没评', '没点星时显示「还没评」')
  ok(p.data.rateList.every((x) => !x.on), '五颗星都空着')

  p.pickStar({ currentTarget: { dataset: { n: 4 } } })
  eq(p.data.rating, 4, '点第 4 颗星 → 4 星')
  eq(p.data.rateWord, '不错', '4 星对应「不错」')
  eq(p.data.rateList.filter((x) => x.on).length, 4, '前 4 颗点亮')

  p.onComment({ detail: { value: '思路清楚，订正第 3 题。' } })
  eq(p.data.comment.length, '思路清楚，订正第 3 题。'.length, '评语写入并计数')
  ok(p.data.ctaText.indexOf('下一份') >= 0, '还有未批时按钮提示下一份', p.data.ctaText)

  let calls = []
  api.homework.review = async (id, payload) => { calls.push({ id, payload }) }
  await p.saveReview()
  eq(calls.length, 1, '保存触发一次批改请求')
  eq(calls[0].id, 3, '提交的是王五那份')
  eq(calls[0].payload.score, 4, '评价按星数提交')
  eq(calls[0].payload.comment, '思路清楚，订正第 3 题。', '评语按原文提交')
  eq(p.data.queue[0].reviewed, true, '本地队列同步为已批')
  eq(p.data.cur.name, '张三', '保存后自动跳到下一份未批的张三')
  eq(p.data.curIdx, 1, '游标停在下一位')
  eq(p.data.pendingCount, 1, '待批剩 1 份')

  p.pickStar({ currentTarget: { dataset: { n: 5 } } })
  p.onComment({ detail: { value: '步骤可以再写细一点。' } })
  await p.saveReview()
  eq(calls.length, 2, '第二份也提交成功')
  eq(calls[1].payload.score, 5, '第二份提交 5 星')
  eq(p.data.pendingCount, 0, '两份都批完')
  eq(p.data.cur.name, '张三', '无下一份时停在刚批的这份')
  ok(wx._toasts.indexOf('全部批完了') >= 0, '最后一份批完提示「全部批完了」')

  // 草稿：切走再切回，未保存的星级不丢
  p.pickQueue({ currentTarget: { dataset: { i: 2 } } })
  eq(p.data.cur.name, '李四', '点队列可以回到已批的李四')
  eq(p.data.rating, 4, '旧百分制 88 分折算成 4 星')
  eq(p.data.rateWord, '不错', '折算出对应评价词')
  p.pickStar({ currentTarget: { dataset: { n: 3 } } })
  p.pickQueue({ currentTarget: { dataset: { i: 0 } } })
  p.pickQueue({ currentTarget: { dataset: { i: 2 } } })
  eq(p.data.rating, 3, '切走再切回保留草稿 3 星')
  eq(p.data.comment, '不错', '未改评语仍取已存评语')

  // 再点同一颗：撤销评价
  p.pickStar({ currentTarget: { dataset: { n: 3 } } })
  eq(p.data.rating, 0, '再点同一颗星撤销')
  eq(p.data.rateWord, '还没评', '撤销后回到未评')
  ok(p.data.rateList.every((x) => !x.on), '撤销后五颗星全灭')
  p.pickStar({ currentTarget: { dataset: { n: 3 } } })

  // 不再有数字分输入
  ok(typeof def.onScore !== 'function', '手输分数的入口已移除')
  ok(typeof def.pickScore !== 'function', '常用分档位已移除')
  const detailWxml = fs.readFileSync(path.join(ROOT, 'pages/hw-detail/hw-detail.wxml'), 'utf8')
  ok(detailWxml.indexOf('bindtap="pickStar"') >= 0, '五颗星可逐颗点亮')
  ok(detailWxml.indexOf('k-score') < 0 && detailWxml.indexOf('k-spick') < 0, '旧分数章与常用分不再渲染')
  ok(detailWxml.indexOf('mySubmission.hasReview') >= 0, '学生端展示老师评价')
  ok(/k-cline/.test(detailWxml), '评语使用加高的手写格 textarea')

  // 学生视角：同一条提交显示 4 星 + 评语
  const studentP = makeInstance(def)
  studentP.data.role = 'student'
  studentP.data.id = 8
  api.homework.detail = async () => ({
    scoreEnabled: true,
    maxScore: 5,
    mySubmission: { content: '答案', submitTime: '2026-10-30T02:00:00Z', score: 4, comment: '不错', files: [] }
  })
  await studentP.load()
  eq(studentP.data.mySubmission.rating, 4, '学生端拿到 4 星')
  eq(studentP.data.mySubmission.rateWord, '不错', '学生端显示评价词')
  ok(studentP.data.mySubmission.hasReview === true, '有评价时展示反馈区')
  ok(studentP.data.mySubmission.stars.filter((x) => x.on).length === 4, '学生端点亮 4 颗')

  // 不再有复制提醒
  ok(typeof def.remind !== 'function', '复制提醒处理器已移除')
  ok(detailWxml.indexOf('复制提醒') < 0 && detailWxml.indexOf('bindtap="remind"') < 0, '页面里不再有复制提醒按钮')
}

async function publishSuite() {
  console.log('\n── 布置作业：全量名单默认全选 + 排除名单 ──')
  const def = loadPage('pages/hw-publish/hw-publish.js')

  api.schedule.list = async () => ({
    items: [
      {
        id: 101, courseId: 5, courseName: '初一数学', status: 1,
        startTime: '2026-11-02T10:00:00Z', endTime: '2026-11-02T11:30:00Z', studentCount: 3,
        students: [
          { id: 11, realName: '张三' },
          { id: 12, realName: '李四' },
          { id: 13, realName: '王五' }
        ]
      },
      {
        id: 102, courseId: 6, courseName: '初二英语', status: 1,
        startTime: '2026-11-03T10:00:00Z', endTime: '2026-11-03T11:30:00Z', studentCount: 2,
        students: [
          { id: 11, realName: '张三' },
          { id: 21, realName: '孙八' }
        ]
      }
    ]
  })
  api.student.options = async () => ([
    { id: 11, realName: '张三' },
    { id: 12, realName: '李四' },
    { id: 13, realName: '王五' },
    { id: 19, realName: '钱七' }
  ])

  const p = makeInstance(def)
  await p.loadAll()

  eq(p.data.courses.length, 2, '两个课次进入下拉')
  eq(p.data.recipients.length, 3, '默认展示本节课全部 3 名学员')
  ok(p.data.recipients.every((s) => s.sel), '默认全部勾选')
  eq(p.data.rosterSel, 3, '已选 3')
  eq(p.data.allOn, true, '全选态')
  eq(p.data.total, 3, '预览人数 3')
  eq(p.data.ctaText, '贴上去 · 发给 3 人', '按钮显示实收 3 人')
  eq(p.data.extras.length, 1, '名单外的钱七只作为补发候补')
  eq(p.data.extras[0].sel, false, '补发候补默认不勾')

  p.toggleRecipient({ currentTarget: { dataset: { id: 12 } } })
  eq(p.data.rosterSel, 2, '取消李四 → 已选 2')
  eq(p.data.rosterOffIds.length, 1, '取消的人进入排除名单')
  eq(p.data.rosterOffIds[0], 12, '排除的是李四')
  eq(p.data.total, 2, '预览人数跟着变 2')
  eq(p.data.allOn, false, '不再全选')

  p.toggleAll()
  eq(p.data.rosterSel, 3, '非全选态点一下 → 全选')
  eq(p.data.rosterOffIds.length, 0, '全选清空排除名单')
  p.toggleAll()
  eq(p.data.rosterSel, 0, '全选态点一下 → 全不选')
  eq(p.data.rosterOffIds.length, 3, '三人全部进入排除名单')
  eq(p.data.total, 0, '实收 0')
  eq(p.data.ctaText, '贴上去 · 至少选一人', '按钮拦截 0 人')
  ok(p.data.footHint.indexOf('至少留一名') >= 0, '底部提示说明没人收到', p.data.footHint)

  p.data.title = '一元二次方程练习'
  p.data.date = '2030-01-01'
  p.data.time = '23:59'
  p.sync({ title: p.data.title, date: p.data.date, time: p.data.time })
  await p.submit()
  ok(!!p.data.errText && p.data.errText.indexOf('至少留一人') >= 0, '0 人时提交被拦截', p.data.errText)

  // 名单内留 1 人 + 补发名单外 1 人
  p.toggleAll()                       // → 全选
  p.toggleRecipient({ currentTarget: { dataset: { id: 12 } } })
  p.toggleRecipient({ currentTarget: { dataset: { id: 13 } } })
  p.toggleExtra({ currentTarget: { dataset: { id: 19 } } })
  eq(p.data.total, 2, '名单内 1 + 补发 1 = 2')
  eq(p.data.extraIds.length, 1, '补发命中钱七')

  const created = []
  const assigned = []
  api.homework.create = async (payload) => { created.push(payload); return { id: 99 } }
  api.homework.assign = async (id, ids, deadline) => { assigned.push({ id, ids, deadline }) }
  p.setData({ errText: '' })
  await p.submit()
  await sleep(0)

  eq(created.length, 1, '提交调用一次 create')
  eq(created[0].scheduleId, 101, '作业挂在选中的课次上')
  eq(created[0].courseId, 5, '带上课程 Id')
  eq(created[0].title, '一元二次方程练习', '标题原样提交')
  eq(created[0].scoreEnabled, true, '作业默认开启评价')
  eq(created[0].maxScore, 5, '评价满分固定 5 星')
  ok(Array.isArray(created[0].excludeStudentIds), '布置请求带排除名单')
  eq(created[0].excludeStudentIds.join(','), '12,13', '排除的是取消勾选的李四和王五')
  ok(/Z$/.test(created[0].deadline), '截止时间按 UTC ISO 提交')
  eq(assigned.length, 1, '名单外补发单独调 assign')
  eq(assigned[0].ids.join(','), '19', '补发只发钱七（后端按并集去重）')

  // 换课次：勾选状态不串场
  p.sync({ rosterOffIds: [12], extraIds: [19] })
  p.onCourse({ detail: { value: 1 } })
  eq(p.data.recipients.length, 2, '切到第二节课的名单')
  ok(p.data.recipients.every((s) => s.sel), '换课次后默认恢复全选')
  eq(p.data.rosterOffIds.length, 0, '上一节的排除名单被清空')
  eq(p.data.extraIds.length, 0, '上一节的补发勾选被清空')
  eq(p.data.total, 2, '人数按新名单重算')

  const pubWxml = fs.readFileSync(path.join(ROOT, 'pages/hw-publish/hw-publish.wxml'), 'utf8')
  ok(pubWxml.indexOf('bindtap="toggleRecipient"') >= 0, '名单学员可逐个取消')
  ok(pubWxml.indexOf('bindtap="toggleAll"') >= 0, '有全选/全不选')
  ok(pubWxml.indexOf('recipients') >= 0, '模板渲染本节课名单')
  ok(pubWxml.indexOf('点名字可单独补发') < 0, '旧的「只补发名单外」文案已移除')
}

function shellSuite() {
  console.log('\n── 底栏让位：最后一块内容能滑出来 ──')
  let def = null
  global.Component = (o) => { def = o }
  const abs = path.join(ROOT, 'components/sk-shell/sk-shell.js')
  delete require.cache[require.resolve(abs)]
  require(abs)
  if (!def) throw new Error('Component() 没有执行：sk-shell')

  const attach = (footbar) => {
    const inst = {
      data: Object.assign({}, def.data, { footbar, tab: false }),
      setData(patch) { Object.assign(this.data, patch) }
    }
    def.lifetimes.attached.call(inst)
    return inst.data
  }
  eq(attach(true).padBottom, 112, '固定底栏页内容底距 112px')
  eq(attach(false).padBottom, 40, '普通页仍留 40px')
  eq(attach(true).topPad, 95, '导航内容起点仍由胶囊计算')

  const wxml = fs.readFileSync(path.join(ROOT, 'components/sk-shell/sk-shell.wxml'), 'utf8')
  const wxss = fs.readFileSync(path.join(ROOT, 'components/sk-shell/sk-shell.wxss'), 'utf8')
  ok(wxml.indexOf('sk-safe-spacer') >= 0 && wxml.indexOf('wx:if="{{footbar}}"') >= 0, '底栏页额外补一段安全区')
  ok(/\.sk-safe-spacer\s*\{[^}]*env\(safe-area-inset-bottom\)/.test(wxss), '安全区高度取自 env()')

  const pubWxml = fs.readFileSync(path.join(ROOT, 'pages/hw-publish/hw-publish.wxml'), 'utf8')
  ok(pubWxml.indexOf('sk-footbar') >= 0, '布置页底栏结构不变')
  const detailWxss = fs.readFileSync(path.join(ROOT, 'pages/hw-detail/hw-detail.wxss'), 'utf8')
  ok(!/\.k-quick\s*\{[^}]*safe-area-inset-bottom/.test(detailWxss), '详情页不再重复补安全区')
}

async function videoSuite() {
  console.log('\n── 学生提交：图片 / 视频 / 录音口子 ──')
  const js = fs.readFileSync(path.join(ROOT, 'pages/hw-detail/hw-detail.js'), 'utf8')
  const wxml = fs.readFileSync(path.join(ROOT, 'pages/hw-detail/hw-detail.wxml'), 'utf8')
  ok(js.indexOf("mediaType: ['image', 'video']") >= 0, '选媒体同时允许图片和视频')
  ok(js.indexOf("'video'") >= 0 && js.indexOf('wx.previewMedia') >= 0, '老师端视频走 previewMedia 播放')
  ok(js.indexOf("rec.start(") >= 0, '录音保留 getRecorderManager')
  ok(js.indexOf('fileIds: d.files.map') >= 0, '提交把三类附件统一装进 fileIds')
  ok(wxml.indexOf('可附图片 / 视频 / 录音') >= 0, '学生端明确写出可附三类')
  ok(wxml.indexOf('＋ 图片 / 视频') >= 0, '图片视频入口在答题卡上')
}

;(async () => {
  await detailSuite()
  await publishSuite()
  shellSuite()
  await videoSuite()
  console.log('\n== ' + (fails ? fails + ' 处失败 / ' : '') + count + ' 条断言 ==')
  process.exit(fails ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
