/**
 * 收官台灯：老师结束「当天最后一节课」后的收工动效。
 *
 * 流程（约 7.6s，可点任意处提前关闭）：
 *   rise 620ms 台灯升起淡入 → light 点亮（灯泡 + 光锥 + 内壁暖黄）
 *   → pull 拉绳下拉 → out 熄灭（光退去、画面局部压暗）→ copy 短文浮现
 *
 * 素材：零外部图片，台灯全部由分层 CSS 渐变绘制（金属反射条 + 径向光晕），
 * 避免位图在小程序里的域名白名单与缩放失真问题。
 */

const haptic = require('../../utils/haptic')

const LINES = [
  ['最后一盏灯，可以关了', '今天讲了那么多话，这会儿可以什么都不说。'],
  ['今天的课，上完了', '嗓子哑了吧，先别急着说话，坐一会儿。'],
  ['灯灭了，人也该歇了', '从早上到现在，你几乎没坐下过。'],
  ['一整天，到这儿了', '累是真的，课上得好也是真的。'],
  ['收工', '剩下的明天再说，它跑不掉。'],
  ['粉笔放下，窗关好', '这一屋子安静，是今天给你的。'],
  ['今天够了', '不用再想明天的课，就今晚。'],
  ['你已经交卷了', '灯关上之前，先深呼吸一次。']
]

Component({
  options: {
    multipleSlots: true
  },

  properties: {
    show: {
      type: Boolean,
      value: false,
      observer(v) {
        if (v) this.play()
        else this.reset()
      }
    }
  },

  data: {
    phase: 'idle',
    mainLine: '',
    subLine: ''
  },

  lifetimes: {
    detached() {
      this.clearTimers()
    }
  },

  pageLifetimes: {
    hide() {
      this.clearTimers()
    }
  },

  methods: {
    clearTimers() {
      ;(this._timers || []).forEach((t) => clearTimeout(t))
      this._timers = []
    },

    reset() {
      this.clearTimers()
      this.setData({ phase: 'idle' })
    },

    /** 从话术池随机取一条，同一次播放不变 */
    pickLine() {
      const i = Math.floor(Math.random() * LINES.length)
      this.setData({ mainLine: LINES[i][0], subLine: LINES[i][1] })
    },

    play() {
      this.clearTimers()
      const i = Math.floor(Math.random() * LINES.length)
      this.setData({ mainLine: LINES[i][0], subLine: LINES[i][1], phase: 'rise' })
      this._timers = [
        setTimeout(() => this.setData({ phase: 'light' }), 620),
        setTimeout(() => this.setData({ phase: 'pull' }), 1240),
        setTimeout(() => this.setData({ phase: 'out' }), 1820),
        setTimeout(() => this.setData({ phase: 'copy' }), 2560),
        setTimeout(() => this.close(), 7600)
      ]
    },

    noop() {},

    onTap() {
      const now = Date.now()
      if (now - (this._lastTap || 0) < 300) return
      this._lastTap = now
      haptic.light()
      // 允许任意阶段轻点快速跳过或关闭，避免用户被锁定等待 2.5s
      if (this.data.phase === 'copy' || this.data.phase === 'out') {
        this.close()
      } else if (this.data.phase !== 'idle') {
        this.clearTimers()
        this.setData({ phase: 'copy' })
        this._timers = [setTimeout(() => this.close(), 3800)]
      }
    },

    close() {
      this.clearTimers()
      this.setData({ phase: 'idle' })
      this.triggerEvent('close')
    }
  }
})
