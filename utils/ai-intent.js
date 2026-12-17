/**
 * 跨页参数交接占位桩（AI 功能暂缓上线期间保留接口兼容，避免各页面 require 报错）
 */
function set() {}
function takeFor() { return null }
function forPage() { return false }
function describe() { return '' }
function greet() { return null }

module.exports = { set, takeFor, forPage, describe, greet }
