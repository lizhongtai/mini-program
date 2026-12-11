// 登录页角色：蓝色方圆大头（保留原版特写动画与小揪揪无接缝工艺，扩展丰富表情、眼神高光、腮红与 2.5D 脸部微视差）
Component({
  properties: {
    lookX: { type: Number, value: 0 },
    lookY: { type: Number, value: 0 },
    blinking: { type: Boolean, value: false },
    mouth: { type: String, value: 'smile' },
    brow: { type: String, value: 'normal' },
    eye: { type: String, value: 'open' },
    blush: { type: Boolean, value: false },
    tuftBounce: { type: Boolean, value: false },
    shakeHead: { type: Boolean, value: false },
    closeup: { type: Boolean, value: false }
  },
  data: {
    pupilStyle: '',
    faceStyle: ''
  },
  observers: {
    'lookX, lookY, closeup': function (x, y, c) {
      const kx = c ? 6 : 12
      const ky = c ? 4.5 : 9
      const pupilStyle = 'transform: translate3d(' + (x * kx).toFixed(1) + 'rpx,' + (y * ky).toFixed(1) + 'rpx,0)'
      // 常态下五官跟随视线做极轻柔的 2.5D 偏头微视差；特写态保持原始零偏移
      const faceStyle = c
        ? ''
        : 'transform: scale(1.12) translate3d(' + (x * 5.5).toFixed(1) + 'rpx,' + (y * 3.5).toFixed(1) + 'rpx,0)'
      if (pupilStyle !== this.data.pupilStyle || faceStyle !== this.data.faceStyle) {
        this.setData({ pupilStyle, faceStyle })
      }
    }
  }
})
