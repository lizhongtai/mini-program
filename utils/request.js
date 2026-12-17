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
  if (loadingCount === 0) {
    try { wx.hideLoading({ fail() {} }) } catch (e) {}
  }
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
  if (!refreshToken || !accessToken) return Promise.reject({ __refreshFailed: true, message: '登录已过期，请重新登录' })
  _refreshPromise = rawRequest({
    url: '/api/auth/refresh',
    method: 'POST',
    data: { refreshToken }
  }).then((res) => {
    if (!res || !res.accessToken) {
      throw { __refreshFailed: true, message: '刷新令牌失败，请重新登录' }
    }
    wx.setStorageSync('access_token', res.accessToken)
    if (res.refreshToken) wx.setStorageSync('refresh_token', res.refreshToken)
    return true
  }).catch((err) => {
    throw Object.assign({ __refreshFailed: true }, err instanceof Error ? { message: err.message } : err)
  }).finally(() => {
    _refreshPromise = null
  })
  return _refreshPromise
}

function extractErrorMessage(rawData, statusCode, fallback) {
  let body = rawData
  if (typeof body === 'string') {
    const trimmed = body.trim()
    if (trimmed) {
      try {
        body = JSON.parse(trimmed)
      } catch (e) {
        // 非 HTML 的纯文本报错直接透传（截断过长响应）
        if (!/^<(!doctype|html)/i.test(trimmed)) {
          return trimmed.length > 120 ? trimmed.slice(0, 120) + '…' : trimmed
        }
        body = null
      }
    } else {
      body = null
    }
  }

  if (body && typeof body === 'object') {
    const direct = [body.message, body.msg, body.detail, body.error, body.errorMessage]
      .find((v) => typeof v === 'string' && v.trim())
    if (direct) return direct.trim()

    // ASP.NET Core ValidationProblemDetails: { title, errors: { Field: ['err1', ...] } }
    if (body.errors) {
      const list = []
      if (Array.isArray(body.errors)) {
        body.errors.forEach((it) => {
          if (typeof it === 'string' && it.trim()) list.push(it.trim())
          else if (it && typeof it.message === 'string' && it.message.trim()) list.push(it.message.trim())
        })
      } else if (typeof body.errors === 'object') {
        Object.keys(body.errors).forEach((k) => {
          const val = body.errors[k]
          if (Array.isArray(val)) {
            val.forEach((v) => { if (typeof v === 'string' && v.trim()) list.push(v.trim()) })
          } else if (typeof val === 'string' && val.trim()) {
            list.push(val.trim())
          }
        })
      }
      if (list.length) return list.slice(0, 2).join('；')
    }

    if (typeof body.title === 'string' && body.title.trim()) {
      return body.title.trim()
    }
    if (body.code !== undefined && body.code !== 0 && typeof body.data === 'string' && body.data.trim()) {
      return body.data.trim()
    }
  }

  if (statusCode === 403) return '无权限执行此操作'
  if (statusCode === 404) return '请求的资源不存在'
  if (statusCode === 429) return '操作过于频繁，请稍后再试'
  return fallback || ('请求失败 ' + statusCode)
}

function parseBody(rawData) {
  if (rawData && typeof rawData === 'object') return rawData
  if (typeof rawData === 'string') {
    try { return JSON.parse(rawData) || {} } catch (e) { return {} }
  }
  return {}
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
        const body = parseBody(res.data)
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data)
        } else if (res.statusCode === 401) {
          // 交由调用方的重试逻辑处理
          reject({ __unauthorized: true, message: extractErrorMessage(res.data, res.statusCode, '登录已过期') })
        } else if (body.code !== undefined && body.code !== 0) {
          reject(new Error(extractErrorMessage(res.data, res.statusCode, '请求失败')))
        } else {
          reject(new Error(extractErrorMessage(res.data, res.statusCode, '请求失败 ' + res.statusCode)))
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
  const showLoadingFlag = opts.loading !== false && !opts.silent
  if (showLoadingFlag) showLoading(opts.loadingText)
  const reqUrl = String(opts.url || '')
  // 登录与刷新令牌接口的 401 属于正常业务拒绝（如账号密码错、微信手机号未录入系统），直接透出真实原因，绝不刷新令牌或重刷登录页
  const isAuthEndpoint = /\/api\/auth\/(login|wechat-login|account-login|refresh)(\?|$)/i.test(reqUrl)
  const p = rawRequest(opts).catch((err) => {
    if (!err || !err.__unauthorized) throw err
    if (isAuthEndpoint) {
      throw new Error(err.message || '登录失败，请检查账号信息')
    }
    // 401：复用模块级单例刷新令牌后重试一次，避免并发刷新风暴
    return refreshTokenAndRetry().then(() => rawRequest(opts)).catch((e2) => {
      // 仅在刷新失败或重试仍返回 401 时才踢回登录页；普通业务/网络错误直接透传，避免单接口异常误踢
      if (e2 && (e2.__refreshFailed || e2.__unauthorized)) {
        forceReLogin(e2)
        throw new Error('登录已过期，请重新登录')
      }
      throw e2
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
    wx.removeStorageSync('mochi_role')
    wx.removeStorageSync('sk_active_child_id')
    wx.removeStorageSync('sk_weather_cache_v3')
    badge.clear()
    const app = getApp()
    if (app && app.globalData) {
      app.globalData.role = 'student'
      app.globalData.activeChildId = 0
      app.globalData.authed = false
    }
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
        const body = parseBody(res.data)
        if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
          resolve(body.data)
        } else if (res.statusCode === 401) {
          reject({ __unauthorized: true, message: extractErrorMessage(res.data, res.statusCode, '登录已过期') })
        } else {
          reject(new Error(extractErrorMessage(res.data, res.statusCode, '上传失败 ' + res.statusCode)))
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
      if (e2 && (e2.__refreshFailed || e2.__unauthorized)) {
        forceReLogin(e2)
        throw new Error('登录已过期，请重新登录')
      }
      throw e2
    })
  }).finally(() => {
    if (showLoadingFlag) hideLoading()
  })
}

module.exports = { request, http, upload, resetAuthState, BASE_URL }