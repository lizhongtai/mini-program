/**
 * 二维码画布适配
 *
 * 问题：weapp.qrcode 内部按 `width / moduleCount` 算每模块尺寸，再 `ceil/floor` 取整。
 * 画布宽不是模块数的整数倍时，模块会在 4×4 / 5×4 / 4×5 / 5×5 之间交替，
 * 视觉上就是「大小不一、粘连、锯齿」，扫描成功率下降
 * （实测 67 字节内容 = 49 模块，画布 180 → 3.67px/模块）。
 *
 * 方案：按内容长度推定 moduleCount，把画布取成 `moduleCount × 整数倍`。
 *
 * 下表由**实测校准**（用假 ctx 跑库、统计 fillRect 次数反推 moduleCount），
 * 不是理论查表——理论容量表与库的实际分块有 1~2 字节偏差，会算错版本。
 */

// [最大字节数, 该区间对应的模块数]；按字节升序，命中即返回
const RANGES = [
  [23, 25],   // v2
  [24, 29],   // v3
  [34, 33],   // v4
  [44, 37],   // v5
  [58, 41],   // v6
  [64, 45],   // v7
  [84, 49],   // v8  ← teacherhub://attendance/{43字符 token} = 67 字节落在这里
  [98, 53],   // v9
  [119, 57],  // v10
  [137, 61],  // v11
  [155, 65],  // v12
  [177, 69],  // v13
  [194, 73],  // v14
  [250, 81],  // v16
  [280, 85],  // v17
  [9999, 89]  // v18+
]

/** 内容长度 → 二维码模块数（21, 25, 29 … 4n+17） */
function moduleCount(text) {
  const n = String(text || '').length
  for (let i = 0; i < RANGES.length; i++) {
    if (n <= RANGES[i][0]) return RANGES[i][1]
  }
  return 89
}

/**
 * 计算「每模块整数像素」的画布尺寸
 * @param {string} text 二维码内容
 * @param {number} target 期望显示尺寸（返回不超过它的最大整数倍尺寸）
 * @returns {{size:number, count:number, scale:number}}
 */
function fitSize(text, target) {
  const count = moduleCount(text)
  const t = target || 200
  let scale = Math.floor(t / count)
  if (scale < 2) scale = 2 // 内容特别长时保底 2px/模块
  return { size: count * scale, count, scale }
}

module.exports = { moduleCount, fitSize }
