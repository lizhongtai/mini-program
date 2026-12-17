/**
 * 主题载体组件（sk-theme）
 * ═══════════════════════════════════════════════════════════════════
 *
 * 【职责】
 *   1. 把「当前档位」翻译成根节点上的 class：
 *        跟随系统 → 不挂 class（交给 styles/sk-theme.wxss 的 @media 媒体查询）
 *        手动深色 → sk-theme-dark
 *        手动浅色 → sk-theme-light
 *      载体 class 的变量定义在 styles/sk-theme-carriers.wxss（app.wxss 引入），
 *      本组件用 apply-shared 让 app.wxss 的规则作用到组件内部根节点。
 *
 *   2. 内置一枚「CSS 探针」，把系统深浅回报给 JS：
 *      本工程刻意不开 app.json 的 darkmode（见 utils/theme.js 的说明），
 *      所以 wx.getSystemInfoSync().theme 恒为 undefined、wx.onThemeChange 也不触发。
 *      唯一可靠的读法是「让 CSS 的媒体查询产生一个可测量副作用」：
 *      探针高度在浅色 1px / 深色 3px，JS 用 SelectorQuery 读出来即可。
 *
 *   3. 把「内联楷体解码完了」翻译成根节点上的 sk-font-ready，
 *      用来放行页面入场淡入 —— 详见 methods.watchFont。
 *
 * 【为什么 JS 还需要知道系统深浅】
 *   CSS 变量只在 CSS 渲染管线里生效。canvas 2d 的 fillStyle（签到二维码）
 *   与原生弹层的 confirmColor（wx.showModal）都拿不到 var()，
 *   必须由 JS 主动取到「当前生效主题下的真实色值」—— 见 utils/theme.js 的镜像表。
 *
 * 【切换时为什么不闪】
 *   档位变化只改根节点上的一个 class → 整棵子树的变量在同一次样式重算里
 *   一起切换，不存在「先白后黑」的中间帧。
 */

const theme = require('../../utils/theme.js')

/* 楷体就绪探测的节奏。
   解码快慢随机型而异（字节已在包内，省掉下载，只剩 base64 还原 + woff2 解压 + 字形解析），
   所以这里不等固定时长，而是量到结果就走：
     · 每 50ms 比一次两枚探测节点的宽度，宽度一不等就说明楷体字形换上了；
     · 最多等 500ms —— 万一某台机型上两档宽度恰好一样（判不出差），也必须放行，
       闸门失灵的后果是「页面一直藏着」，比多闪一下严重得多。 */
const FONT_POLL_MS = 50
const FONT_CAP_MS = 300

/** 两枚探测节点（[0] 基准 monospace，[1] 'SK Kai' 打底 monospace）宽度是否已经分开 */
function fontSwapped(rects) {
  if (!Array.isArray(rects) || rects.length < 2) return false
  const a = rects[0] && rects[0].width
  const b = rects[1] && rects[1].width
  if (typeof a !== 'number' || typeof b !== 'number') return false
  return Math.abs(a - b) > 0.5
}

Component({
  data: {
    // 当前档位对应的载体 class（attached 时同步刷新并放行 themeReady，彻底杜绝手动深色首帧闪白）
    themeCls: theme.themeClass(),
    themeReady: false,
    // 直接放行首帧渲染，不再用 opacity:0 阻塞页面导致切页白屏闪动
    fontReady: true
  },

  lifetimes: {
    attached() {
      // 订阅档位变化 → 换 class（手动档切换的唯一入口）
      this._unsub = theme.subscribe(() => this.applyTheme())
      const cls = theme.themeClass()
      const patch = {}
      if (cls !== this.data.themeCls) patch.themeCls = cls
      if (!this.data.themeReady) patch.themeReady = true
      if (Object.keys(patch).length) this.setData(patch)
      theme.syncWindowBackground()
    },
    ready() {
      // 首帧布局完成后才量探针与字体宽度（attached 时节点未排版，读数无效）
      this._ready = true
      this.probeSystem()
      this.watchFont()
    },
    detached() {
      this._destroyed = true
      if (this._unsub) {
        this._unsub()
        this._unsub = null
      }
      this.stopFontWatch()
    }
  },

  pageLifetimes: {
    show() {
      // 切页/从后台切回时立刻同步主题 class 与原生窗口底色，杜绝夜间切 Tab 闪白
      this.applyTheme()
      theme.syncWindowBackground()
      // 从后台切回：媒体查询可能已变（transitionend 在后台不触发），重新量一次
      if (this._ready) this.probeSystem()
      // 定时器可能被后台节流掐掉过：回到前台补一次，别把页面留在按住状态
      this.watchFont()
    },
    hide() {
      this.stopFontWatch()
    }
  },

  methods: {
    /** 把当前档位写进根节点 class */
    applyTheme() {
      const cls = theme.themeClass()
      if (cls !== this.data.themeCls) this.setData({ themeCls: cls })
    },

    /**
     * 轮询「内联楷体是否已换上」→ 换上（或超时）后放行 .sk-in 入场淡入。
     * 意义：字体没解码完时楷体文字是透明的（font-display 的选择理由），
     * 让它趁页面还全黑时补上，用户看到的第一帧就是终态，而不是一跳。
     */
    watchFont() {
      if (this.data.fontReady || this._fontTimer || this._destroyed) return
      this._fontUntil = Date.now() + FONT_CAP_MS
      this.measureFont()
      this._fontTimer = setInterval(() => this.measureFont(), FONT_POLL_MS)
    },

    stopFontWatch() {
      if (this._fontTimer) {
        clearInterval(this._fontTimer)
        this._fontTimer = null
      }
    },

    measureFont() {
      if (this.data.fontReady) {
        this.stopFontWatch()
        return
      }
      // 超时判定放在这里、不放在回调里：页面还没可见时 SelectorQuery 的回调可能被丢，
      // 放行路径不能依赖它 —— 否则闸门失灵就不是「闪一下」而是「整页空着」。
      if (Date.now() >= this._fontUntil) {
        this.stopFontWatch()
        this.setData({ fontReady: true })
        return
      }
      this.createSelectorQuery()
        .selectAll('.sk-theme-fm')
        .boundingClientRect((rects) => {
          if (this.data.fontReady || this._destroyed) return
          if (!fontSwapped(rects)) return
          this.stopFontWatch()
          this.setData({ fontReady: true })
        })
        .exec()
    },

    /**
     * 量探针尺寸 → 得知系统是深是浅 → 写回 utils/theme.js 的缓存并广播。
     * 探针的 height 由 @media (prefers-color-scheme: dark) 决定：
     *   浅色 1px / 深色 3px
     */
    probeSystem() {
      const q = this.createSelectorQuery()
      q.select('.sk-theme-probe').boundingClientRect(rect => {
        if (this._destroyed || !rect || !rect.height) return
        theme.setSystemTheme(rect.height > 2)
      }).exec()
    },

    /**
     * 探针高度变化 = 系统主题变了（媒体查询重新求值 → 过渡 → transitionend）。
     * 注意：这是「系统主题变化」的唯一实时信号（不开 darkmode 时
     * wx.onThemeChange 不会触发）。
     */
    onProbeTransition() {
      this.probeSystem()
    }
  }
})
