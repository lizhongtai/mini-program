// 登录页逻辑 —— 1:1 移植自 candy-cloud 编译产物 login.js
// 源：miniapp/candy-cloud/dist/build/mp-weixin/pages/auth/login.js
// 保留原版全部行为：时间轴驱动动画、随机闲置循环、settle 溶解、记住密码持久化、
// 跳转前清空账号密码（防真机转场期间泄露）、管理端账号拦截弹窗。
const { setRole, clearActiveChildId } = require('../../../utils/role')
const { auth: authApi } = require('../../../utils/api')
const { resetAuthState } = require('../../../utils/request')
const badge = require('../../../utils/badge')
const haptic = require('../../../utils/haptic')

const REMEMBER_KEY = 'cc-remember'   // 与原版一致

/** roles[] / userType 推导页面角色（'teacher'|'student'|'parent'），无法识别返回 '' */
function roleOf(d) {
  const roles = (d && d.roles) || []
  const has = (x) => roles.some((r) => String(r || '').toUpperCase() === x)
  if (has('TEACHER')) return 'teacher'
  if (has('PARENT')) return 'parent'
  if (has('STUDENT')) return 'student'
  const ut = d && d.userType
  if (ut === 3) return 'teacher'
  if (ut === 4) return 'student'
  if (ut === 5) return 'parent'
  return ''
}

// 开屏时间轴（毫秒 → 表情帧），逐帧对齐原版
const TL = [
  [200, { lookX: 0, lookY: 0 }],
  [280, { eye: 'squint', mouth: 'grin' }],
  [400, { eye: 'open', mouth: 'smile' }],
  [480, { lookX: .5, lookY: .5, mouth: 'small' }],
  [570, { lookX: 1, lookY: 0, brow: 'frown' }],
  [650, { closeup: true, mouth: 'y', brow: 'normal', lookX: .4, lookY: .1, phase: 'closeup' }]
]
// 特写抖动（735 → 1610ms，保留原版 26 帧 / 35ms 高频抽搐节奏，每帧眼球偏移整体收敛至原版约 85%）
const SHAKE = [
  [-.85, .17, 'normal'], [.85, -.34, 'raise'], [-.68, .43, 'frown'], [.77, -.51, 'normal'],
  [-.85, .26, 'raise'], [.6, -.26, 'frown'], [-.43, .43, 'normal'], [.34, -.43, 'raise'],
  [-.85, .51, 'frown'], [.85, -.34, 'normal'], [-.77, .26, 'raise'], [.68, -.51, 'frown'],
  [-.51, .34, 'normal'], [.43, -.43, 'raise'], [-.6, .34, 'frown'], [.77, -.26, 'normal'],
  [-.85, .43, 'raise'], [.51, -.34, 'frown'], [-.68, .26, 'normal'], [.34, -.43, 'raise'],
  [-.43, .43, 'frown'], [.68, -.26, 'normal'], [-.77, .34, 'raise'], [.85, -.43, 'frown'],
  [-.51, .26, 'normal'], [0, 0, 'normal']
]
// 闲置时的随机视线目标与神情组合
const LOOKS = [[0, 0], [1, 0], [-1, 0], [.7, .7], [-.7, .7], [.8, -.5], [-.8, -.5], [0, 1]]
const IDLE_FACES = [
  { eye: 'open', mouth: 'smile', brow: 'normal', blush: false },
  { eye: 'open', mouth: 'grin', brow: 'raise', blush: true },
  { eye: 'open', mouth: 'small', brow: 'normal', blush: false },
  { eye: 'open', mouth: 'cat', brow: 'normal', blush: false },
  { eye: 'wink', mouth: 'cat', brow: 'peek', blush: true },
  { eye: 'open', mouth: 'smile', brow: 'raise', blush: false }
]
// 戳一戳小人的 4 套俏皮彩蛋反应
const POKE_REACTIONS = [
  { eye: 'squint', mouth: 'grin', brow: 'raise', blush: true, lookX: 0, lookY: .1, bounce: true },
  { eye: 'wink', mouth: 'cat', brow: 'peek', blush: true, lookX: .15, lookY: .2, bounce: false },
  { eye: 'open', mouth: 'oh', brow: 'raise', blush: false, lookX: 0, lookY: -.25, bounce: true },
  { eye: 'happy', mouth: 'smile', brow: 'normal', blush: true, lookX: 0, lookY: .2, bounce: true }
]

Page({
  data: {
    phase: 'intro', settled: false, warm: false, reveal: false, fieldsOn: false,
    lookX: .3, lookY: .2, blinking: false, mouth: 'smile', brow: 'normal', eye: 'open',
    blush: false, tuftBounce: false, shakeHead: false,
    closeup: false, buddyStyle: '', sbh: 40,
    account: '', password: '', showPwd: false, pwdFocus: false,
    submitting: false, submittingType: '', remember: false, showDemo: false
  },

  onLoad() {
    this._timers = []
    this._done = false
    this._unloaded = false
    this._focusField = ''
    this._moodLockUntil = 0
    this._pokeIdx = -1
    let sbh = 40, winW = 375
    try {
      const win = (typeof wx.getWindowInfo === 'function') ? wx.getWindowInfo() : wx.getSystemInfoSync()
      sbh = (win && win.statusBarHeight) || 40
      winW = (win && (win.screenWidth || win.windowWidth)) || 375
    } catch (e) {}
    let showDemo = false
    try {
      const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
      if (info && info.miniProgram && info.miniProgram.envVersion === 'release') {
        showDemo = false
      }
    } catch (e) {}
    this.setData({ sbh, showDemo })

    // rpx → px 换算（与原版一致，避免 414/428 等宽机型上特写比例失真）
    const rpx = (winW || 375) / 750
    // 缩放原点：眼睛中心（距身体顶 270rpx）
    this._originY = 270 * rpx
    // 身体上缘 = 页面顶部（.buddy top:0，紫色贴顶布局）；放大 s 倍后要越过屏幕顶：
    // s > 1 + bodyTop/originY，再留 15% 余量；但不小于 2.35（视频特写构图）。
    // bodyTop 为 0 时该式即 2.35 —— 保留公式以便日后调整 top 值时自动适配。
    const bodyTopPx = sbh + 120 * rpx
    this._closeupScale = Math.max(2.35, 1.15 * (1 + bodyTopPx / this._originY))

    // 回填记住的账号密码（原版：启动即回填）。
    // 但值先存在内存里、等动画结束/表单挂载时再写入 data ——
    // 避免「记住密码」里的历史账号在开屏动画期间被渲染出来。
    this._saved = null
    try { this._saved = wx.getStorageSync(REMEMBER_KEY) || null } catch (e) {}
    if (this._saved && this._saved.account) {
      this.setData({ remember: true })
    }
    this._warmWxLoginCode()
  },

  onReady() {
    // ===== 开屏动画时间轴（与原版逐帧一致）=====
    this.later(() => { if (this._done) return; this.setData({ lookX: 0, lookY: 0 }) }, 200)
    this.later(() => { if (this._done) return; this.setData({ eye: 'squint', mouth: 'grin' }) }, 280)
    this.later(() => { if (this._done) return; this.setData({ eye: 'open', mouth: 'smile' }) }, 400)
    this.later(() => { if (this._done) return; this.setData({ lookX: .5, lookY: .5, mouth: 'small' }) }, 480)
    this.later(() => { if (this._done) return; this.setData({ lookX: 1, lookY: 0, brow: 'frown' }) }, 570)
    this.later(() => {
      if (this._done) return
      this.setData({
        closeup: true, mouth: 'y', brow: 'normal', lookX: .4, lookY: .1, phase: 'closeup',
        buddyStyle: this.buddyStyleOf('closeup')
      })
    }, 650)
    // 抖动：735 → 1610ms（原版 35ms 高频抽搐节奏）
    SHAKE.forEach(([lx, ly, br], i) => {
      this.later(() => {
        if (this._done) return
        this.setData({ lookX: lx, lookY: ly, brow: br })
      }, 735 + i * 35)
    })
    // 预渲染：抖动结束后（动画负荷最低的窗口）打开表单可见性，
    // 把首次绘制 + 布局的开销提前到这里，避免堆积到动画结束的那一刻。
    // 注意：此时表单仍是 opacity:0，且原生 input 尚未挂载 → 不会有内容穿透动画。
    this.later(() => { if (!this._done) this.setData({ warm: true }) }, 1660)
    this.later(() => {
      if (this._done) return
      this.setData({
        warm: true, closeup: false, mouth: 'smile', phase: 'settle',
        buddyStyle: this.buddyStyleOf('settle')
      })
    }, 2050)
    // 表单登场动画（淡入）：动画 2450ms 结束，此处 2130ms 开始，
    // 到 2370ms 淡入完成 —— 动画结束时表单已完整呈现，既有登场动画也没有等待。
    this.later(() => { if (!this._done) this.setData({ reveal: true }) }, 2130)
    // 原生组件（input）延迟挂载：等容器淡入到约 88% 再创建，
    // 既不会穿透动画，又只承担 2 个原生组件的创建成本（其余节点早已常驻预渲染）。
    //
    // 同帧置 settled —— 这是本次改动的唯一一处（需求：GLTTT 的消失时机对齐输入框弹出）：
    //   settled 同时驱动 .brand--off（底部大 GLTTT 淡出）与 .topbar--on（顶部小 GLTTT 浮现）。
    //   移植版原先把 settled 放在 finishIntro()（2450ms）里置位，于是输入框在 2260ms
    //   已经弹出、底部 GLTTT 却还杵在屏幕最底部，直到 2450ms 才开始淡出。
    //   现在提前到与输入框挂载同一帧 → 输入框弹出的瞬间，底部 GLTTT 开始退场，
    //   顶部 GLTTT 同步浮现（与原版「contentOn 一个变量统一控制」的编排一致，
    //   见 candy-cloud/src/pages/auth/login.vue：'topbar--on': contentOn / 'brand--off': contentOn）。
    //   动画本身（.brand 的 opacity .4s ease / .topbar 的 .48s ease .12s 位移）一概未改，
    //   只改了触发时刻。
    //
    // 二次调整：settled 与 fieldsOn 拆帧。需求「账号密码出现时 GLTTT 就要消失」
    //   意味着 2260ms 输入框挂载时，底部 GLTTT 的 .4s 淡出必须**已经走完**。
    //   故 settled 提前到 1850ms（= 2260 − 400ms 淡出时长，留 10ms 余量），
    //   1850ms 启动淡出 → 2250ms 归零 → 2260ms 输入框弹出时 GLTTT 已不可见。
    this.later(() => {
      if (!this._done) this.setData({ settled: true })
    }, 1850)
    this.later(() => {
      if (this._done || this._unloaded) return
      const patch = { fieldsOn: true }
      if (this._saved && this._saved.account && !this.data.account) {
        patch.account = this._saved.account
        patch.password = this._saved.password || ''
      }
      this.setData(patch)
    }, 2260)
    this.later(() => { if (!this._done && !this._unloaded) this.finishIntro() }, 2450)
  },

  /**
   * 团子内联样式（原版 computed buddyStyle）：
   * 始终写 transform-origin（眼睛中心 270rpx），仅 closeup 阶段叠加 scale。
   * 非 closeup 阶段的 scale(1) 由 CSS 的 .buddy--settle / .buddy--final 负责。
   */
  buddyStyleOf(phase) {
    const origin = 'transform-origin:50% ' + this._originY.toFixed(1) + 'px'
    return phase === 'closeup' ? origin + ';transform:scale(' + this._closeupScale + ')' : origin
  },

  /** 记录定时器，便于 finishIntro 统一清理 */
  later(fn, ms) {
    const id = setTimeout(fn, ms)
    this._timers.push(id)
    return id
  },

  /** 结束动画：回到常态并显示登录界面（原版 skipIntro / finishIntro 同源）
   *  warm / reveal / fieldsOn 一并置位 —— 正常情况下已在时间轴里提前触发，
   *  这里是兜底（用户中途点击 skipIntro 时立即完整显示，含记住的账号密码）。 */
  finishIntro() {
    if (this._done) return
    this._done = true
    for (let i = this._timers.length - 1; i >= 0; i--) clearTimeout(this._timers[i])
    this._timers = []
    const patch = {
      closeup: false, eye: 'open', mouth: 'smile', brow: 'normal',
      lookX: 0, lookY: .8, phase: 'final', settled: true, warm: true, reveal: true,
      fieldsOn: true, buddyStyle: this.buddyStyleOf('final')
    }
    // 回填记住的账号密码（仅当用户尚未抢先输入时回填，避免覆盖）
    if (this._saved && this._saved.account && !this.data.account) {
      patch.account = this._saved.account
      patch.password = this._saved.password || ''
    }
    this.setData(patch)
    this.startIdle()
  },

  skipIntro() { this.finishIntro() },
  noop() {},

  // ===== 闲置随机动画（在聚焦输入 / 明文密码暴露 / 互动报错反馈期间自动让路，零冲突）=====
  _hasVisiblePwd() {
    return !!(this.data.showPwd && (this._focusField === 'password' || this.data.password))
  },
  _isMoodBusy() {
    return !!(
      this._focusField ||
      this._hasVisiblePwd() ||
      this.data.submitting ||
      Date.now() < (this._moodLockUntil || 0)
    )
  },
  _triggerTuftBounce() {
    clearTimeout(this._tTuft)
    if (this._unloaded) return
    this.setData({ tuftBounce: false }, () => {
      if (this._unloaded) return
      this.setData({ tuftBounce: true })
      this._tTuft = setTimeout(() => {
        if (!this._unloaded) this.setData({ tuftBounce: false })
      }, 500)
    })
  },
  _triggerShakeHead() {
    clearTimeout(this._tShake)
    if (this._unloaded) return
    this.setData({ shakeHead: false }, () => {
      if (this._unloaded) return
      this.setData({ shakeHead: true })
      this._tShake = setTimeout(() => {
        if (!this._unloaded) this.setData({ shakeHead: false })
      }, 480)
    })
  },
  _restoreMood() {
    if (this._focusField === 'account') {
      this._applyAccountTrack(this.data.account)
    } else if (this._focusField === 'password' || this._hasVisiblePwd()) {
      this._applyPasswordMood()
    } else if (!this.data.submitting) {
      this.setData({ eye: 'open', mouth: 'smile', brow: 'normal', blush: false, lookX: 0, lookY: .6 })
    }
  },
  _holdReaction(patch, durationMs, opts) {
    const o = opts || {}
    this._moodLockUntil = Date.now() + durationMs
    clearTimeout(this._tReactReset)
    this.setData(patch)
    if (o.bounce) this._triggerTuftBounce()
    if (o.shake) this._triggerShakeHead()
    this._tReactReset = setTimeout(() => {
      this._restoreMood()
    }, durationMs)
  },

  startIdle() {
    if (this._idleRunning || this._unloaded) return
    this._idleRunning = true
    this.loopBlink()
    this.loopLook()
    this.loopFace()
  },

  stopIdle() {
    this._idleRunning = false
    ;[this._bt, this._bt2, this._bt3, this._bt4, this._lt, this._ft].forEach((t) => clearTimeout(t))
  },

  onHide() {
    this.stopIdle()
  },

  onShow() {
    if (this._done && !this._unloaded) this.startIdle()
    this._warmWxLoginCode()
  },
  rnd(a, b) { return Math.floor(Math.random() * (b - a + 1)) + a },
  loopBlink() {
    const canBlink = () => this.data.eye === 'open' || this.data.eye === 'peek' || this.data.eye === 'wink'
    const go = () => {
      this._bt = setTimeout(() => {
        if (canBlink()) {
          this.setData({ blinking: true })
          this._bt2 = setTimeout(() => {
            this.setData({ blinking: false })
            if (Math.random() < .25 && canBlink()) {
              this._bt3 = setTimeout(() => {
                this.setData({ blinking: true })
                this._bt4 = setTimeout(() => this.setData({ blinking: false }), 130)
              }, 150)
            }
            go()
          }, 140)
        } else {
          go()
        }
      }, this.rnd(2400, 5200))
    }
    go()
  },
  loopLook() {
    const go = () => {
      this._lt = setTimeout(() => {
        if (!this._isMoodBusy()) {
          const cur = LOOKS.findIndex((p) => p[0] === this.data.lookX && p[1] === this.data.lookY)
          let i = this.rnd(0, LOOKS.length - 1)
          if (i === cur) i = (i + this.rnd(1, LOOKS.length - 1)) % LOOKS.length
          this.setData({ lookX: LOOKS[i][0], lookY: LOOKS[i][1] })
        }
        go()
      }, this.rnd(1700, 3400))
    }
    go()
  },
  loopFace() {
    const go = () => {
      this._ft = setTimeout(() => {
        if (!this._isMoodBusy()) {
          const f = IDLE_FACES[this.rnd(0, IDLE_FACES.length - 1)]
          this.setData(f)
        }
        go()
      }, this.rnd(2900, 4800))
    }
    go()
  },

  onUnload() {
    this._done = true
    this._unloaded = true
    ;[
      this._bt, this._bt2, this._bt3, this._bt4, this._lt, this._ft,
      this._tTuft, this._tShake, this._tReactReset, this._tBlurDelay, this._tNav
    ].forEach((t) => clearTimeout(t))
    for (let i = this._timers.length - 1; i >= 0; i--) clearTimeout(this._timers[i])
  },

  // ===== 互动彩蛋：常态下轻点小人脸部触发俏皮回应 =====
  pokeBuddy() {
    if (this.data.phase !== 'final' || this.data.submitting) return
    haptic.light()
    // 密码输入/明文密码暴露期间不覆写闭眼或偷瞄表情，只轻轻弹一下小揪揪
    if (this._focusField === 'password' || this._hasVisiblePwd()) {
      this._triggerTuftBounce()
      return
    }
    this._pokeIdx = (this._pokeIdx + 1) % POKE_REACTIONS.length
    const r = POKE_REACTIONS[this._pokeIdx]
    this._holdReaction({
      eye: r.eye,
      mouth: r.mouth,
      brow: r.brow,
      blush: r.blush,
      lookX: r.lookX,
      lookY: r.lookY
    }, 1050, { bounce: r.bounce })
  },

  // ===== 表单情绪联动 =====
  _applyAccountTrack(val) {
    const len = String(val || '').length
    const lx = Math.max(-0.75, Math.min(0.85, -0.75 + len * 0.14))
    this.setData({
      eye: 'open',
      brow: 'normal',
      mouth: len > 0 ? 'smile' : 'small',
      blush: false,
      lookX: Number(lx.toFixed(2)),
      lookY: .95
    })
  },
  _applyPasswordMood() {
    if (this.data.showPwd) {
      // 明文密码暴露：左眼紧闭装没看 + 右眼悄悄掀缝斜瞄 + 高低眉 + 抿嘴偷笑，持续保持直到关闭明文
      const len = String(this.data.password || '').length
      const peekX = Math.max(0.25, Math.min(0.95, 0.35 + len * 0.05))
      this.setData({
        eye: 'peek',
        brow: 'peek',
        mouth: 'small',
        blush: true,
        lookX: Number(peekX.toFixed(2)),
        lookY: .96
      })
    } else {
      // 密文隐藏态：上下眼皮真正合拢闭眼 + 轻微偏头回避 + 脸颊淡红，持续保持直到离开密码框
      this.setData({
        eye: 'shy',
        brow: 'normal',
        mouth: 'small',
        blush: true,
        lookX: -.55,
        lookY: -.32
      })
    }
  },
  onAccountFocus() {
    clearTimeout(this._tBlurDelay)
    this._focusField = 'account'
    this._applyAccountTrack(this.data.account)
  },
  onPasswordFocus() {
    clearTimeout(this._tBlurDelay)
    this._focusField = 'password'
    this._applyPasswordMood()
  },
  onFieldBlur() {
    // 延迟 120ms 再处理失焦：防止点击右侧“明文/密文小眼睛”时先触发 blur 导致眼皮闪一下睁开
    clearTimeout(this._tBlurDelay)
    this._tBlurDelay = setTimeout(() => {
      this._focusField = ''
      if (this._hasVisiblePwd()) {
        this._applyPasswordMood()
      } else if (!this._isMoodBusy()) {
        this.setData({ eye: 'open', brow: 'normal', mouth: 'smile', blush: false, lookX: 0, lookY: .6 })
      }
    }, 120)
  },
  onAccountConfirm() {
    this.setData({ pwdFocus: true })
  },
  onAccount(e) {
    const v = e.detail.value
    if (this._focusField === 'account') {
      const len = String(v || '').length
      const lx = Math.max(-0.75, Math.min(0.85, -0.75 + len * 0.14))
      this.setData({
        account: v,
        eye: 'open',
        brow: 'normal',
        mouth: len > 0 ? 'smile' : 'small',
        blush: false,
        lookX: Number(lx.toFixed(2)),
        lookY: .95
      })
    } else {
      this.setData({ account: v })
    }
  },
  onPassword(e) {
    const v = e.detail.value
    if (this._focusField === 'password' || this.data.showPwd) {
      if (this.data.showPwd) {
        const len = String(v || '').length
        const peekX = Math.max(0.25, Math.min(0.95, 0.35 + len * 0.05))
        this.setData({
          password: v,
          eye: 'peek',
          brow: 'peek',
          mouth: 'small',
          blush: true,
          lookX: Number(peekX.toFixed(2)),
          lookY: .96
        })
      } else {
        this.setData({
          password: v,
          eye: 'shy',
          brow: 'normal',
          mouth: 'small',
          blush: true,
          lookX: -.55,
          lookY: -.32
        })
      }
    } else {
      this.setData({ password: v })
    }
  },
  togglePwd() {
    clearTimeout(this._tBlurDelay)
    clearTimeout(this._tReactReset)
    const nextShow = !this.data.showPwd
    this.setData({ showPwd: nextShow }, () => {
      if (nextShow) {
        // 打开明文：持续进入“左闭右掀缝”真实偷瞄态，不再定时自己睁开
        this._applyPasswordMood()
      } else if (this._focusField === 'password') {
        // 仍在密码框内关闭明文：立刻稳稳切回双眼物理合拢的礼貌闭眼态
        this._applyPasswordMood()
      } else {
        // 已在密码框外关闭明文：双眼眼皮舒缓睁开回到友好微笑
        this.setData({ eye: 'open', brow: 'normal', mouth: 'smile', blush: false, lookX: 0, lookY: .6 })
      }
    })
  },
  toggleRemember() {
    const next = !this.data.remember
    this.setData({ remember: next })
    if (next && !this._focusField) {
      this._holdReaction({
        eye: 'happy', brow: 'normal', mouth: 'smile', blush: true, lookX: -.3, lookY: .75
      }, 850)
    }
  },

  /** 演示账号一键填充（与原版一致的三组账号 + 惊喜笑眼反馈） */
  useDemo(e) {
    const role = e.currentTarget.dataset.r
    const acc = role === 'teacher' ? '13900000000'
      : role === 'parent' ? '13600000000'
        : '13700000000'
    haptic.light()
    this._focusField = ''
    this.setData({ account: acc, password: 'TeacherHub@2026' })
    this._holdReaction({
      eye: 'happy', brow: 'raise', mouth: 'grin', blush: true, lookX: 0, lookY: .45
    }, 1150, { bounce: true })
  },

  _showErrorMood(msg, silentToast) {
    haptic.light()
    this._focusField = ''
    this._holdReaction({
      eye: 'open', brow: 'sad', mouth: 'pout', blush: false, lookX: 0, lookY: .2
    }, 1150, { shake: true })
    if (!silentToast) wx.showToast({ title: msg, icon: 'none' })
  },

  handleAccountLogin() {
    if (this.data.submitting) return
    const acc = this.data.account.trim()
    if (!acc) { this._showErrorMood('请输入账号'); return }
    if (!this.data.password) { this._showErrorMood('请输入密码'); return }
    this._focusField = ''
    this.setData({
      submitting: true,
      submittingType: 'account',
      eye: 'open', brow: 'raise', mouth: 'oh', blush: false, lookX: 0, lookY: -.25
    })
    authApi.accountLogin(acc, this.data.password)
      .then((res) => {
        const role = this.saveSession(res)
        const ok = this.gotoHome(role, true)
        if (!ok && !this._unloaded) this.setData({ submitting: false, submittingType: '' })
      })
      .catch((err) => {
        if (this._unloaded) return
        this._showErrorMood((err && err.message) || '登录失败')
        this.setData({ submitting: false, submittingType: '' })
      })
  },

  /**
   * 保存会话令牌与本人信息。
   * 角色来自后端真实响应：roles[]（TEACHER/STUDENT/PARENT）或 userType（3/4/5）。
   * 必须先校验角色合法性再落盘 Token，避免管理端账号污染本地会话。
   * @returns {string} 推导出的角色（'teacher'|'student'|'parent'，识别失败为 ''）
   */
  saveSession(res) {
    const d = (res && (res.accessToken || res.userType || res.roles)) ? res : ((res && res.data) || {})
    const role = roleOf(d)
    if (!role) return ''
    // 切换账号前清理旧账号业务缓存（角标、选中孩子、天气/搜索等）
    try {
      badge.clear()
      clearActiveChildId()
      wx.removeStorageSync('sk_weather_cache_v3')
    } catch (e) {}
    const at = d.accessToken || d.access_token || d.token
    const rt = d.refreshToken || d.refresh_token
    if (at) wx.setStorageSync('access_token', at)
    if (rt) wx.setStorageSync('refresh_token', rt)
    wx.setStorageSync('user_info', {
      userId: d.userId != null ? d.userId : (d.id != null ? d.id : 0),
      tenantId: d.tenantId != null ? d.tenantId : 0,
      phone: d.phone || '',
      userType: d.userType != null ? d.userType : 0,
      teacherId: d.teacherId != null ? d.teacherId : 0,
      studentId: d.studentId != null ? d.studentId : 0,
      nickname: d.nickname || '',
      avatarUrl: d.avatarUrl || '',
      roles: d.roles || []
    })
    setRole(role)
    try {
      const app = getApp()
      if (app && app.globalData) {
        app.globalData.authed = true
      }
    } catch (e) {}
    resetAuthState()
    return role
  },

  /** 静默预热 wx.login code（仅作降级兜底，真正提交时优先取最新 code 避免过期） */
  _warmWxLoginCode() {
    const now = Date.now()
    if (this._wxCode && this._wxCodeAt && now - this._wxCodeAt < 240000) return
    if (typeof wx.login !== 'function') return
    wx.login({
      success: (r) => {
        if (!this._unloaded && r && r.code) {
          this._wxCode = r.code
          this._wxCodeAt = Date.now()
        }
      }
    })
  },

  /** 微信快捷登录：通过 button[open-type=getPhoneNumber] 唤起官方手机号选择并免密登录 */
  onWechatPhoneLogin(e) {
    if (this.data.submitting) return
    const detail = (e && e.detail) || {}
    const phoneCode = detail.code || ''
    const errMsg = String(detail.errMsg || '')
    if (!phoneCode) {
      if (/deny|cancel/i.test(errMsg)) {
        wx.showToast({ title: '已取消手机号授权', icon: 'none' })
        return
      }
      if (/fail/i.test(errMsg)) {
        wx.showToast({ title: '已取消手机号授权', icon: 'none' })
        return
      }
      this._showErrorMood('未能获取微信手机号，请使用账号密码登录')
      return
    }
    this._doWechatLogin(phoneCode)
  },

  /** 兼容旧事件名 */
  handleWechatPhoneLogin(e) {
    this.onWechatPhoneLogin(e)
  },

  handleWechatLogin() {
    if (this.data.submitting) return
    this._doWechatLogin('')
  },

  _doWechatLogin(phoneCode) {
    this._focusField = ''
    this.setData({
      submitting: true,
      submittingType: 'wechat',
      eye: 'open', brow: 'raise', mouth: 'oh', blush: false, lookX: 0, lookY: -.25
    })
    const submitWithCode = (code) => {
      if (!code) {
        if (this._unloaded) return
        this._showErrorMood('微信登录失败，请稍后重试')
        this.setData({ submitting: false, submittingType: '' })
        return
      }
      // code 为一次性凭证，使用后立即清空预热缓存
      this._wxCode = ''
      this._wxCodeAt = 0
      authApi.wechatLogin({ code, phoneCode })
        .then((res) => {
          const role = this.saveSession(res)
          const ok = this.gotoHome(role, false)
          if (!ok && !this._unloaded) this.setData({ submitting: false, submittingType: '' })
        })
        .catch((err) => {
          if (this._unloaded) return
          const msg = (err && err.message) || '该手机号未在系统中注册，无法快捷登录'
          this._showErrorMood(msg, true)
          wx.showModal({
            title: '快捷登录失败',
            content: msg,
            showCancel: false
          })
          this.setData({ submitting: false, submittingType: '' })
          this._warmWxLoginCode()
        })
    }
    wx.login({
      success: (r) => {
        const freshCode = r && r.code
        if (freshCode) {
          submitWithCode(freshCode)
          return
        }
        const fallbackCode = (this._wxCode && this._wxCodeAt && Date.now() - this._wxCodeAt < 240000) ? this._wxCode : ''
        submitWithCode(fallbackCode)
      },
      fail: () => {
        const fallbackCode = (this._wxCode && this._wxCodeAt && Date.now() - this._wxCodeAt < 240000) ? this._wxCode : ''
        if (fallbackCode) {
          submitWithCode(fallbackCode)
          return
        }
        if (this._unloaded) return
        this._showErrorMood('微信登录失败，请稍后重试')
        this.setData({ submitting: false, submittingType: '' })
      }
    })
  },

  /**
   * 登录成功后的收尾（原版 gotoHome）：
   * ① 仅账号密码登录时按 remember 写入/清除本地存储（微信一键登录不覆盖已记住账号）
   * ② 角色校验失败时不落盘并弹窗提示，返回 false 解锁按钮
   * ③ 成功后保持 submitting=true 防止 360ms 转场期内二次提交
   * @param {string} role saveSession 返回的角色
   * @param {boolean} isAccountLogin 是否为账号密码登录
   * @returns {boolean} 是否进入跳转流程
   */
  gotoHome(role, isAccountLogin) {
    if (!role) {
      this._holdReaction({
        eye: 'open', brow: 'frown', mouth: 'pout', blush: false, lookX: 0, lookY: .2
      }, 1200, { shake: true })
      wx.showModal({
        title: '无法进入小程序',
        content: '当前账号不是老师 / 学生 / 家长身份，请使用小程序对应账号登录，或前往管理后台。',
        showCancel: false
      })
      return false
    }
    if (isAccountLogin) {
      if (this.data.remember && this.data.account) {
        try {
          wx.setStorageSync(REMEMBER_KEY, { account: this.data.account, password: this.data.password })
        } catch (e) {}
      } else if (!this.data.remember) {
        try { wx.removeStorageSync(REMEMBER_KEY) } catch (e) {}
      }
    }
    this.setData({ account: '', password: '' })
    haptic.light()
    this._moodLockUntil = Date.now() + 2000
    this.setData({ eye: 'happy', brow: 'raise', mouth: 'grin', blush: true, lookX: 0, lookY: .15 })
    this._triggerTuftBounce()
    setRole(role)
    wx.showToast({ title: '登录成功', icon: 'success' })
    clearTimeout(this._tNav)
    this._tNav = setTimeout(() => {
      if (!this._unloaded) wx.reLaunch({ url: '/pages/home/home' })
    }, 360)
    return true
  }
})