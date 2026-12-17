const api = require('../../utils/api')
const tabNav = require('../../utils/tab-nav')
const adapter = require('../../utils/adapter')
const haptic = require('../../utils/haptic')
const aiIntent = require('../../utils/ai-intent')
const roleUtil = require('../../utils/role')
const { safeBottom } = require('../../utils/sys')

const MAX_KEEP = 24
const TIME_GAP_MS = 5 * 60 * 1000

/** 主包 tab 页：只能 switchTab（navigateTo 会报 "can not navigateTo a tabbar page"） */
const TAB_PAGES = {
  '/pages/home/home': 1,
  '/pages/schedule/schedule': 1,
  '/pages/homework/homework': 1,
  '/pages/notice/notice': 1,
  '/pages/mine/mine': 1
}

/** 直达表：后端已经在 ids 里点明了具体那一条，直接落详情页 */
const DIRECT_BY_ACTION = {
  'feedback.write': { page: '/pages/lesson-note/lesson-note', id: 'schedule' }
}
const DIRECT_BY_ANCHOR = {
  lesson: { page: '/pages/lesson-detail/lesson-detail', id: 'schedule' },
  homework: { page: '/pages/hw-detail/hw-detail', id: 'homework' }
}

let seq = 0
const nextId = (p) => p + Date.now() + '_' + ++seq

/** 按当前登录账号与角色隔离本地缓存键，防止切换账号/演示角色/多家长时串历史记录 */
function storageKeys() {
  let r = 'student'
  let tid = '0'
  let uid = '0'
  try {
    r = (roleUtil.getRole && roleUtil.getRole()) || wx.getStorageSync('mochi_role') || 'student'
    const info = wx.getStorageSync('user_info') || {}
    tid = info.tenantId != null ? String(info.tenantId) : '0'
    uid = info.userId || info.teacherId || info.studentId || info.phone || info.nickname || '0'
  } catch (e) {}
  const scope = String(tid) + '_' + String(r) + '_' + String(uid)
  return {
    msgKey: 'ai_chat_history_' + scope,
    convKey: 'ai_chat_conv_' + scope
  }
}

/** 格式化消息时间分隔标签（如 "10:32"） */
function formatClock(ts) {
  const d = new Date(ts || Date.now())
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return hh + ':' + mm
}

/**
 * 轻量安全 Markdown 片段解析：支持 **加粗** 与 `行内代码`
 * 直接拆分为原生 <text> 片段数组，零 XSS、无 rich-text 字体割裂。
 */
function parseRichSegments(text) {
  const src = String(text || '')
  if (!src || (src.indexOf('**') < 0 && src.indexOf('`') < 0)) return []
  const segs = []
  const re = /(\*\*([^*\n]+)\*\*|`([^`\n]+)`)/g
  let last = 0
  let m
  while ((m = re.exec(src))) {
    if (m.index > last) segs.push({ t: src.slice(last, m.index) })
    if (m[2] !== undefined) segs.push({ t: m[2], b: true })
    else if (m[3] !== undefined) segs.push({ t: m[3], c: true })
    last = re.lastIndex
  }
  if (last < src.length) segs.push({ t: src.slice(last) })
  return segs
}

Page({
  data: {
    messages: [],
    draft: '',
    sending: false,
    confirming: false,
    conversationId: '',
    starters: [],
    helloTitle: '我是 AI 小助手',
    helloSub: '课表、课时、出勤、作业，问一句就有答案。',
    helloMood: 'idle',
    leadExpanded: false,
    localOnly: false,
    safeBottom: 0,
    keyboardHeight: 0
  },

  onLoad() {
    this._epoch = 0
    this._lastScrollAt = 0
    this._keys = storageKeys()
    this.setData({ safeBottom: safeBottom() })
    this.restore()
    this.loadStarters()
    this._startExpiryTicker()
  },

  onShow() {
    this._startExpiryTicker()
  },

  onHide() {
    clearInterval(this._tExpiry)
    this._tExpiry = null
  },

  onUnload() {
    this._epoch += 1
    clearTimeout(this._deltaTimer)
    this._deltaTimer = null
    this._pendingDelta = null
    this.abortStream()
    clearTimeout(this._tPoke)
    clearTimeout(this._tScroll)
    clearInterval(this._tExpiry)
  },

  onKeyboardHeightChange(e) {
    const h = Math.max(0, Number((e && e.detail && e.detail.height) || 0))
    if (h !== this.data.keyboardHeight) {
      this.setData({ keyboardHeight: h })
      if (h > 0) this.scrollToEnd(false)
    }
  },

  /* ---------------- 数据准备 ---------------- */

  restore() {
    let messages = []
    let conversationId = ''

    try {
      const cached = wx.getStorageSync(this._keys.msgKey)
      if (Array.isArray(cached)) messages = cached
      conversationId = wx.getStorageSync(this._keys.convKey) || ''
    } catch (e) {
      messages = []
    }

    messages = messages
      .filter((m) => !(m.pending && !m.text))
      .map((m) => {
        const blocks = Array.isArray(m.blocks)
          ? m.blocks.map((b) => Object.assign({}, b, {
              segs: parseRichSegments(b.text),
              cards: this.decorate(b.cards)
            }))
          : []
        return Object.assign({}, m, {
          pending: false,
          streaming: false,
          acting: false,
          stageText: '',
          blocks,
          cards: this.decorate(m.cards)
        })
      })

    this.setData({ messages, conversationId })
    if (messages.length) this.scrollToEnd(true)
  },

  loadStarters() {
    api.ai
      .starters()
      .then((list) => {
        if (Array.isArray(list) && list.length) {
          this.setData({ starters: list })
        }
      })
      .catch(() => {
        this.setData({ starters: ['今天有几节课', '这周课表给我看看', '有哪些作业还没批'] })
      })
  },

  persist() {
    try {
      const keep = this.data.messages.slice(-MAX_KEEP).map((m) => {
        const copy = Object.assign({}, m)
        // segs 为派生字段，不落盘以节省 Storage 空间
        if (Array.isArray(copy.blocks)) {
          copy.blocks = copy.blocks.map((b) => {
            const bc = Object.assign({}, b)
            delete bc.segs
            return bc
          })
        }
        return copy
      })
      wx.setStorageSync(this._keys.msgKey, keep)
      wx.setStorageSync(this._keys.convKey, this.data.conversationId || '')
    } catch (e) {}
  },

  /** 每 25 秒刷新一次确认卡的剩余有效时间，避免过期后仍误显示“3 分钟内有效” */
  _startExpiryTicker() {
    clearInterval(this._tExpiry)
    this._tExpiry = setInterval(() => {
      const msgs = this.data.messages
      if (!msgs || !msgs.length) return
      let changed = false
      const next = msgs.map((m) => {
        if (!Array.isArray(m.blocks)) return m
        let mChanged = false
        const blocks = m.blocks.map((b) => {
          if (!Array.isArray(b.cards)) return b
          let bChanged = false
          const cards = b.cards.map((c) => {
            if (c.type !== 'confirm' || !c.confirm || !c.confirm.expiresAt) return c
            const info = this.expiresMeta(c.confirm.expiresAt)
            if (info.text !== c.confirm.expiresText || info.expired !== c.confirm.expired) {
              bChanged = true
              return Object.assign({}, c, {
                confirm: Object.assign({}, c.confirm, {
                  expiresText: info.text,
                  expired: info.expired
                })
              })
            }
            return c
          })
          if (!bChanged) return b
          mChanged = true
          return Object.assign({}, b, { cards })
        })
        if (!mChanged) return m
        changed = true
        return Object.assign({}, m, { blocks })
      })
      if (changed) this.setData({ messages: next })
    }, 25000)
  },

  /* ---------------- 互动辅助 ---------------- */

  toggleLead() {
    if (!this.data.messages.length) return
    this.setData({ leadExpanded: !this.data.leadExpanded })
  },

  pokeBot() {
    haptic.light()
    clearTimeout(this._tPoke)
    this.setData({ helloMood: 'happy' })
    this._tPoke = setTimeout(() => {
      this.setData({ helloMood: 'idle' })
    }, 900)
  },

  resetChat() {
    if (!this.data.messages.length) return
    haptic.light()
    this._epoch += 1
    this.abortStream()
    this.setData({
      messages: [],
      conversationId: '',
      sending: false,
      leadExpanded: false
    })
    try {
      wx.removeStorageSync(this._keys.msgKey)
      wx.removeStorageSync(this._keys.convKey)
    } catch (e) {}
    wx.showToast({ title: '已开启新对话', icon: 'none' })
  },

  copyReply(e) {
    const mid = e.currentTarget.dataset.mid
    const m = this.data.messages.find((x) => x.id === mid)
    if (!m) return
    const parts = Array.isArray(m.blocks) && m.blocks.length
      ? m.blocks.map((b) => b.text).filter(Boolean)
      : (m.text ? [m.text] : [])
    const raw = parts.join('\n\n').replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1')
    if (!raw) return
    haptic.light()
    wx.setClipboardData({
      data: raw,
      success: () => wx.showToast({ title: '已复制', icon: 'none' })
    })
  },

  /* ---------------- 发送 / 停止 / 流式引擎 ---------------- */

  onInput(e) {
    this.setData({ draft: e.detail.value || '' })
  },

  quickAsk(e) {
    const text = (e.currentTarget.dataset.t || '').trim()
    if (!text || this.data.sending) return
    this.setData({ draft: text })
    this.send()
  },

  stopGenerate() {
    if (!this.data.sending) return
    haptic.light()
    const aid = this._activeAid
    const question = this._activeQuestion || ''
    this._epoch += 1
    this.abortStream()

    const idx = this.findMessageIndex(aid)
    if (idx >= 0) {
      const m = this.data.messages[idx]
      const hasAny = Boolean(
        (m && m.text) ||
        (m && m.cards && m.cards.length) ||
        (m && Array.isArray(m.blocks) && m.blocks.some((b) => (b.text && b.text.trim()) || (b.cards && b.cards.length)))
      )
      if (!hasAny) {
        // 还没吐出任何内容时停止：移除空占位气泡，画面干净不留白
        const messages = this.data.messages.slice()
        messages.splice(idx, 1)
        this.setData({ messages, sending: false })
      } else {
        const key = 'messages[' + idx + ']'
        this.setData({
          [key + '.pending']: false,
          [key + '.streaming']: false,
          [key + '.stageText']: '',
          [key + '.hasCopyText']: Boolean(this.currentText(aid).trim()),
          [key + '.failure']: {
            kind: 'stopped',
            text: '已停止生成，上面是已经收到的部分。',
            fatal: false,
            retry: question
          },
          sending: false
        })
      }
    } else {
      this.setData({ sending: false })
    }
    this._activeAid = ''
    this.persist()
  },

  send() {
    const text = (this.data.draft || '').trim()
    if (!text || this.data.sending) return

    const now = Date.now()
    const prev = this.data.messages.length ? this.data.messages[this.data.messages.length - 1] : null
    const showTime = !prev || !prev.ts || (now - prev.ts) > TIME_GAP_MS

    const uid = nextId('u')
    const aid = nextId('a')
    const epoch = ++this._epoch
    this._activeAid = aid
    this._activeQuestion = text

    const messages = this.data.messages.concat([
      {
        id: uid,
        role: 'user',
        text: text,
        ts: now,
        timeLabel: showTime ? formatClock(now) : '',
        cards: [],
        suggestions: []
      },
      {
        id: aid,
        role: 'ai',
        question: text,
        ts: now,
        text: '',
        blocks: [],
        interpretation: '',
        stageText: '正在连接助手…',
        cards: [],
        suggestions: [],
        failure: null,
        streaming: false,
        pending: true
      }
    ])

    this.setData({ messages, draft: '', sending: true })
    haptic.light()
    this.scrollToEnd(true)

    if (!api.ai.canStream()) {
      this.sendOnce(text, aid, epoch)
      return
    }

    this.sendStream(text, aid, epoch)
  },

  /** 一次性请求（降级路径 & 401 自动续期回退路径） */
  sendOnce(text, aid, epoch) {
    api.ai
      .chat(text, this.data.conversationId)
      .then((data) => {
        if (epoch !== this._epoch) return
        this.applyResult(aid, data || {}, text)
      })
      .catch((err) => {
        if (epoch !== this._epoch) return
        this.applyError(aid, err, text)
      })
      .then(() => {
        if (epoch !== this._epoch) return
        this.afterTurn()
      })
  },

  /** 流式请求：ack → interp → stage → delta(blockIndex) → card(blockIndex) → done / error */
  sendStream(text, aid, epoch) {
    const blockTexts = {}
    const self = this

    this.stream = api.ai.stream(text, this.data.conversationId, {
      onEvent(name, data) {
        if (epoch !== self._epoch) return

        if (name === 'ack') {
          if (data.conversationId) self.setData({ conversationId: data.conversationId })
          if (data.reset) {
            wx.showToast({ title: '已为你开启新会话', icon: 'none' })
          }
          return
        }

        if (name === 'stage') {
          self.patchMessageFields(aid, {
            stageText: data.label || '正在处理…',
            pending: true
          })
          return
        }

        if (name === 'interp') {
          self.patchMessageFields(aid, {
            interpretation: data.interpretation || '',
            stageText: data.interpretation ? '已理解 · ' + data.interpretation : '已理解 · 正在整理结果…',
            pending: true,
            streaming: true
          })
          return
        }

        if (name === 'delta') {
          const bi = Number(data.blockIndex) || 0
          blockTexts[bi] = (blockTexts[bi] || '') + (data.text || '')
          self._queueStreamDelta(aid, bi, blockTexts[bi])
          return
        }

        if (name === 'card') {
          self._flushStreamDelta()
          const bi = Number(data.blockIndex) || 0
          self.applyStreamCards(aid, bi, self.decorate(data.cards))
          self.scrollToEnd(false)
          return
        }

        if (name === 'error') {
          self._flushStreamDelta()
          self.stream = null
          const partial = self.currentText(aid)
          self.patchMessageFields(aid, {
            pending: false,
            streaming: false,
            stageText: '',
            failure: {
              kind: data.kind || 'server',
              text: data.message || '这条没答完，重试一次试试',
              fatal: !partial,
              retry: text
            }
          })
          self.afterTurn()
          return
        }

        if (name === 'done') {
          self._flushStreamDelta()
          self.applyResult(aid, data || {}, text)
          self.afterTurn()
        }
      },

      onUnauthorized() {
        if (epoch !== self._epoch) return
        // token 过期：无感切走一次 http.post('/api/ai/chat')，借 request.js 完成 401 静默续期并拿到结果
        self.stream = null
        self.sendOnce(text, aid, epoch)
      },

      onError(err) {
        if (epoch !== self._epoch) return
        self._flushStreamDelta()
        const partial = self.currentText(aid)
        self.stream = null
        self.patchMessageFields(aid, {
          pending: false,
          streaming: false,
          stageText: '',
          failure: {
            kind: 'broken',
            text: partial
              ? '连接中断了，上面是已经收到的部分。点「继续」我接着答。'
              : ((err && err.message) || '没能连上助手'),
            fatal: !partial,
            retry: text
          }
        })
        self.afterTurn()
      },

      onEnd() {
        if (epoch !== self._epoch) return
        self.stream = null
        const m = self.data.messages.find((x) => x.id === aid)
        if (m && (m.streaming || m.pending)) {
          const partial = self.currentText(aid)
          self.patchMessageFields(aid, {
            pending: false,
            streaming: false,
            stageText: '',
            failure: {
              kind: 'broken',
              text: partial
                ? '回答到这里就断了，上面是已经收到的部分。'
                : '这条回答没送完就断了，点「继续」我再问一次。',
              fatal: !partial,
              retry: text
            }
          })
          self.afterTurn()
        }
      }
    })
  },

  abortStream() {
    if (this.stream && this.stream.abort) {
      this.stream.abort()
      this.stream = null
    }
  },

  applyResult(aid, data, question) {
    const results = Array.isArray(data.results) && data.results.length ? data.results : null

    const blocks = results
      ? results.map((r) => ({
          text: r.reply || '',
          segs: parseRichSegments(r.reply || ''),
          interpretation: r.interpretation || '',
          cards: this.decorate(r.cards),
          skipped: r.skipped || ''
        }))
      : [
          {
            text: data.reply || '',
            segs: parseRichSegments(data.reply || ''),
            interpretation: data.interpretation || '',
            cards: this.decorate(data.cards),
            skipped: ''
          }
        ]

    const failure = data.failure
      ? {
          kind: data.failure.kind || 'unknown',
          text: data.failure.text || '',
          fatal: Boolean(data.failure.fatal),
          retry: data.failure.retryMessage || question || ''
        }
      : null

    const blank =
      !failure &&
      !(Array.isArray(data.suggestions) && data.suggestions.length) &&
      blocks.every((b) => !b.text && !(b.cards && b.cards.length) && !b.skipped && !b.interpretation)

    const idx = this.findMessageIndex(aid)
    if (idx < 0) return
    const key = 'messages[' + idx + ']'
    const nextMsg = Object.assign({}, this.data.messages[idx], {
      text: blocks[0].text,
      hasCopyText: blocks.some((b) => Boolean(b.text && b.text.trim())),
      blocks: blocks,
      interpretation: blocks[0].interpretation,
      cards: blocks[0].cards,
      suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      failure: blank
        ? {
            kind: 'empty',
            text: '这次没能组织出答案（内容空着）。换个说法再问一次，或点下面的按钮。',
            fatal: true,
            retry: question || ''
          }
        : failure,
      pending: false,
      streaming: false,
      stageText: '',
      error: ''
    })

    this.setData({
      [key]: nextMsg,
      conversationId: data.conversationId || this.data.conversationId,
      localOnly: Boolean(data.localOnly)
    })
  },

  applyError(aid, err, question) {
    const msg = (err && err.message) || '没能连上助手'
    this.patchMessageFields(aid, {
      pending: false,
      streaming: false,
      stageText: '',
      error: '',
      failure: {
        kind: 'server',
        text: msg,
        fatal: true,
        retry: question || ''
      }
    })
  },

  afterTurn() {
    this.stream = null
    this._activeAid = ''
    this.setData({ sending: false })
    this.persist()
    this.scrollToEnd(true)
  },

  /* ---------------- 失败重试 / 断流继续 ---------------- */

  retryAsk(e) {
    const text = (e.currentTarget.dataset.t || '').trim()
    if (!text || this.data.sending) return
    this.setData({ draft: text })
    this.send()
  },

  /* ---------------- 确认卡（L1：精准按 bi+ci 替换） ---------------- */

  runConfirm(e) {
    const ds = e.currentTarget.dataset || {}
    const ticket = ds.ticket
    const mid = ds.mid
    const bi = Number(ds.bi) || 0
    const ci = Number(ds.ci) || 0

    if (!ticket || this.data.sending || this.data.confirming) return

    const epoch = this._epoch
    this.setData({ confirming: true })
    wx.showLoading({ title: '执行中', mask: true })

    api.ai
      .confirm(ticket, this.data.conversationId)
      .then((res) => {
        wx.hideLoading()
        if (epoch !== this._epoch) return
        const data = res || {}
        if (data.ok) {
          haptic.medium()
          this.replaceCard(mid, bi, ci, this.receiptCard(data))
          wx.showToast({ title: data.message || '已完成', icon: 'none' })
        } else {
          haptic.heavy()
          this.replaceCard(mid, bi, ci, {
            type: 'empty',
            title: '没有执行',
            subtitle: data.message || '这个操作现在做不了'
          })
          wx.showToast({ title: data.message || '没有执行', icon: 'none' })
        }
      })
      .catch((err) => {
        wx.hideLoading()
        if (epoch !== this._epoch) return
        const msg = (err && err.message) || '执行失败，请稍后在原页面操作'
        this.replaceCard(mid, bi, ci, { type: 'empty', title: '没有执行', subtitle: msg })
        wx.showToast({ title: msg, icon: 'none' })
      })
      .then(() => {
        if (epoch !== this._epoch) return
        this.setData({ confirming: false })
        this.persist()
      })
  },

  dropConfirm(e) {
    haptic.light()
    const ds = e.currentTarget.dataset || {}
    const ticket = ds.ticket
    const mid = ds.mid
    const bi = Number(ds.bi) || 0
    const ci = Number(ds.ci) || 0

    this.replaceCard(mid, bi, ci, { type: 'empty', title: '已放弃', subtitle: '这张卡不会再执行任何操作' })
    if (ticket) {
      api.ai.cancelTicket(ticket, this.data.conversationId).catch(() => {})
    }
    this.persist()
  },

  receiptCard(data) {
    const facts = Array.isArray(data.facts) ? data.facts : []
    const rows = facts.map((f) => ({ label: f.label, value: f.value }))
    return {
      type: 'receipt',
      title: data.message || '已完成',
      subtitle: data.title || '',
      rows: rows
    }
  },

  /** 精准替换指定消息、指定段落 bi 下的第 ci 张卡（修复多意图误替换其他段卡片的 Bug） */
  replaceCard(mid, bi, ci, card) {
    const idx = this.findMessageIndex(mid)
    if (idx < 0) return
    const m = this.data.messages[idx]
    const blocks = (m.blocks || []).slice()
    if (!blocks[bi] || !Array.isArray(blocks[bi].cards) || blocks[bi].cards.length <= ci) return
    const newCards = blocks[bi].cards.slice()
    newCards[ci] = Object.assign({}, card)
    const patch = {}
    patch['messages[' + idx + '].blocks[' + bi + '].cards'] = newCards
    if (bi === 0) patch['messages[' + idx + '].cards'] = newCards
    this.setData(patch)
  },

  decorate(cards) {
    if (!Array.isArray(cards)) return []
    return cards.map((raw) => {
      const card = Object.assign({}, raw)
      if (card.todo && Array.isArray(card.todo.missing) && card.todo.missing.length) {
        card.missingText = card.todo.missing.join('、')
      }
      if (card.confirm) {
        const c = Object.assign({}, card.confirm)
        c.rows = Array.isArray(c.preview) ? c.preview : []
        const info = this.expiresMeta(c.expiresAt)
        c.expiresText = info.text
        c.expired = info.expired
        card.confirm = c
      }
      return card
    })
  },

  expiresMeta(iso) {
    if (!iso) return { text: '', expired: false }
    const dt = adapter.toLocal(iso)
    if (!dt) return { text: '', expired: false }
    const diffMs = dt.getTime() - Date.now()
    if (diffMs <= 0) return { text: '已过期，点「重新生成」即可再次确认', expired: true }
    const leftMin = Math.ceil(diffMs / 60000)
    return { text: leftMin + ' 分钟内有效', expired: false }
  },

  /* ---------------- 局部路径消息更新工具（单次局部 setData，高性能无闪烁） ---------------- */

  findMessageIndex(id) {
    if (!id) return -1
    const list = this.data.messages
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].id === id) return i
    }
    return -1
  },

  currentText(aid) {
    const idx = this.findMessageIndex(aid)
    if (idx < 0) return ''
    const m = this.data.messages[idx]
    if (!m) return ''
    if (Array.isArray(m.blocks) && m.blocks.length) {
      return m.blocks.map((b) => (b && b.text) || '').filter(Boolean).join('\n')
    }
    return m.text || ''
  },

  patchMessageFields(id, fields) {
    const idx = this.findMessageIndex(id)
    if (idx < 0) return
    const patch = {}
    const prefix = 'messages[' + idx + '].'
    Object.keys(fields).forEach((k) => {
      patch[prefix + k] = fields[k]
    })
    this.setData(patch)
  },

  /** 流式 60ms 合并节流：将高频 SSE token 批量落盘，大幅降低跨线程通信压力 */
  _queueStreamDelta(aid, bi, text) {
    if (!this._pendingDelta || this._pendingDelta.aid !== aid) {
      this._pendingDelta = { aid, updates: {} }
    }
    this._pendingDelta.updates[bi] = text
    if (this._deltaTimer) return
    this._deltaTimer = setTimeout(() => {
      this._deltaTimer = null
      this._flushStreamDelta()
    }, 60)
  },

  _flushStreamDelta() {
    if (this._deltaTimer) {
      clearTimeout(this._deltaTimer)
      this._deltaTimer = null
    }
    const pending = this._pendingDelta
    this._pendingDelta = null
    if (!pending) return
    const keys = Object.keys(pending.updates)
    for (let i = 0; i < keys.length; i++) {
      const bi = Number(keys[i])
      this.applyStreamDelta(pending.aid, bi, pending.updates[bi])
    }
    this.scrollToEnd(false)
  },

  /** 流式单次局部路径更新：按 blockIndex 灌入文本 + 轻量 Markdown 分段 */
  applyStreamDelta(aid, bi, text) {
    const idx = this.findMessageIndex(aid)
    if (idx < 0) return
    const m = this.data.messages[idx]
    const blocks = Array.isArray(m.blocks) ? m.blocks : []
    const segs = parseRichSegments(text)
    const prefix = 'messages[' + idx + '].'
    const patch = {
      [prefix + 'pending']: false,
      [prefix + 'streaming']: true,
      [prefix + 'stageText']: '',
      [prefix + 'hasCopyText']: Boolean(text && text.trim()) || m.hasCopyText
    }
    if (blocks.length > bi) {
      patch[prefix + 'blocks[' + bi + '].text'] = text
      patch[prefix + 'blocks[' + bi + '].segs'] = segs
    } else {
      const nextBlocks = blocks.slice()
      while (nextBlocks.length <= bi) {
        nextBlocks.push({ text: '', segs: [], interpretation: '', cards: [], skipped: '' })
      }
      nextBlocks[bi] = Object.assign({}, nextBlocks[bi], { text, segs })
      patch[prefix + 'blocks'] = nextBlocks
    }
    if (bi === 0) patch[prefix + 'text'] = text
    this.setData(patch)
  },

  applyStreamCards(aid, bi, cards) {
    const idx = this.findMessageIndex(aid)
    if (idx < 0) return
    const m = this.data.messages[idx]
    const blocks = Array.isArray(m.blocks) ? m.blocks.slice() : []
    while (blocks.length <= bi) {
      blocks.push({ text: '', segs: [], interpretation: '', cards: [], skipped: '' })
    }
    blocks[bi] = Object.assign({}, blocks[bi], { cards: cards })
    const prefix = 'messages[' + idx + '].'
    const patch = {
      [prefix + 'streaming']: true,
      [prefix + 'blocks']: blocks
    }
    if (bi === 0) patch[prefix + 'cards'] = cards
    this.setData(patch)
  },

  /** 代办卡：只跳转，绝不在这里调任何写接口 */
  goTodo(e) {
    haptic.light()
    const ds = e.currentTarget.dataset || {}
    const todo = ds.todo || {}
    const page = todo.miniPage || ds.page || ''
    const ids = todo.ids || {}
    const hit = DIRECT_BY_ACTION[todo.action] || DIRECT_BY_ANCHOR[todo.anchor]
    const targetId = hit ? ids[hit.id] : ''

    this.persist()

    if (targetId) {
      aiIntent.set(hit.page, todo)
      let url = hit.page + '?id=' + encodeURIComponent(String(targetId))
      const curRole = (roleUtil.getRole && roleUtil.getRole()) || 'student'
      if (curRole === 'parent' && (hit.page === '/pages/hw-detail/hw-detail' || hit.page === '/pages/lesson-detail/lesson-detail')) {
        const sid = ids.student || ids.studentId || (roleUtil.getActiveChildId && roleUtil.getActiveChildId()) || 0
        if (sid) url += '&studentId=' + encodeURIComponent(String(sid))
      }
      wx.navigateTo({
        url,
        fail: () => wx.showToast({ title: '那一条已经不见了，去列表里再找一次', icon: 'none' })
      })
      return
    }

    if (!page) {
      wx.showToast({
        title: todo.webRoute ? '这一步要在网页端完成' : '这个待办还没有对应页面',
        icon: 'none'
      })
      return
    }

    const cleanPage = String(page).split('?')[0]
    aiIntent.set(cleanPage, todo)
    if (TAB_PAGES[cleanPage]) {
      tabNav.go(cleanPage)
    } else {
      wx.navigateTo({
        url: page,
        fail: () => wx.showToast({ title: '页面打不开', icon: 'none' })
      })
    }
  },

  /** 节流自动滚动到底部（流式期间 140ms 节流，避免每帧触发滚动卡顿） */
  scrollToEnd(force) {
    const now = Date.now()
    if (!force && now - this._lastScrollAt < 140) return
    this._lastScrollAt = now
    clearTimeout(this._tScroll)
    this._tScroll = setTimeout(() => {
      wx.pageScrollTo({ scrollTop: 99999, duration: force ? 200 : 100 })
    }, force ? 50 : 20)
  }
})
