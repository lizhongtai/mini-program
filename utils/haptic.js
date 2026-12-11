/**
 * 分级触觉反馈封装（全站交互统一入口）
 *  - light  : 轻点反馈（切 Tab / 翻叠卡 / 选日期 / 切分类 / 开关）
 *  - medium : 确认反馈（签到成功 / 批改盖章 / 确认排课 / 发送消息）
 *  - heavy  : 强提示反馈（危险操作确认 / 表单校验报错）
 *
 * 所有调用均做安全容错，模拟器或不支持震动的机型静默降级，不影响任何业务逻辑。
 */

function vibrate(type) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: type || 'light' })
    }
  } catch (e) {}
}

module.exports = {
  light() { vibrate('light') },
  medium() { vibrate('medium') },
  heavy() { vibrate('heavy') }
}
