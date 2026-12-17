/**
 * 环境与接口基址 —— 全项目唯一配置源
 *
 * 背景（真机调试最常见的坑）：
 *   localhost / 127.0.0.1 在手机上指向「手机自己」，不是你的电脑。
 *   开发者工具里能通是因为 IDE 把请求转发到了本机，真机没有这层转发。
 *   因此真机必须用「跑后端那台电脑的局域网 IP」，而且手机与电脑要在同一 Wi-Fi。
 *
 * 三档环境按小程序 envVersion 自动切换：
 *   develop（开发版）→ 开发者工具用 localhost；真机用 LAN_IP
 *   trial  （体验版）→ 正式域名
 *   release（正式版）→ 正式域名
 *
 * 临时改基址（真机联调免重新编译）：
 *   在开发者工具 Console 执行
 *     wx.setStorageSync('debug_base_url', 'http://192.168.1.23:5001')
 *   重进小程序即生效；清掉用 wx.removeStorageSync('debug_base_url')
 */

// ⚠️ 改成「运行后端的那台电脑」的局域网 IP（Windows: ipconfig；macOS: ifconfig | grep inet）
// 本机实测：192.168.2.34（与 MinIO 的 PublicEndpoint 同一台机，真机同 Wi-Fi 可直达）

//公司
const LAN_IP = '192.168.2.28'

//const LAN_IP = '192.168.2.33'
const PORT = 5001

const DEVTOOLS_HOST = 'http://localhost:' + PORT
const DEVICE_HOST = 'http://' + LAN_IP + ':' + PORT

// 正式线上 HTTPS 接口域名（与微信公众平台「服务器域名」保持一致）
const PROD_HOST = 'https://api.grettway.com'

function envVersion() {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop'
  } catch (e) {
    return 'develop'
  }
}

function platform() {
  try {
    return (wx.getSystemInfoSync && wx.getSystemInfoSync().platform) || ''
  } catch (e) {
    return ''
  }
}

const ENV = envVersion()
const ON_DEVTOOLS = platform() === 'devtools'

// 存储里的临时覆盖优先（真机联调免重编译）
function overrideHost() {
  try {
    return wx.getStorageSync('debug_base_url') || ''
  } catch (e) {
    return ''
  }
}

// 真机默认一律走正式线上 HTTPS 域名（避免微信审核真机/体验版 envVersion 返回 develop 时误连公司内网 IP 导致网络连接失败）
// 仅开发者工具开发态默认连本机 DEVTOOLS_HOST；如需真机连局域网，可在 Console 设置 debug_base_url
const BASE_URL = overrideHost()
  || (ON_DEVTOOLS && ENV === 'develop' ? DEVTOOLS_HOST : PROD_HOST)

const IS_LOCAL = /localhost|127\.0\.0\.1/.test(BASE_URL)

/**
 * 基址自检：真机上还用 localhost 时给出明确报错（而不是让人对着「网络连接失败」猜）。
 * @returns {boolean} true = 基址可用
 */
function assertBaseUrl() {
  if (!IS_LOCAL) return true
  if (ON_DEVTOOLS) return true
  console.error(
    '[config] 接口基址是 ' + BASE_URL + '，但当前运行在真机（' + (platform() || 'unknown') + '）。\n' +
    '真机上 localhost 指向手机自身，请求必然失败。\n' +
    '修复：把 utils/config.js 里的 LAN_IP 改成电脑的局域网 IP（如 192.168.1.23），\n' +
    '或临时执行 wx.setStorageSync(\'debug_base_url\', \'http://192.168.1.23:5001\') 后重进小程序。'
  )
  return false
}

module.exports = { BASE_URL, ENV, ON_DEVTOOLS, IS_LOCAL, LAN_IP, PORT, assertBaseUrl }
