/**
 * 页面级冒烟：stub wx + 按路由回放真实后端响应，
 * 逐页执行 onLoad / onShow，最后 dump 关键 data，验证数据链走得通。
 * 只覆盖本次改动的 5 个 tab 页 + 通知/课表/作业/我的。
 */
const path = require('path')

const ME = { id: 2, nickname: '李老师', mobile: '13900000000', userType: 3, roles: ['TEACHER'], roleNames: ['老师'], teacherId: 1, tenantName: '李老师工作室', realName: '李老师' }
const LESSON = { id: 41, scheduleNo: 'S1', courseId: 1, courseName: '初一数学同步提高', teacherId: 1, teacherName: '李老师', startTime: '2026-10-18T02:30:00Z', endTime: '2026-10-18T04:00:00Z', location: '教室A', status: 1, studentCount: 1, signedCount: 0, students: [{ id: 1, realName: '张三' }] }
const PAGED = (items) => ({ items, page: 1, pageSize: 20, total: items.length, totalPage: 1 })

const MSG = { id: 191, type: 3, typeName: '作业', typeLabel: '作业', title: '作业已提交', content: '张三 提交了《删除验证作业3》，待批改', relatedType: 2, relatedId: 15, isRead: false, createdTime: '2026-10-16T15:53:04.167Z' }
const NOTICE = { id: 4, title: '本周教研与排课提醒', content: '<p>本周教研会定于周三 <strong>15:00</strong>。</p>', summary: '本周教研会周三 15:00。', targetRoleText: '老师', publisherName: '李老师', isTop: false, status: 1, publishTime: '2026-10-11T14:58:25.073Z', createdTime: '2026-10-11T14:58:25.073Z', canDelete: true }
const HW = { id: 14, title: '删除验证作业2', courseId: 1, courseName: '初一数学同步提高', deadline: '2026-11-15T20:00:00Z', status: 1, submittedCount: 1, reviewedCount: 0, studentCount: 3, createdTime: '2026-10-16T15:50:08.123Z' }
const STU = { id: 5, studentNo: 'S000005', realName: '李四', mobile: '18888888888', status: 1, bound: false }
const SD = { studentId: 1, studentName: '张三', remainingHours: 38, pendingHomeworkCount: 1, unreadCount: 46, nextSchedule: LESSON, recentSchedules: [LESSON], progress: { remainingHours: 38, attendanceRate: 96, homeworkCompletionRate: 80, totalHours: 40, usedHours: 2 } }
const TD = { todayCourseCount: 3, pendingAttendanceCount: 2, pendingHomeworkCount: 5, pendingLeaveCount: 3, nextSchedule: LESSON, todaySchedules: [LESSON] }

const ROUTES = [
  ['/api/auth/me', ME],
  ['/api/teacher/dashboard', TD],
  ['/api/parent/dashboard', SD],
  ['/api/student/dashboard', SD],
  ['/api/schedules/today', [LESSON]],
  ['/api/schedules', PAGED([LESSON])],
  ['/api/messages/unread-count', 46],
  ['/api/messages', PAGED([MSG])],
  ['/api/notices', PAGED([NOTICE])],
  ['/api/homeworks', PAGED([HW])],
  ['/api/homeworks/todo', PAGED([Object.assign({}, HW, { myStatus: 1 })])],
  ['/api/students', PAGED([STU])],
  ['/api/students/options', [{ id: 5, realName: '李四' }]],
  ['/api/parents/my-children', [{ studentId: 1, realName: '张三', grade: '初一', relation: '父亲', remainingHours: 38 }]],
  ['/api/attendance/statistics', [{ studentId: 1, studentName: '张三', totalCount: 10, presentCount: 8, lateCount: 1, leaveCount: 1, absentCount: 0 }]],
  ['/api/parent-confirmations', PAGED([])],
  ['/api/notification/subscriptions', []],
  ['/api/courses/options', [{ id: 1, courseName: '初一数学同步提高', durationMinutes: 60 }]]
]

let _role = 'teacher'
const store = { mochi_role: 'teacher', user_info: ME, access_token: 'smoke-token', refresh_token: 'smoke-refresh' }

global.wx = {
  getStorageSync: (k) => (k === 'mochi_role' ? _role : store[k] !== undefined ? store[k] : ''),
  setStorageSync: (k, v) => { if (k === 'mochi_role') _role = v; else store[k] = v },
  clearStorageSync: () => {},
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
  getWindowInfo: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44 }),
  getSystemInfoSync: () => ({ windowWidth: 392, windowHeight: 844, statusBarHeight: 44, platform: 'devtools' }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, height: 32, left: 297, right: 384, width: 87 }),
  request: (opt) => {
    const url = String(opt.url || '')
    const hit = ROUTES.find((r) => url.indexOf(r[0]) >= 0)
    setTimeout(() => {
      if (hit) opt.success({ statusCode: 200, data: { code: 0, message: 'success', data: hit[1] } })
      else opt.success({ statusCode: 200, data: { code: 0, message: 'success', data: null } })
    }, 0)
  },
  uploadFile: () => {},
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {},
  showModal: (o) => o && o.success && o.success({ confirm: false }),
  stopPullDownRefresh: () => {},
  navigateTo: () => {}, switchTab: () => {}, reLaunch: () => {}, navigateBack: () => {},
  setClipboardData: () => {}, vibrateShort: () => {},
  getRecorderManager: () => ({ onStop: () => {}, onError: () => {}, start: () => {}, stop: () => {} }),
  createInnerAudioContext: () => ({ play: () => {}, destroy: () => {}, onEnded: () => {}, onError: () => {} }),
  previewImage: () => {}, previewMedia: () => {}, chooseMedia: () => {}, scanCode: () => {}
}
global.getApp = () => ({ globalData: {} })

const pages = []
const fileCfg = new Map()
global.Page = (cfg) => pages.push(cfg)
const components = []
global.Component = (cfg) => components.push(cfg)
global.Behavior = (cfg) => cfg

/** 实例化一个组件定义（绑定 methods、可手动触发 lifetimes） */
function makeComp(cfg) {
  const inst = {
    data: JSON.parse(JSON.stringify(cfg.data || {})),
    setData(patch, cb) {
      if (typeof patch === 'string') return
      Object.keys(patch).forEach((k) => {
        // 支持 'list[0].style' 路径写法
        const m = k.match(/^(\w+)\[(\d+)\]\.(.+)$/)
        if (m) {
          const arr = this.data[m[1]]
          if (arr && arr[Number(m[2])]) arr[Number(m[2])][m[3]] = patch[k]
          return
        }
        this.data[k] = patch[k]
      })
      cb && cb()
    },
    triggerEvent(name, detail) { this._events = this._events || []; this._events.push({ name, detail }) },
    hasProperty(name) { return cfg.properties && Object.prototype.hasOwnProperty.call(cfg.properties, name) }
  }
  Object.keys(cfg.methods || {}).forEach((k) => { inst[k] = cfg.methods[k].bind(inst) })
  inst.__cfg = cfg
  return inst
}

/** 模拟 properties 赋值（触发 observer，微信时序：created 后 attached 前） */
function setProp(inst, name, value) {
  const p = inst.__cfg.properties[name]
  inst.data[name] = value
  if (p && typeof p.observer === 'function') p.observer.call(inst, value)
}

function fireLifetime(inst, name) {
  const lt = inst.__cfg.lifetimes || {}
  if (lt[name]) lt[name].call(inst)
}

const ROOT = __dirname
const targets = [
  'pages/home/home.js',
  'pages/schedule/schedule.js',
  'pages/homework/homework.js',
  'pages/notice/notice.js',
  'pages/mine/mine.js'
]

function run(pageFile, role) {
  _role = role
  const before = pages.length
  delete require.cache[require.resolve(path.join(ROOT, pageFile))]
  require(path.join(ROOT, pageFile))
  const mod = pages.length > before ? pages[before] : fileCfg.get(pageFile)
  fileCfg.set(pageFile, mod)
  const inst = Object.assign({}, mod, {
    data: JSON.parse(JSON.stringify(mod.data)),
    setData(patch, cb) { Object.assign(this.data, patch); cb && cb() },
    getTabBar: () => ({ setData: () => {} })
  })
  const errs = []
  try { inst.onLoad && inst.onLoad({}) } catch (e) { errs.push('onLoad: ' + e.message) }
  try { inst.onShow && inst.onShow() } catch (e) { errs.push('onShow: ' + e.message) }
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({ pageFile, role, inst, errs })
    }, 250)
  })
}

;(async () => {
  let bad = 0
  const dumpKeys = {
    'pages/home/home.js': ['role', 'greetSub', 'unread', 'notis.length', 'cards.length', 'stats', 'notes.0.title', 'cardsLoading', 'cardsEmpty', 'loadError'],
    'pages/schedule/schedule.js': ['rangeText', 'weekSub', 'dayTitle', 'lessons.length', 'bars.length'],
    'pages/homework/homework.js': ['headStat', 'mainEm', 'sub', 'sections.length', 'sections.0.countText', 'archived.length'],
    'pages/notice/notice.js': ['unread', 'all.length', 'cats', 'list.length'],
    'pages/mine/mine.js': ['role', 'meta', 'meta2', 'stats', 'students.length']
  }
  for (const f of targets) {
    for (const role of ['teacher', 'student', 'parent']) {
      const r = await run(f, role)
      if (r.errs.length) {
        bad++
        console.log('[FAIL]', f, role, '→', r.errs.join(' | '))
        continue
      }
      const d = r.inst.data
      const picks = dumpKeys[f].map((k) => {
        // 兼容 length 与嵌套下标两种取法
        let v = d
        k.split('.').forEach((x) => {
          if (v == null) return
          v = (x === 'length') ? (Array.isArray(v) ? v.length : undefined) : (Array.isArray(v) ? v[Number(x)] : v[x])
        })
        return k + '=' + (v === undefined ? 'undef' : (typeof v === 'object' ? JSON.stringify(v) : v))
      })
      console.log('[OK]', path.basename(path.dirname(f)), role, '→', picks.join(' · '))
    }
  }

  /* ---------- 无令牌场景回归：守卫 return 后首页不能再炸 ---------- */
  console.log('── 无令牌场景回归 ──')
  store.access_token = ''
  const noTok = await run('pages/home/home.js', 'teacher')
  if (noTok.errs.length) { console.log('[FAIL] 无令牌时首页抛错：', noTok.errs.join(' | ')); bad++ }
  else if (/Cannot set properties/.test(noTok.inst.data.loadError || '')) {
    console.log('[FAIL] 仍报 _searchCache 未初始化：', noTok.inst.data.loadError)
    bad++
  } else {
    console.log('[OK] 无令牌不再抛 TypeError（loadError=' + (noTok.inst.data.loadError || '空') + '）')
  }
  store.access_token = 'smoke-token'

  /* ---------- sk-deck 组件：时序 + 手势回归 ---------- */  console.log('── sk-deck 组件回归 ──')
  delete require.cache[require.resolve(path.join(ROOT, 'components/sk-deck/sk-deck.js'))]
  require(path.join(ROOT, 'components/sk-deck/sk-deck.js'))
  const deckCfg = components.filter((c) => c.properties && c.properties.cards).pop()
  if (!deckCfg) {
    console.log('[FAIL] 未找到 sk-deck 组件定义')
    bad++
  } else {
    // 时序 1（本次线上 bug）：cards 先到、组件后挂载 → observer 只能记 pending
    const c1 = makeComp(deckCfg)
    setProp(c1, 'cards', [{ id: 'a' }, { id: 'b' }])
    if (c1.data.list.length !== 0) { console.log('[FAIL] attached 前 observer 不该 setData（list 应为空）'); bad++ }
    else console.log('[OK] attached 前 observer 只记 pending')
    fireLifetime(c1, 'attached')
    if (c1.data.list.length !== 2 || c1.data.list[0].id !== 'a') { console.log('[FAIL] attached 后未 build：list=' + c1.data.list.length); bad++ }
    else console.log('[OK] 挂载后正确 build 出 2 张卡')

    // 时序 2：先挂载后更新 cards
    const c2 = makeComp(deckCfg)
    fireLifetime(c2, 'attached')
    setProp(c2, 'cards', [{ id: 'x' }, { id: 'y' }, { id: 'z' }])
    if (c2.data.list.length !== 3) { console.log('[FAIL] 运行期 cards 更新未生效'); bad++ }
    else console.log('[OK] 运行期 cards 更新即时生效')

    // 场景：observer 先到（存 pending），attached 时 build 的 setData 被丢弃（list 仍空）
    //       → ready 生命周期必须自愈补齐（这正是线上「页面 cards=2 但 list=0」的复现）
    const c4 = makeComp(deckCfg)
    setProp(c4, 'cards', [{ id: 'p' }, { id: 'q' }])
    const realBuild = c4.build
    c4.build = () => {}                       // 模拟 attached 阶段 setData 被基础库丢弃
    fireLifetime(c4, 'attached')
    if (c4.data.list.length !== 0) { console.log('[FAIL] 场景构造失败：list 本应为 0'); bad++ }
    c4.build = realBuild
    fireLifetime(c4, 'ready')                 // 自愈
    if (c4.data.list.length !== 2 || c4.data.list[0].id !== 'p') {
      console.log('[FAIL] ready 自愈未生效：list=' + c4.data.list.length)
      bad++
    } else console.log('[OK] ready 自愈：setData 被丢弃后仍能补出 2 张卡')

    // 场景：页面侧兜底 syncCards —— list 为空时由页面命令重建
    const c5 = makeComp(deckCfg)
    fireLifetime(c5, 'attached')
    c5.syncCards([{ id: 'z1' }, { id: 'z2' }, { id: 'z3' }])
    if (c5.data.list.length !== 3) { console.log('[FAIL] syncCards 未重建：list=' + c5.data.list.length); bad++ }
    else console.log('[OK] 页面侧 syncCards 兜底重建出 3 张卡')

    // ─── 轴向化（左右滑默认）+ _order：手势与交互回归 ───
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms))
    // ev 事件带 target（模拟卡片起手）；btn 无 target（按钮/提示行起手）
    const ev = (x, y, card) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }], target: card ? { dataset: { id: card } } : undefined })
    const c6 = makeComp(deckCfg)
    fireLifetime(c6, 'attached')
    setProp(c6, 'cards', [{ id: 'k1' }, { id: 'k2' }])
    if (c6._order[0] !== 'k1') { console.log('[FAIL] 初始层位错误'); bad++ }
    else console.log('[OK] 初始层位：k1 在顶（左右滑 dir=x 默认）')

    // 左滑跟手：顶卡 translateX(eff) + 下层横向视差
    c6.onStart(ev(400, 400, 'k1'))
    c6.onMove(ev(340, 400))
    const st0 = c6.data.list[0].style || ''
    if (st0.indexOf('translateX(-60px)') < 0) { console.log('[FAIL] 左滑跟手位移缺失：' + st0.slice(0, 70)); bad++ }
    else console.log('[OK] 左滑跟手：顶卡 translateX(-60px)（扑克倾斜+视差）')

    // 左滑松手 → prev（上一张）：k1 末卡 k2 升顶
    c6.onMove(ev(80, 400))
    c6.onEnd(ev(40, 400))
    await sleep2(900)
    if (c6._order[0] !== 'k2') { console.log('[FAIL] 左滑未翻到上一张 order=' + c6._order); bad++ }
    else console.log('[OK] 左滑 → 上一张：k1 → k2（末卡升顶）')

    // 右滑松手 → next（下一张）：回到 k1
    c6.onStart(ev(400, 400, 'k2'))
    c6.onEnd(ev(760, 400))
    await sleep2(900)
    if (c6._order[0] !== 'k1') { console.log('[FAIL] 右滑未翻到下一张'); bad++ }
    else console.log('[OK] 右滑 → 下一张：k2 → k1')

    // 换位意图：strip 起手 + 大位移 → 必换位，绝不翻页
    const c7 = makeComp(deckCfg)
    fireLifetime(c7, 'attached')
    setProp(c7, 'cards', [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }])
    c7.onStart(ev(400, 400, 'm1'))
    c7.onStripTouch({ currentTarget: { dataset: { idx: '1' } } })   // 点 m2 下半标签条
    c7.onMove(ev(400, 60))
    c7.onEnd(ev(400, 20))
    await sleep2(700)
    if (c7._order[0] !== 'm2' || c7.data.list.map((c) => c.id).join(',') !== 'm1,m2,m3') { console.log('[FAIL] 换位意图被翻页抢占：' + c7._order); bad++ }
    else console.log('[OK] 点下层下半部分 + 大位移：平滑换位（m2 顶），绝不翻页')

    // 按钮起手（无卡片标记）轻点 → 绝不触发 carddetail
    const c8 = makeComp(deckCfg)
    fireLifetime(c8, 'attached')
    setProp(c8, 'cards', [{ id: 'b1' }, { id: 'b2' }])
    const cntBefore = (c8._events || []).filter((e) => e.name === 'carddetail').length
    c8.onStart(ev(400, 400))            // 按钮起手：无 target.dataset.id
    c8.onEnd(ev(400, 400))
    const cntAfter = (c8._events || []).filter((e) => e.name === 'carddetail').length
    if (cntAfter !== cntBefore) { console.log('[FAIL] 按钮起手误触发课程详情'); bad++ }
    else console.log('[OK] 按钮/提示行起手：轻点绝不触发课程详情')

    // touchcancel：系统打断手势（页面滚动抢占）⇒ 阈值减半，小幅滑动也翻页
    const c10 = makeComp(deckCfg)
    fireLifetime(c10, 'attached')
    setProp(c10, 'cards', [{ id: 'c1' }, { id: 'c2' }])
    const cancelEv = (x, y) => ({ type: 'touchcancel', touches: [], changedTouches: [{ clientX: x, clientY: y }] })
    c10.onStart(ev(400, 400, 'c1'))
    c10.onMove(ev(370, 400))        // 横向滑 30px 即被系统打断
    c10.onEnd(cancelEv(370, 400))   // cancel：阈值 60*0.4=24 → 30>24 → 翻页
    await sleep2(900)
    if (c10._order[0] !== 'c2') { console.log('[FAIL] touchcancel 后未翻页'); bad++ }
    else console.log('[OK] touchcancel 打断的滑动：阈值减半仍有效翻页')

    // cancel 且位移极小 → 回弹（非用户滑动意图）
    const c11 = makeComp(deckCfg)
    fireLifetime(c11, 'attached')
    setProp(c11, 'cards', [{ id: 'd1' }, { id: 'd2' }])
    c11.onStart(ev(400, 400, 'd1'))
    c11.onEnd(cancelEv(397, 400))   // 横向仅 3px
    await sleep2(700)
    if (c11._order[0] !== 'd1') { console.log('[FAIL] 极小位移 cancel 误翻页'); bad++ }
    else console.log('[OK] 极小位移 cancel：回弹不误翻')

    // deckH：hint 移出容器后，估算值 = 186 + 52 = 238（真机由 measureFit 实测修正）
    if (c6.data.deckH !== 238) { console.log('[FAIL] deckH 计算异常：' + c6.data.deckH); bad++ }
    else console.log('[OK] 卡组高度随张数收放：2 张 → ' + c6.data.deckH + 'px（露条完整显示）')

    // 循环翻页：末页「下一张」回首节、首页「上一张」回末节；按钮不置灰
    const c13 = makeComp(deckCfg)
    fireLifetime(c13, 'attached')
    setProp(c13, 'cards', [{ id: 'z1' }, { id: 'z2' }, { id: 'z3' }])
    if (c13.data.canPrev !== true || c13.data.canNext !== true) { console.log('[FAIL] 循环模式按钮态应为常可用：canPrev=' + c13.data.canPrev); bad++ }
    else console.log('[OK] 循环模式：上一张/下一张均可用（不置灰）')
    c13.onPrevCard()
    await sleep2(700)
    if (c13._order[0] !== 'z3') { console.log('[FAIL] 首页「上一张」未环回末节：' + c13._order); bad++ }
    else console.log('[OK] 首页「上一张」：环回末节 z3')
    c13.onNextCard()
    await sleep2(900)
    if (c13._order[0] !== 'z1') { console.log('[FAIL] 末页「下一张」未环回首节：' + c13._order); bad++ }
    else console.log('[OK] 末页「下一张」：环回首节 z1')
    // 连点 N 次应回到起点（循环完整性）
    for (let k = 0; k < 3; k++) { c13.onNextCard(); await sleep2(900) }
    if (c13._order[0] !== 'z1') { console.log('[FAIL] 循环一圈未回到首节：' + c13._order); bad++ }
    else console.log('[OK] 连点 3 次（共 3 节）：完整绕回 z1')

    // observer 内容指纹：同样的 cards 重复下发不应重建（否则翻页位置被重置 → 表现为卡住/跳回）
    const beforeOrder = c13._order.slice().join(',')
    setProp(c13, 'cards', [{ id: 'z1' }, { id: 'z2' }, { id: 'z3' }])
    if (c13._order.slice().join(',') !== beforeOrder) { console.log('[FAIL] 相同 cards 重复下发触发了重建'); bad++ }
    else console.log('[OK] 相同 cards 重复下发：不重建，翻页位置保持')
    // 回归：翻页后点顶卡，打开详情必须是**当前顶卡**对应的课次
    // （曾用 list[0] 取卡 —— 那是节点池首元素，与层位无关，导致永远打开第一节课）
    const c15 = makeComp(deckCfg)
    fireLifetime(c15, 'attached')
    setProp(c15, 'cards', [{ id: 'q1', lessonId: 11 }, { id: 'q2', lessonId: 22 }, { id: 'q3', lessonId: 33 }])
    c15.onNextCard()
    await sleep2(900)
    const topId15 = String(c15._order[0])
    c15.onCardTap({ currentTarget: { dataset: { id: topId15 } } })
    const detailEvt = (c15._events || []).filter((e) => e.name === 'carddetail').pop()
    if (!detailEvt || detailEvt.detail.lessonId !== 22) {
      console.log('[FAIL] 点开详情取错课次：期望 22，实际 ' + (detailEvt && detailEvt.detail && detailEvt.detail.lessonId)); bad++
    } else console.log('[OK] 翻页后点顶卡：打开的是当前顶卡课次（lessonId=22）')
  }

  console.log(bad ? '== ' + bad + ' 处问题 ==' : '== 页面与组件冒烟全部通过 ==')
  process.exit(bad ? 1 : 0)
})()
