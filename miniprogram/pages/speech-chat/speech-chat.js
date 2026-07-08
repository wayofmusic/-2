const { ensureLogin } = require('../../utils/auth')
const { speechChatStream, listHistory, createHistory, updateHistory, deleteHistory, fetchMe, checkSpeechReadiness, checkIn } = require('../../utils/api')
const { messageWithMarkdown } = require('../../utils/markdown')

const INTERVIEW_PROMPT = '您是一位资深演说训练专家与中文撰稿顾问。请通过对话引导用户，挖掘演讲主题、受众、目标、核心故事和预期时长。每次只问1-2个关键问题，回答要专业、温暖、简洁，像真人专家在做一对一咨询，不要提到AI、模型或机器人。'
const WELCOME_TEXT = '您好！我是您的专属演说专家。请告诉我：\n1. 这次演讲的主题是什么？\n2. 听众是谁？\n3. 您希望他们听完后产生什么行动？'
const QUICK_REPLIES = []

const CHECKIN_PROMPT_KEY = 'checkInPromptDismissedAt'

function hasCheckedInToday(user) {
  const lastCheckInAt = user && user.lastCheckInAt ? new Date(user.lastCheckInAt) : null
  if (!lastCheckInAt) return false
  const now = new Date()
  return lastCheckInAt.getFullYear() === now.getFullYear()
    && lastCheckInAt.getMonth() === now.getMonth()
    && lastCheckInAt.getDate() === now.getDate()
}

function isTodayTimestamp(ts) {
  if (!ts) return false
  const t = new Date(ts)
  if (isNaN(t.getTime())) return false
  const now = new Date()
  return t.getFullYear() === now.getFullYear()
    && t.getMonth() === now.getMonth()
    && t.getDate() === now.getDate()
}

function nowText() {
  const date = new Date()
  const h = `${date.getHours()}`.padStart(2, '0')
  const m = `${date.getMinutes()}`.padStart(2, '0')
  return `${h}:${m}`
}

function chatMessage(role, text) {
  const msg = messageWithMarkdown(role, text)
  msg.timeText = nowText()
  return msg
}

function historyTitle(messages) {
  const firstUser = (messages || []).find((m) => m.role === 'user' && m.text)
  const text = firstUser ? firstUser.text : '演说咨询记录'
  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

function toHistoryPayload(messages, extraData) {
  return {
    title: historyTitle(messages),
    messages: (messages || [])
      .filter((m) => m.text && m.text !== WELCOME_TEXT)
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
    extra_data: extraData || null
  }
}

function fromHistoryMessages(items) {
  const messages = []
  ;(items || []).forEach((item) => {
    if (!item.content) return
    messages.push(chatMessage(item.role === 'assistant' || item.role === 'model' ? 'assistant' : 'user', item.content))
  })
  return messages
}

function truncateText(text, limit) {
  const clean = `${text || ''}`.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return clean.length > limit ? `${clean.slice(0, limit)}...` : clean
}

function formatHistoryTime(value) {
  if (!value) return '刚刚'
  const date = new Date(value)
  if (isNaN(date.getTime())) return '刚刚'
  const now = new Date()
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const isYesterday = date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()
  const h = `${date.getHours()}`.padStart(2, '0')
  const m = `${date.getMinutes()}`.padStart(2, '0')
  if (sameDay) return `今天 ${h}:${m}`
  if (isYesterday) return `昨天 ${h}:${m}`
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`
}

function decorateHistorySession(session) {
  const messages = session && session.messages ? session.messages : []
  const userMessages = messages.filter((m) => m.role === 'user' && m.content)
  const firstUser = userMessages[0]
  const assistantCount = messages.filter((m) => (m.role === 'assistant' || m.role === 'model') && m.content).length
  const roundCount = Math.max(userMessages.length, assistantCount)
  const generatedScript = session && session.extraData && session.extraData.generatedScript
  return Object.assign({}, session, {
    displayTitle: session.title || '未命名记录',
    summary: truncateText(firstUser ? firstUser.content : '暂无对话摘要', 42),
    updatedText: formatHistoryTime(session.updatedAt || session.createdAt),
    messageCountText: `${roundCount || messages.length || 0} 轮`,
    hasGeneratedScript: !!generatedScript
  })
}

function buildHistoryExportText(session) {
  const lines = []
  lines.push(`《${session.displayTitle || session.title || '演说对话记录'}》`)
  lines.push('')
  lines.push(`更新时间：${formatHistoryTime(session.updatedAt || session.createdAt)}`)
  lines.push(`对话轮次：${session.messageCountText || ''}`)
  lines.push('')
  lines.push('【对话记录】')
  ;(session.messages || []).forEach((message) => {
    if (!message.content) return
    const role = message.role === 'assistant' || message.role === 'model' ? '演说专家' : '用户'
    lines.push('')
    lines.push(`${role}：`)
    lines.push(message.content)
  })
  const generatedScript = session.extraData && session.extraData.generatedScript
  if (generatedScript) {
    lines.push('')
    lines.push('【正式讲稿】')
    lines.push(generatedScript)
  }
  return lines.join('\n')
}

function userMessageCount(messages) {
  return (messages || []).filter((m) => m.role === 'user' && m.text).length
}

function firstRoundAnchor(messages) {
  return userMessageCount(messages) <= 1 ? 'top-anchor' : 'bottom-anchor'
}

function focusAnchor(messages, chatLoading) {
  const count = userMessageCount(messages)
  if (count === 0) return 'top-anchor'
  if (chatLoading && count <= 1) return 'top-anchor'
  return 'bottom-anchor'
}

Page({
  data: {
    themeClass: 'theme-light',
    stage: 'landing',
    landingInput: '',
    landingInputLength: 0,
    input: '',
    inputFocus: false,
    chatLoading: false,
    historyLoading: false,
    activeSessionId: '',
    historyItems: [],
    historyPanelVisible: false,
    historyExportingId: '',
    historyDeletingId: '',
    canGenerate: false,
    readinessSuggestion: '',
    quickReplies: [],
    messages: [],
    welcomeText: WELCOME_TEXT,
    showPinnedWelcome: false,
    scrollIntoView: 'top-anchor',
    keyboardHeightPx: 0,
    landscapeMode: false,
    user: null,
    showCheckInModal: false,
    checkInModalState: 'idle', // 'idle' | 'done'
    checkInReward: 10,
    checkingIn: false
  },


  onLoad() {
    this.keyboardListener = (res) => {
      const height = res && res.height ? res.height : 0
      this.setData({ keyboardHeightPx: height })
      if (this.data.stage === 'chat') {
        const target = focusAnchor(this.data.messages, this.data.chatLoading)
        setTimeout(() => {
          this.setData({ scrollIntoView: target })
        }, 80)
      }
    }
    if (wx.onKeyboardHeightChange) wx.onKeyboardHeightChange(this.keyboardListener)
    this.updateLandscapeMode()
  },

  onResize() {
    this.updateLandscapeMode()
  },

  updateLandscapeMode() {
    try {
      const win = wx.getSystemInfoSync()
      const isLandscape = win.windowWidth / win.windowHeight > 1.3
      if (isLandscape !== this.data.landscapeMode) {
        this.setData({ landscapeMode: isLandscape })
      }
    } catch (e) {}
  },

  onUnload() {
    if (wx.offKeyboardHeightChange && this.keyboardListener) {
      wx.offKeyboardHeightChange(this.keyboardListener)
    }
  },

  onShow() {
    this.updateLandscapeMode()
    this.applyPageChrome()

    const app = getApp()
    if (app.globalData.user) {
      this.applyUser(app.globalData.user)
    }

    ensureLogin().then(({ user }) => {
      this.applyUser(user)
      this.maybeShowCheckInModal()
      this.loadHistory()
      this.ensureWelcomeMessage()
      if (!this.data.chatLoading && this.data.stage === 'landing') {
        this.setData({
          activeSessionId: '',
          input: '',
          canGenerate: false,
          readinessSuggestion: '',
          quickReplies: [],
          showPinnedWelcome: false,
          messages: []
        })
      }
    }).catch(() => {
      wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
    })
  },

  applyUser(user) {
    const checkedInToday = hasCheckedInToday(user)
    this.setData({
      user,
      checkedInToday
    })
  },

  maybeShowCheckInModal() {
    if (!this.data.user || this.data.showCheckInModal) return
    if (this.data.checkedInToday) return
    let dismissed = 0
    try { dismissed = wx.getStorageSync(CHECKIN_PROMPT_KEY) || 0 } catch (e) {}
    if (isTodayTimestamp(dismissed)) return
    this.setData({ showCheckInModal: true, checkInModalState: 'idle' })
  },

  noop() {},

  closeCheckInModal() {
    this.setData({ showCheckInModal: false })
    try { wx.setStorageSync(CHECKIN_PROMPT_KEY, Date.now()) } catch (e) {}
  },

  onCheckInModalConfirm() {
    if (this.data.checkInModalState === 'done') {
      this.closeCheckInModal()
      return
    }
    if (!this.data.user) {
      ensureLogin().then(({ user }) => this.applyUser(user)).catch(() => {
        wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
      })
      return
    }
    if (this.data.checkedInToday || this.data.checkingIn) {
      this.closeCheckInModal()
      return
    }
    this.setData({ checkingIn: true })
    checkIn().then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
      this.setData({ showCheckInModal: true, checkInModalState: 'done' })
    }).catch((err) => {
      const message = (err && err.message) || '请稍后重试'
      if (message.indexOf('Already checked in today') >= 0) {
        wx.showToast({ title: '今日已打卡', icon: 'none' })
        fetchMe().then((user) => { getApp().globalData.user = user; this.applyUser(user) }).catch(() => null)
      } else {
        wx.showModal({ title: '打卡失败', content: message, showCancel: false })
      }
    }).finally(() => this.setData({ checkingIn: false }))
  },

  ensureWelcomeMessage() {
    if (this.data.stage === 'chat' && (!this.data.messages || !this.data.messages.length)) {
      this.setData({ messages: [], showPinnedWelcome: true, scrollIntoView: 'top-anchor' })
    }
  },

  applyPageChrome() {
    const app = getApp()
    const themeState = app && app.getThemeState ? app.getThemeState() : { activeTheme: 'light', themeClass: 'theme-light' }
    const isDark = themeState.activeTheme === 'dark'
    this.setData(themeState)
    wx.setNavigationBarColor({
      frontColor: isDark ? '#ffffff' : '#000000',
      backgroundColor: isDark ? '#0b0806' : '#fff5e1'
    })
    wx.setBackgroundColor({
      backgroundColor: isDark ? '#0b0806' : '#fff5e1',
      backgroundColorTop: isDark ? '#0b0806' : '#fff5e1',
      backgroundColorBottom: isDark ? '#0b0806' : '#fff5e1'
    })
  },

  handleLandingInput(e) {
    const value = e.detail.value || ''
    this.setData({ landingInput: value, landingInputLength: value.length })
  },

  useQuestionHint(e) {
    const text = e.currentTarget.dataset.text || ''
    const current = (this.data.landingInput || '').trim()
    const next = current ? `${current}\n${text}` : text
    this.setData({ landingInput: next, landingInputLength: next.length })
  },

  startExpertChat() {
    if (this.data.chatLoading) return
    this.applyPageChrome()
    const firstMessage = (this.data.landingInput || '').trim()
    this.setData({
      stage: 'chat',
      input: firstMessage,
      inputFocus: false,
      quickReplies: [],
      showPinnedWelcome: true,
      messages: [],
      scrollIntoView: 'top-anchor'
    })
    setTimeout(() => {
      this.setData({ scrollIntoView: 'top-anchor' })
    }, 80)
  },

  backToLanding() {
    if (this.data.chatLoading) return
    this.applyPageChrome()
    this.setData({ stage: 'landing', inputFocus: false })
  },

  handleInput(e) {
    this.setData({ input: e.detail.value })
  },

  handleInputFocus() {
    const target = focusAnchor(this.data.messages, this.data.chatLoading)
    this.setData({ inputFocus: true, scrollIntoView: '' })
    setTimeout(() => {
      this.setData({ scrollIntoView: target })
    }, 120)
  },

  handleInputBlur() {
    this.setData({ inputFocus: false })
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('speech')
      .then((historyItems) => this.setData({ historyItems: (historyItems || []).map(decorateHistorySession) }))
      .catch(() => null)
      .finally(() => this.setData({ historyLoading: false }))
  },

  persistHistory(messages) {
    const payload = toHistoryPayload(messages, {})
    if (!payload.messages.length) return Promise.resolve(null)
    const request = this.data.activeSessionId
      ? updateHistory('speech', this.data.activeSessionId, payload)
      : createHistory('speech', payload)
    return request.then((session) => {
      this.setData({ activeSessionId: session.id })
      this.loadHistory()
      return session
    }).catch(() => null)
  },

  showHistory() {
    this.setData({ historyPanelVisible: true })
    if (!this.data.historyItems.length && !this.data.historyLoading) this.loadHistory()
  },

  closeHistoryPanel() {
    this.setData({ historyPanelVisible: false })
  },

  findHistoryById(id) {
    return (this.data.historyItems || []).find((item) => item.id === id)
  },

  openHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session) return
    this.openHistory(session)
    this.closeHistoryPanel()
  },

  exportHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session) return
    const exportText = buildHistoryExportText(session)
    this.setData({ historyExportingId: session.id })
    wx.setClipboardData({
      data: exportText,
      success: () => wx.showToast({ title: '已复制完整记录', icon: 'success' }),
      fail: () => wx.showToast({ title: '导出失败，请重试', icon: 'none' }),
      complete: () => this.setData({ historyExportingId: '' })
    })
  },

  deleteHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session || this.data.historyDeletingId) return
    wx.showModal({
      title: '删除历史对话？',
      content: '删除后不可恢复，已生成的讲稿记录也会一并删除。',
      confirmText: '删除',
      confirmColor: '#d84a3a',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ historyDeletingId: session.id })
        deleteHistory('speech', session.id)
          .then(() => {
            const historyItems = (this.data.historyItems || []).filter((item) => item.id !== session.id)
            const nextData = { historyItems, historyDeletingId: '' }
            if (this.data.activeSessionId === session.id) {
              Object.assign(nextData, {
                activeSessionId: '',
                messages: [],
                canGenerate: false,
                readinessSuggestion: '',
                quickReplies: [],
                showPinnedWelcome: true,
                scrollIntoView: 'top-anchor'
              })
            }
            this.setData(nextData)
            wx.showToast({ title: '已删除', icon: 'success' })
          })
          .catch((err) => {
            this.setData({ historyDeletingId: '' })
            wx.showToast({ title: err.message || '删除失败', icon: 'none' })
          })
      }
    })
  },

  openHistory(session) {
    this.setData({
      stage: 'chat',
      activeSessionId: session.id,
      messages: fromHistoryMessages(session.messages),
      canGenerate: session.messages && session.messages.length >= 2,
      quickReplies: [],
      inputFocus: false,
      showPinnedWelcome: false,
      scrollIntoView: 'top-anchor'
    })
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  newSession() {
    this.setData({
      activeSessionId: '',
      input: '',
      canGenerate: false,
      readinessSuggestion: '',
      quickReplies: [],
      showPinnedWelcome: true,
      messages: [],
      scrollIntoView: 'top-anchor'
    })
  },

  sendMessage(forcedText) {
    const userMsg = (typeof forcedText === 'string' ? forcedText : this.data.input || '').trim()
    if (!userMsg || this.data.chatLoading) return

    const nextMessages = this.data.messages.concat([chatMessage('user', userMsg)])
    const targetAnchor = firstRoundAnchor(nextMessages)
    this.setData({ input: '', inputFocus: false, messages: nextMessages, chatLoading: true, quickReplies: [], showPinnedWelcome: false, scrollIntoView: targetAnchor })

    const assistantIndex = nextMessages.length
    const streamingMessages = nextMessages.concat([chatMessage('assistant', '')])
    this.setData({ messages: streamingMessages })

    const updateAssistant = (text) => {
      const messages = this.data.messages.slice()
      messages[assistantIndex] = chatMessage('assistant', text || '专家正在思考...')
      this.setData({ messages, scrollIntoView: targetAnchor })
    }

    speechChatStream(
      INTERVIEW_PROMPT,
      nextMessages.filter((m) => m.text && m.text !== WELCOME_TEXT).slice(0, -1).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
      userMsg,
      (_chunk, fullText) => updateAssistant(fullText)
    )
      .then((res) => {
        updateAssistant(res.text || '我已经收到，请继续补充。')
        fetchMe().then((user) => { getApp().globalData.user = user }).catch(() => null)
        this.persistHistory(this.data.messages)
        this.setData({ quickReplies: QUICK_REPLIES })
        this.checkReadinessAfterChat()
      })
      .catch((err) => {
        const messages = this.data.messages.slice()
        messages.splice(assistantIndex, 1)
        this.setData({ messages, scrollIntoView: targetAnchor })
        wx.showModal({ title: '发送失败', content: err.message || '请稍后重试', showCancel: false })
      })
      .finally(() => this.setData({ chatLoading: false, inputFocus: false }))
  },

  useQuickReply(e) {
    const text = e.currentTarget.dataset.text || ''
    this.setData({ input: text, inputFocus: true })
  },

  checkReadinessAfterChat() {
    const messagesToCheck = this.data.messages
      .filter(m => m.text && m.text !== WELCOME_TEXT)
      .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text }))

    if (messagesToCheck.length < 4) return

    if (messagesToCheck.length >= 10) {
      this.setData({
        canGenerate: true,
        readinessSuggestion: '我们聊得很充分了，让我帮你整理成正式讲稿吧！'
      })
      return
    }

    checkSpeechReadiness(messagesToCheck)
      .then((result) => {
        if (result.is_ready) {
          this.setData({
            canGenerate: true,
            readinessSuggestion: result.suggestion || '我们聊得很充分了，让我帮你整理成正式讲稿吧！'
          })
        } else {
          this.setData({ canGenerate: false })
        }
      })
      .catch((err) => {
        console.warn('Readiness check failed:', err)
      })
  },

  goToGenerate() {
    if (this.data.messages.length < 2) {
      wx.showToast({ title: '请先多聊几句', icon: 'none' })
      return
    }

    const app = getApp()
    app.globalData.speechChatMessages = this.data.messages
    app.globalData.speechChatSessionId = this.data.activeSessionId

    wx.navigateTo({ url: '/pages/speech-generate/speech-generate' })
  }
})
