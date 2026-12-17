// 接口清单 —— 与后端 src/TeacherHub.Api 的真实路由逐一对应（2026-10-11 核对 + 实测）
//
// 约定（后端 ApiResultFilter 统一包装）：
//   · 成功：HTTP 200 且 body.code === 0，业务数据在 body.data（request.js 已解包，页面直接拿 data）
//   · 分页数据：{ items, page, pageSize, total, totalPage }
//   · 失败：code !== 0 由 request.js 抛 Error(message)；HTTP 401 自动刷新令牌重试一次
//   · 枚举一律是数字（见下），页面展示文案由 utils/adapter.js 统一映射
//
// ⚠️ 路径勘误记录（旧版 api.js 与后端不一致，已全部修正，勿再写回）：
//   /api/homeworks/my            → /api/homeworks/todo
//   /api/parent/children         → /api/parents/my-children
//   /api/attendance/check-in|out → /api/attendance/sign-in|sign-out
//   /api/attendance/stats        → /api/attendance/statistics
//   /api/qrcodes/*               → /api/attendance/qrcode/*
//   /api/homework-submissions/*  → /api/homeworks/submissions/*
//   /api/students/dashboard/xxx  → /api/teacher/dashboard、/api/student/dashboard
//   PUT /api/schedules/rules     → POST /api/schedules/rules
const { http, upload } = require('./request')
const { BASE_URL } = require('./config')   // 仅文件上传（wx.uploadFile）需要拼完整地址

/**
 * 「原因」类字段归一化 —— 只接受字符串。
 *
 * ⚠️ 后端 CancelInput / LeaveInput 的 Reason 是 [Required] string，
 *    控制器用 [FromBody] 直接把请求体反序列化成该 DTO。若调用处误传
 *    { reason: 'xxx' } 这样的对象，最终 body 变成 {"reason":{"reason":"xxx"}}，
 *    反序列化就会报：
 *      "The JSON value could not be converted to System.String. Path: $.reason"
 *    （同批还会附带 "The input field is required."，因为 Reason 最终取不到值。）
 *    这里做一次兜底，兼容历史上误传对象的调用点。
 */
function normalizeReason(v) {
  if (typeof v === 'string') return v.trim()
  if (v && typeof v === 'object' && typeof v.reason === 'string') return v.reason.trim()
  return ''
}

/* ---------------- 鉴权 / 本人资料 ---------------- */
const auth = {
  /** 账号密码登录：{ account, password } → { accessToken, refreshToken, roles[], userType, teacherId, studentId, nickname, avatarUrl } */
  accountLogin: (account, password) => http.post('/api/auth/login', { account, password }),
  /** 微信登录：支持传对象 { code, phoneCode, nickname, avatarUrl } 或位置参数 (code, phoneCode, nickname, avatarUrl) */
  wechatLogin: (codeOrPayload, phoneCode, nickname, avatarUrl) => {
    const body = (codeOrPayload && typeof codeOrPayload === 'object')
      ? {
        code: codeOrPayload.code,
        phoneCode: codeOrPayload.phoneCode,
        nickname: codeOrPayload.nickname,
        avatarUrl: codeOrPayload.avatarUrl
      }
      : { code: codeOrPayload, phoneCode, nickname, avatarUrl }
    return http.post('/api/auth/wechat-login', body)
  },
  refresh: (refreshToken) => http.post('/api/auth/refresh', { refreshToken }, { loading: false }),
  logout: () => http.post('/api/auth/logout', {}, { loading: false }),
  /** 当前登录用户（含 roles/roleNames/userType/teacherId/studentId/nickname/avatarUrl） */
  me: () => http.get('/api/auth/me', null, { loading: false }),
  /** 修改本人资料（仅昵称 / 头像） */
  updateProfile: (payload) => http.put('/api/auth/profile', payload),
  /** 当前账号名下所有可切换的所属机构 */
  myTenants: () => http.get('/api/auth/my-tenants', null, { silent: true }),
  /** 切换当前所属机构：{ tenantId } → LoginResultDto */
  switchTenant: (tenantId) => http.post('/api/auth/switch-tenant', { tenantId }),
  // 兼容旧调用
  getMe: () => auth.me()
}

/* ---------------- 课表 ---------------- */
const schedule = {
  /** 列表：{ page,pageSize,from,to,courseId,studentId,teacherId,status } */
  list: (query) => http.get('/api/schedules', query),
  today: () => http.get('/api/schedules/today', null, { loading: false }),
  calendar: (from, to) => http.get('/api/schedules/calendar', { from, to }, { loading: false }),
  /** detail 静默加载：页面自带骨架，避免全局 loading 遮罩盖住签到等即时反馈 */
  detail: (id) => http.get('/api/schedules/' + id, null, { loading: false }),
  /** 开始上课（doc 30.4）：待上课 → 进行中；开始后学生才能扫码/自助签到 */
  start: (id) => http.post('/api/schedules/' + id + '/start'),
  create: (payload) => http.post('/api/schedules', payload),
  update: (id, payload) => http.put('/api/schedules/' + id, payload),
  /** 取消排课：reason 必填字符串（后端 CancelInput.Reason = [Required] string） */
  cancel: (id, reason) => http.post('/api/schedules/' + id + '/cancel', { reason: normalizeReason(reason) }),
  reschedule: (id, payload) => http.post('/api/schedules/' + id + '/reschedule', payload),
  /** 请假申请：家长可代孩子（传 studentId），学生本人不传 */
  leave: (id, reason, studentId) => http.post('/api/schedules/' + id + '/leave', { reason: normalizeReason(reason), studentId }),
  complete: (id) => http.post('/api/schedules/' + id + '/complete', {}),
  /** 请假记录：家长看自己孩子，老师看待审批 */
  leaveRequests: (query, status) => http.get('/api/schedules/leave-requests', Object.assign({ status }, query)),
  /** 请假审批（老师 / 管理员）：{ approved, approveRemark } */
  approveLeave: (requestId, approved, remark) =>
    http.post('/api/schedules/leave-requests/' + requestId + '/approve', { approved, approveRemark: remark }),
  rescheduleRecords: (query) => http.get('/api/schedules/reschedule-records', query),
  rules: () => http.get('/api/schedules/rules', null, { loading: false }),
  createRule: (payload) => http.post('/api/schedules/rules', payload),
  deleteRule: (id) => http.del('/api/schedules/rules/' + id)
}

/* ---------------- 学员 ---------------- */
const student = {
  list: (query) => http.get('/api/students', query),
  options: (keyword) => http.get('/api/students/options', { keyword }, { loading: false }),
  detail: (id) => http.get('/api/students/' + id),
  courses: (id) => http.get('/api/students/' + id + '/courses', null, { loading: false }),
  attendance: (id, query) => http.get('/api/students/' + id + '/attendance', query),
  homeworks: (id, query) => http.get('/api/students/' + id + '/homework', query),
  studyRecords: (id, query) => http.get('/api/students/' + id + '/study-records', query),
  /** 学员档案分析：服务端算指标 + AI 解读（不走意图路由） */
  studentAnalysis: (studentId) => http.post('/api/ai/student-analysis', { studentId: studentId }, { loading: false }),
  dashboard: () => http.get('/api/student/dashboard', null, { loading: false })
}

/* ---------------- 首页仪表盘（按角色） ---------------- */
const dashboard = {
  teacher: () => http.get('/api/teacher/dashboard', null, { loading: false }),
  student: () => http.get('/api/student/dashboard', null, { loading: false }),
  parent: (studentId) => http.get('/api/parent/dashboard', { studentId }, { loading: false })
}

/* ---------------- 作业 ---------------- */
const homework = {
  /** 老师/管理员视角列表 */
  list: (query) => http.get('/api/homeworks', query),
  /** 我的作业：学生不传 studentId；家长必须传自己孩子的 studentId */
  todo: (query) => http.get('/api/homeworks/todo', query),
  detail: (id, studentId) => http.get('/api/homeworks/' + id, { studentId }),
  /** 新建作业：{ title, content, courseId, scheduleId?, deadline?, scoreEnabled?, maxScore? }
   *  注意：创建入参里**没有** studentIds，布置给谁要用 assign 单独调 */
  create: (payload) => http.post('/api/homeworks', payload),
  /** 布置给学员：{ studentIds: [], deadline? } */
  assign: (id, studentIds, deadline) =>
    http.post('/api/homeworks/' + id + '/assign', { studentIds, deadline }),
  /** 学生提交作业：{ content, fileIds[] }；家长代交多带 studentId */
  submit: (id, payload) => http.post('/api/homeworks/' + id + '/submit', payload),
  /** 删除作业（老师/管理员）：整链软删，名单/提交/附件/反馈一并移除 */
  del: (id) => http.del('/api/homeworks/' + id),
  /** 作业附件上传（图片/视频/录音 → MinIO）：返回 FileDto { id, fileName, viewUrl, mimeType, size }。
   *  onProgress(percent) 上传进度回调（0~100）；opts.loading=false 静默（自定义进度 UI）。 */
  uploadFile: (filePath, onProgress, opts) =>
    upload('/api/files/upload', filePath, Object.assign({ onProgress: onProgress }, opts || {})),
  /** 标记完成：学生直接完成；家长须带 studentId */
  complete: (id, remark, studentId) =>
    http.post('/api/homeworks/' + id + '/complete', { remark, studentId }),
  submissions: (id) => http.get('/api/homeworks/' + id + '/submissions'),
  /** 老师批改：{ score, comment } */
  review: (submissionId, payload) =>
    http.post('/api/homeworks/submissions/' + submissionId + '/review', payload),
  // 兼容旧调用（旧名指向已废弃的 /api/homeworks/my）
  my: (query) => http.get('/api/homeworks/todo', query)
}

/* ---------------- 家长确认单 ---------------- */
const confirmApi = {
  list: (query) => http.get('/api/parent-confirmations', query),
  handle: (id, approved, remark) =>
    http.post('/api/parent-confirmations/' + id + '/handle', { approved, remark })
}

/* ---------------- 消息 / 订阅 ---------------- */
const message = {
  list: (query) => http.get('/api/messages', query),
  unreadCount: () => http.get('/api/messages/unread-count', null, { loading: false }),
  read: (id) => http.post('/api/messages/' + id + '/read', {}, { loading: false }),
  readAll: () => http.post('/api/messages/read-all', {}),
  subscriptions: () => http.get('/api/notification/subscriptions', null, { loading: false }),
  saveSubscriptions: (templateCodes) =>
    http.post('/api/notification/subscriptions', { templateCodes })
}

/* ---------------- 公告 ---------------- */
const notice = {
  list: (query) => http.get('/api/notices', query),
  detail: (id) => http.get('/api/notices/' + id),
  manage: (query, opts) => http.get('/api/notices/manage', query, opts),
  audienceOptions: () => http.get('/api/notices/audience-options', null, { loading: false }),
  /** 发布（管理员 / 老师）：{ title, content, targetRoles: [], isTop } */
  publish: (payload) => http.post('/api/notices', payload),
  revoke: (id) => http.del('/api/notices/' + id)
}

/* ---------------- 课程 ---------------- */
const course = {
  list: (query) => http.get('/api/courses', query),
  /** 下拉选项 [{ id, courseName, durationMinutes }]（排课 / 布置作业用） */
  options: () => http.get('/api/courses/options', null, { loading: false }),
  /** 课程统计（授课课次/出勤率/消耗课时等）；兼容 (from, to) 与 ({ from, to }) */
  statistics: (from, to) => {
    const query = (from && typeof from === 'object') ? from : { from, to }
    return http.get('/api/courses/statistics', query, { loading: false })
  },
  detail: (id) => http.get('/api/courses/' + id)
}

/* ---------------- 家长端 ---------------- */
const parent = {
  /** 我的孩子列表 [{ studentId, realName, grade, relation, remainingHours }] */
  children: () => http.get('/api/parents/my-children', null, { loading: false }),
  board: (studentId) => http.get('/api/parent/dashboard', { studentId }, { loading: false }),
  childHomeworks: (query) => http.get('/api/parent/homeworks', query),
  // 兼容旧名
  myChildren: () => http.get('/api/parents/my-children', null, { loading: false })
}

/* ---------------- 考勤 / 扫码签到 ---------------- */
/** 实时天气（后端代理心知，密钥不出服务端） */
const weather = {
  now: (query) => http.get('/api/weather/now', query, { loading: false })
}

const attendance = {
  /** 某课次签到名单 */
  bySchedule: (scheduleId) => http.get('/api/attendance/schedule/' + scheduleId),
  signIn: (payload) => http.post('/api/attendance/sign-in', payload),
  signOut: (payload) => http.post('/api/attendance/sign-out', payload),
  update: (id, payload) => http.put('/api/attendance/' + id, payload),
  statistics: (query) => http.get('/api/attendance/statistics', query, { loading: false }),
  /** 老师生成动态签到码：{ scheduleId, expireSeconds, maxUseCount } */
  createQr: (payload) => http.post('/api/attendance/qrcode', payload),
  /** 学生扫码解析：{ token } → { qrCodeId, scheduleId, courseName, canSign, message } */
  resolveQr: (token) => http.post('/api/attendance/qrcode/resolve', { token }),
  /** 学生扫码签到：{ token } */
  signQr: (token) => http.post('/api/attendance/qrcode/sign', { token }),
  disableQr: (qrCodeId) => http.post('/api/attendance/qrcode/disable', { qrCodeId }),
  qrDetail: (id) => http.get('/api/attendance/qrcode/' + id, null, { loading: false }),
  // 兼容旧名
  stats: (query) => http.get('/api/attendance/statistics', query, { loading: false }),
  checkIn: (payload) => http.post('/api/attendance/sign-in', payload),
  checkOut: (payload) => http.post('/api/attendance/sign-out', payload)
}

/* ---------------- 学习记录（课次备注 / 知识点） ---------------- */
const study = {
  list: (query, opts) => http.get('/api/study-records', query, opts),
  detail: (id) => http.get('/api/study-records/' + id),
  /** 新增学习记录（老师） */
  create: (payload) => http.post('/api/study-records', payload),
  update: (id, payload) => http.put('/api/study-records/' + id, payload),
  /**
   * 课次备注：按课次创建 / 更新（老师上完课填写）。
   * 入参：{ studentIds: [], summary, performance, weakness, nextPlan, rating }
   * ⚠️ 后端 ClassRecordInput 只认这些字段，**没有** tagIds —— 标签是独立的 /study-records/tags 字典
   */
  classRecord: (scheduleId, payload) => http.post('/api/study-records/class-record/' + scheduleId, payload),
  /** 知识标签字典（表现 / 薄弱 / 计划） */
  tags: (query) => http.get('/api/study-records/tags', query, { loading: false }),
  createTag: (payload) => http.post('/api/study-records/tags', payload)
}

/* ---------------- 文件上传（作业附件 / 头像） ---------------- */
// 后端是 multipart/form-data（IFormFile file），必须用 wx.uploadFile，不能走 JSON 请求
const file = {
  /**
   * 上传本地文件（wx.chooseMedia / chooseAvatar 拿到的临时路径）
   * @returns Promise<FileDto> —— 含 id/url 等，具体字段以 /api/files/{id} 为准
   */
  upload: (filePath, opts) => upload('/api/files/upload', filePath, Object.assign({ loading: false }, opts || {}))
}

/* ---------------- AI 助手（问答 · 代办双轨） ---------------- */
/**
 * ⚠️ 这里**只有 chat 一个会"写"的端点，而它不写业务库**：
 *    返回的代办卡只是「去哪个页面做什么」的描述，真正提交仍由原业务页面完成。
 *    不要在这里加 /api/schedules、/api/homeworks 之类的写方法给 AI 用。
 */
/* ---------------- 流式（SSE）----------------
 * 小程序没有 EventSource，只能用 wx.request 的 enableChunkReceived 拿「字节块」。
 * 两个坑，都在这里一次性处理掉，页面不必再管：
 *   ① **分块不等于分行**：一块可能切在多字节汉字中间，也可能一帧只到一半。
 *      所以先按 UTF-8 字符边界解出「完整的文本」，再按空行切帧。
 *   ② 老基础库没有 enableChunkReceived —— 这时 canStream() 返回 false，
 *      页面退回一次性请求。降级是显式的，不是「悄悄少一半功能」。
 */
function utf8CompleteLength(bytes) {
  // 返回「可安全解码的字节数」：末尾不完整的字符留到下一块
  let i = 0
  while (i < bytes.length) {
    const b = bytes[i]
    let need = 1
    if (b < 0x80) need = 1
    else if ((b & 0xe0) === 0xc0) need = 2
    else if ((b & 0xf0) === 0xe0) need = 3
    else if ((b & 0xf8) === 0xf0) need = 4
    else need = 1
    if (i + need > bytes.length) return i
    i += need
  }
  return i
}

function utf8Decode(bytes) {
  let out = ''
  let i = 0
  while (i < bytes.length) {
    const b = bytes[i]
    if (b < 0x80) {
      out += String.fromCharCode(b)
      i += 1
    } else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
      i += 2
    } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f))
      i += 3
    } else if (b >= 0xf0 && b < 0xf8 && i + 3 < bytes.length) {
      const cp =
        ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f)
      const v = cp - 0x10000
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
      i += 4
    } else {
      // 非法孤立续字节或越界首字节：按 1 字节安全跳过，避免数组越界与吞字节乱码
      out += '\uFFFD'
      i += 1
    }
  }
  return out
}

/**
 * 流式对话。事件：ack / interp / delta / card / done（服务端 AiController.ChatStream）。
 * @returns {{abort:Function}} 页面切走或用户点「停止」时调用
 */
function aiStream(message, conversationId, handlers) {
  const h = handlers || {}
  const token = wx.getStorageSync('access_token') || ''
  let rest = []        // 还没凑成完整字符的字节
  let buffer = ''      // 还没凑成完整帧的文本
  let closed = false

  const flushFrames = (isFinal) => {
    if (isFinal && buffer.indexOf('\r') >= 0) {
      buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    }
    let cut = buffer.indexOf('\n\n')
    while (cut >= 0) {
      const frame = buffer.slice(0, cut)
      buffer = buffer.slice(cut + 2)
      emitFrame(frame)
      cut = buffer.indexOf('\n\n')
    }
    if (isFinal && buffer.trim()) {
      emitFrame(buffer)
      buffer = ''
    }
  }

  const emitFrame = (frame) => {
    let name = 'message'
    const data = []
    frame.split('\n').forEach((line) => {
      if (line.indexOf('event:') === 0) name = line.slice(6).trim()
      else if (line.indexOf('data:') === 0) data.push(line.slice(5).trim())
    })
    if (data.length) {
      let payload = null
      try {
        payload = JSON.parse(data.join('\n'))
      } catch (e) {
        console.warn('[ai-sse] 丢弃坏帧 event=' + name + ' data=' + data.join('\n').slice(0, 200))
        payload = null
      }
      if (payload && h.onEvent) h.onEvent(name, payload)
    }
  }

  const feed = (chunk) => {
    const bytes = new Uint8Array(chunk)
    let merged = rest.length ? rest.concat(Array.prototype.slice.call(bytes)) : Array.prototype.slice.call(bytes)
    const safe = utf8CompleteLength(merged)
    if (safe > 0) {
      // 先拼接再统一归一化 CRLF/CR，处理 \r 与 \n 恰好跨分块切开的边界
      buffer += utf8Decode(merged.slice(0, safe))
      const tailCR = buffer.charAt(buffer.length - 1) === '\r'
      if (tailCR) {
        buffer = buffer.slice(0, -1).replace(/\r\n/g, '\n').replace(/\r/g, '\n') + '\r'
      } else {
        buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      }
      rest = merged.slice(safe)
      flushFrames(false)
    } else {
      rest = merged
    }
  }

  const task = wx.request({
    url: BASE_URL + '/api/ai/chat/stream',
    method: 'POST',
    data: { message, conversationId },
    timeout: 60000,
    responseType: 'arraybuffer',
    enableChunkReceived: true,
    header: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: token ? 'Bearer ' + token : ''
    },
    success(res) {
      if (closed) return
      closed = true
      if (res.statusCode === 401 && h.onUnauthorized) {
        h.onUnauthorized()
        return
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        if (h.onError) h.onError(new Error('助手暂时不可用（' + res.statusCode + '）'))
        return
      }
      // 关闭前冲刷末尾残留帧
      flushFrames(true)
      if (h.onEnd) h.onEnd()
    },
    fail(err) {
      if (closed) return
      closed = true
      if (h.onError) h.onError(new Error((err && err.errMsg) || '网络中断'))
    }
  })

  if (task && task.onChunkReceived) {
    task.onChunkReceived((res) => {
      if (closed) return
      feed(res.data)
    })
  }

  return {
    abort() {
      closed = true
      try {
        task.abort()
      } catch (e) {
        // 已经结束了，abort 失败无所谓
      }
    }
  }
}

const ai = {
  /** 对话（一次性）：{ message, conversationId } → { conversationId, reply, track, cards[], results[], failure, localOnly } */
  chat: (message, conversationId) =>
    http.post('/api/ai/chat', { message, conversationId }, { loading: false }),
  /** 当前角色的能力清单（只读工具 + 可代办事项） */
  capabilities: () => http.get('/api/ai/capabilities', null, { loading: false }),
  /** 首屏建议问法 */
  starters: () => http.get('/api/ai/starters', null, { loading: false }),
  /** 当前基础库是否支持分块接收（不支持时页面退回 chat） */
  canStream: () => {
    try {
      return wx.canIUse('request.object.enableChunkReceived')
    } catch (e) {
      return false
    }
  },
  stream: aiStream,
  /**
   * 确认执行（L1）：票是一次性的，连点两次只会执行一次。
   * 这是**唯一**一个由对话代为提交的入口，后端以当前用户身份转发原请求，审计照常落地。
   */
  confirm: (ticket, conversationId) =>
    http.post('/api/ai/actions/' + ticket + '/confirm', { conversationId }, { loading: false }),
  /** 放弃这张确认卡（用户改主意） */
  cancelTicket: (ticket, conversationId) =>
    http.post('/api/ai/actions/' + ticket + '/cancel', { conversationId }, { loading: false })
}

const poetry = {
  /** 每日一句话（由后端代理转发，带防缓存时间戳与防重复参数） */
  random: (exclude) => http.get('/api/poetry/random', {
    _t: Date.now(),
    exclude: exclude || ''
  }, { loading: false })
}

const points = {
  /** 学生积分总览：{ keyword?, onlyRedeemable? } */
  overview: (query) => http.get('/api/points/students', query, { loading: false }),
  /** 单个学生积分明细：{ page, pageSize } */
  records: (studentId, query) => http.get('/api/points/students/' + studentId + '/records', query, { loading: false }),
  /** 全部学员积分明细：{ studentId?, sourceType?, keyword?, page, pageSize } */
  allRecords: (query) => http.get('/api/points/records', query, { loading: false }),
  /** 手动加减分：{ studentId, points, remark } */
  adjust: (payload) => http.post('/api/points/adjust', payload),
  /** 兑换礼物（固定扣30分 + 学生签名）：{ studentId, giftName?, remark?, signatureUrl } */
  redeem: (payload) => http.post('/api/points/redeem', payload)
}

module.exports = {
  auth, schedule, student, dashboard, homework, confirmApi,
  message, notice, parent, attendance, study, file, course,
  weather, poetry, ai, points
}
