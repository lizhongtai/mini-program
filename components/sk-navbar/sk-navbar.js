const { metrics } = require('../../utils/sk')

const _initM = metrics()

Component({
  options: { multipleSlots: true },
  data: {
    navTop: _initM.navTop,
    navHeight: _initM.navHeight,
    rightInset: _initM.rightInset
  },
  lifetimes: {
    attached() {
      const m = metrics()
      if (m.navTop !== this.data.navTop || m.navHeight !== this.data.navHeight || m.rightInset !== this.data.rightInset) {
        this.setData({ navTop: m.navTop, navHeight: m.navHeight, rightInset: m.rightInset })
      }
    }
  }
})
