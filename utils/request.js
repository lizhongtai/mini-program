// 统一请求封装
// 后端约定（与 candy-cloud 一致）：HTTP 200 且 body.code === 0 才算成功，
// code !== 0 视为业务失败并把 message 抛出；HTTP 401 触发令牌刷新后重试一次。
//
// 接口基址统一由 utils/config.js 维护（按环境 + 平台自动切换）：
//   · 开发者工具 → http://localhost:5001
//   · 真机（开发版）→ http://<电脑局域网 IP>:5001
//   · 体验版 / 正式版 → 已备案 HTTPS 域名
// ⚠️ 真机上 localhost 指向手机自身，请求必然失败（真机调试连不上的常见原因）。
const { BASE_URL, assertBaseUrl } = require('./config')
const badge = require('./badge')

// 启动自检：真机 + localhost 时打印可执行的修复指引
assertBaseUrl()

const TIMEOUT = 12000

let loadingCount = 0
let _reLogging = false
let _refreshPromise = null
// 并发请求时只在第一个请求开始时展示 loading，最后一个结束时关闭
function showLoading(text) {
  loadingCount++
  if (loadingCount === 1) wx.showLoading({ title: text || '加载中', mask: true })
}
function hideLoading() {
  loadingCount = Math.max(0, loadingCount - 1)
  if (loadingCount === 0) wx.hideLoading()
}

function toUrl(url, query) {
  if (!query) return url
  const pairs = []
  Object.keys(query).forEach((k) => {
    const v = query[k]
    if (v === undefined || v === null || v === '') return
    pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(v))
  })
  if (!pairs.length) return url
  return url + (url.indexOf('?') > -1 ? '&' : '?') + pairs.join('&')
}

function refreshTokenAndRetry() {
  if (_refreshPromise) return _refreshPromise
  const refreshToken = wx.getStorageSync('refresh_token')
  const accessToken = wx.getStorageSync('access_token')
  if (!refreshToken || !accessToken) return Promise.reject(new Error('登录已过期，请重新登录'))
  _refreshPromise = rawRequest({
    url: '/api/auth/refresh',
    method: 'POST',
    data: { refreshToken }
  }).then((res) => {
    wx.setStorageSync('access_token', res.accessToken)
    if (res.refreshToken) wx.setStorageSync('refresh_token', res.refreshToken)
    return true
  }).finally(() => {
    _refreshPromise = null
  })
  return _refreshPromise
}

function rawRequest(options) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('access_token') || ''
    wx.request({
      url: toUrl(BASE_URL + (options.url || ''), options.query),
      method: options.method || 'GET',
      data: options.data || {},
      timeout: TIMEOUT,
      header: Object.assign(
        { 'Content-Type': 'application/json', Authorization: token ? 'Bearer ' + token : '' },
        options.header || {}
      ),
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data)
        } else if (res.statusCode === 401) {
          // 交由调用方的重试逻辑处理
          reject({ __unauthorized: true, message: body.message || '登录已过期' })
        } else if (body.code !== undefined && body.code !== 0) {
          reject(new Error(body.message || '请求失败'))
        } else {
          reject(new Error(body.message || '请求失败 ' + res.statusCode))
        }
      },
      fail() {
        reject(new Error('网络连接失败，请检查网络'))
      }
    })
  })
}

const request = (options) => {
  const opts = options || {}
  const showLoadingFlag = opts.loading !== false
  if (showLoadingFlag) showLoading(opts.loadingText)
  const p = rawRequest(opts).catch((err) => {
    if (!err || !err.__unauthorized) throw err
    // 401：复用模块级单例刷新令牌后重试一次，避免并发刷新风暴
    return refreshTokenAndRetry().then(() => rawRequest(opts)).catch((e2) => {
      // 续期链路不可用（后端 /api/auth/refresh 依赖 Redis）时，
      // 旧逻辑会把错误抛回页面，首页于是只剩一张空卡、看不出发生了什么。
      // 这里显式清登录态并送回登录页，保证「为什么没数据」是可解释的。
      forceReLogin(e2)
      throw new Error('登录已过期，请重新登录')
    })
  })
  return p.finally(() => {
    if (showLoadingFlag) hideLoading()
  })
}

/** 登录成功时由登录页显式复位状态，保证二次过期仍能正常拉回登录页 */
function resetAuthState() {
  _reLogging = false
  _refreshPromise = null
}

/** 清登录态并回登录页（同一会话只跳一次，避免多个并发请求重复 reLaunch） */
function forceReLogin(err) {
  if (_reLogging) return
  _reLogging = true
  console.error('[request] 登录态失效：' + ((err && err.message) || 'unknown'))
  try {
    wx.removeStorageSync('access_token')
    wx.removeStorageSync('refresh_token')
    wx.removeStorageSync('user_info')
    wx.removeStorageSync('sk_weather_cache_v3')
    badge.clear()
  } catch (e) {}
  setTimeout(() => {
    wx.reLaunch({
      url: '/pages/auth/login/login',
      complete: () => {
        setTimeout(() => { _reLogging = false }, 1200)
      }
    })
  }, 200)
}

const http = {
  get: (url, query, opts) => request(Object.assign({}, opts, { url, method: 'GET', query })),
  post: (url, data, opts) => request(Object.assign({}, opts, { url, method: 'POST', data })),
  put: (url, data, opts) => request(Object.assign({}, opts, { url, method: 'PUT', data })),
  del: (url, data, opts) => request(Object.assign({}, opts, { url, method: 'DELETE', data }))
}

function rawUpload(url, filePath, o) {
  return new Promise((resolve, reject) => {
    assertBaseUrl()
    const token = wx.getStorageSync('access_token') || ''
    const task = wx.uploadFile({
      url: toUrl(BASE_URL + url, o.query),
      filePath: filePath,
      name: o.name || 'file',
      header: Object.assign(
        token ? { Authorization: 'Bearer ' + token } : {},
        o.header || {}
      ),
      formData: o.formData || {},
      success(res) {
        let body = {}
        try { body = JSON.parse(res.data || '{}') } catch (e) { body = {} }
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data)
        } else if (res.statusCode === 401) {
          reject({ __unauthorized: true, message: body.message || '登录已过期' })
        } else {
          reject(new Error(body.message || ('上传失败 ' + res.statusCode)))
        }
      },
      fail() {
        reject(new Error('网络连接失败，请检查网络'))
      }
    })
    if (o.onProgress && task && task.onProgressUpdate) {
      task.onProgressUpdate((p) => o.onProgress(p.progress || 0))
    }
  })
}

/** 附件上传（wx.uploadFile）：返回后端统一 {code,message,data} 里的 data（FileDto）。
 *  onProgress(percent) 可选；opts.loading 传 false 可静默（自定义进度 UI 场景）。
 *  支持 HTTP 401 自动续期并重试上传一次。 */
function upload(url, filePath, opts) {
  const o = opts || {}
  const showLoadingFlag = o.loading !== false
  if (showLoadingFlag) showLoading('上传中…')
  return rawUpload(url, filePath, o).catch((err) => {
    if (!err || !err.__unauthorized) throw err
    return refreshTokenAndRetry().then(() => rawUpload(url, filePath, o)).catch((e2) => {
      forceReLogin(e2)
      throw new Error('登录已过期，请重新登录')
    })
  }).finally(() => {
    if (showLoadingFlag) hideLoading()
  })
}

module.exports = { request, http, upload, resetAuthState, BASE_URL }