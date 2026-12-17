Component({
  properties: {
    size: { type: String, value: 'md' }, // sm | md | lg
    mood: { type: String, value: 'idle' } // idle | thinking | talking | happy | error
  },
  data: {
    paused: false
  },
  pageLifetimes: {
    show() {
      if (this.data.paused) this.setData({ paused: false })
    },
    hide() {
      if (!this.data.paused) this.setData({ paused: true })
    }
  }
})
