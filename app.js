// GLT · SKETCHBOOK 手绘手账 · 原生小程序
// 登录页沿用 mochi-native 原版（依赖 Varela Round 字体），故启动时同样加载该字体。
App({
  globalData: {
    role: 'student',
    activeChildId: 0,
    // 未登录时为 false；登录成功后置 true 由 login 页写入
    authed: false
  },

  onLaunch() {
    // 登录页使用的圆体：与 mochi-native 完全一致的加载方式，失败静默降级
    wx.loadFontFace({
      global: true,
      family: 'Varela Round',
      source: 'url("https://cdn.jsdelivr.net/npm/@fontsource/varela-round@5.2.5/files/varela-round-latin-400-normal.woff2")',
      fail() {}
    })
    this.globalData.authed = !!wx.getStorageSync('access_token')
    try { require('./utils/theme').syncWindowBackground() } catch (e) {}
  },

  /** 页面内鉴权守卫：token 缺失时跳登录 */
  requireAuth() {
    if (wx.getStorageSync('access_token')) return true
    wx.reLaunch({ url: '/pages/auth/login/login' })
    return false
  }
})
