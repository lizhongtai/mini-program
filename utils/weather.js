/**
 * 实时天气 · 小程序端（后端代理版）
 *
 * 流程：微信模糊定位（wx.getFuzzyLocation）→ 调自家后端 /api/weather/now?lat&lng
 *   · 私钥只保存在后端配置（Weather:SeniverseKey），小程序端不持有任何密钥
 *   · 定位被拒/失败 → 直接走后端默认链（张家港坐标 → 苏州），不拿旧城市名反查
 *   · 城市名一律用后端给的地级市；为空时由首页落「苏州」（见 home.js loadWeather）
 *   · 30 分钟缓存（成功才缓存），节省接口额度
 *
 * 前提（一次性配置）：
 *   · app.json 已声明 requiredPrivateInfos: ["getFuzzyLocation"] 与 permission.scope.userFuzzyLocation
 *   · 微信公众平台「用户隐私保护指引」需勾选「位置信息」
 */
const { weather: weatherApi } = require('./api')

// v3：后端改为返回地级市（v2 缓存里可能是「张家港」这种县级市，必须作废）
const CACHE_KEY = 'sk_weather_cache_v3'
const TTL = 30 * 60 * 1000
let _inflight = null
// 定位失败时不传 location：后端默认链 = 张家港（坐标反查）→ 苏州

/** 心知天气现象 → 天体模式（供 sk-celestial 使用） */
function kindOf(text) {
  const t = String(text || '')
  if (/雷/.test(t)) return 'thunder'
  if (/雪/.test(t)) return 'snow'
  if (/雨/.test(t)) return 'rain'
  if (/雾|霾/.test(t)) return 'fog'
  if (/阴/.test(t)) return 'overcast'
  if (/云/.test(t)) return 'cloudy'
  return 'sunny'
}

/** 取模糊定位（静默失败）：resolve {lat,lng} 或 null */
function getLocation() {
  return new Promise((resolve) => {
    if (!wx || typeof wx.getFuzzyLocation !== 'function') {
      resolve(null)
      return
    }
    wx.getFuzzyLocation({
      type: 'wgs84',
      success: (res) => resolve({ lat: res.latitude, lng: res.longitude }),
      fail: (err) => {
        console.warn('[weather] 模糊定位不可用', err && err.errMsg)
        resolve(null)
      }
    })
  })
}

/**
 * 拉取实时天气。
 * resolve: { ok:true, city, text, temp, kind } | { ok:false, error }
 * 永不 reject。
 */
async function fetchNow(force) {
  if (_inflight) return _inflight
  _inflight = doFetch(force).catch((e) => {
    console.warn('[weather] 未捕获异常', e && e.message)
    return { ok: false, error: '天气加载失败' }
  }).finally(() => {
    _inflight = null
  })
  return _inflight
}

async function doFetch(force) {
  // 命中缓存
  if (!force) {
    try {
      const c = wx.getStorageSync(CACHE_KEY)
      if (c && c.at && Date.now() - c.at < TTL && c.ok) {
        return Object.assign({}, c, { cached: true })
      }
    } catch (e) { /* 忽略 */ }
  }

  // 1) 定位
  const loc = await getLocation()
  const query = loc ? { lat: loc.lat, lng: loc.lng } : null

  // 2) 调后端（定位失败就不传参，交给后端默认链）
  try {
    // 定位成功用坐标；失败则不传参（后端默认链：张家港坐标 → 苏州）。
    // 注意：不能拿心知返回的城市名（如「张家港」）当 location 反查——
    // 心知城市库没有县级市名称键，会返回 403（误导为「密钥无效」）。
    const data = await weatherApi.now(query || {})
    const r = data || {}
    const hasVal = !!(r.text || r.temperature != null)
    if (!hasVal) {
      return { ok: false, error: '暂无天气数据' }
    }
    const out = {
      ok: true,
      // 只信后端这一次的答案（地级市）。旧缓存城市名可能是县级市，不再回填。
      city: r.city || '',
      text: r.text || '',
      temp: r.temperature != null ? String(r.temperature) : '--',
      kind: kindOf(r.text),
      at: Date.now()
    }
    try {
      wx.setStorageSync(CACHE_KEY, out)
    } catch (e) { /* 忽略 */ }
    return out
  } catch (e) {
    const msg = (e && e.message) || '天气加载失败'
    console.warn('[weather] 后端天气接口失败', msg)
    return { ok: false, error: msg }
  }
}

module.exports = { fetchNow, kindOf }
