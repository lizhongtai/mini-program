/**
 * 四态 → 图标
 * rise 日出 / day 白天 / set 日落：三态共用 sun 系列图，
 * 靠外层 `orb-{{mode}}` 类名做视觉区分（日落用暖橙滤镜，见 wxss .orb-set）；
 * night 用 moon。
 */
var MAP = {
  rise: 'sunrise',
  day: 'sun',
  set: 'sun',
  night: 'moon'
}

Component({
  properties: {
    /**
     * 时段：rise 日出 / day 白天 / set 日落 / night 黑夜
     * 由 utils/sk.js 的 celestialMode() 按「本地月份 + 本地时刻」算出
     */
    mode: { type: String, value: 'day' }
  },
  data: {
    img: 'sun',
    paused: false
  },
  pageLifetimes: {
    show() {
      if (this.data.paused) this.setData({ paused: false })
    },
    hide() {
      if (!this.data.paused) this.setData({ paused: true })
    }
  },
  observers: {
    mode(v) {
      this.setData({ img: MAP[v] || 'sun' })
    }
  },
  lifetimes: {
    attached() {
      this.setData({ img: MAP[this.data.mode] || 'sun' })
    }
  }
})
