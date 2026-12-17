/** 兼容兜底入口：若外部直链或开发者工具编译模式直接打开本路由，自动转入单壳宿主 Tab 4 */
const sk = require('../../utils/sk')

Page({
  data: { _skBg: '' },
  onLoad() {
    sk.syncBg(this)
    wx.reLaunch({ url: '/pages/home/home?tab=4' })
  }
})
