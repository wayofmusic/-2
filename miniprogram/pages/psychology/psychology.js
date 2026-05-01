const { ensureLogin } = require('../../utils/auth')
const { psychologyChatStream, listHistory, createHistory, updateHistory } = require('../../utils/api')
const { messageWithMarkdown } = require('../../utils/markdown')

const SYSTEM_PROMPT = '您是一位极具同理心、专业的心理咨询顾问，专注帮助用户克服舞台恐惧并建立公众演讲自信。请使用认知行为疗法和积极强化的方法，回答要简洁、实用、温暖，始终使用中文。表达像真人专家在做一对一陪伴，不要提到AI、模型或机器人。'
const WELCOME_TEXT = '您好，我是您的专属心理顾问。对公开演讲感到紧张是完全正常的。你可以先告诉我：想到这次演讲时，你最担心的是什么？'

function historyTitle(messages) {
  const firstUser = (messages || []).find((m) => m.role === 'user' && m.text)
  const text = firstUser ? firstUser.text : '心理疏导记录'
  return text.length > 24 ? `${text.slice(0, 24)}...` : text
}

function toHistoryPayload(messages) {
  return {
    title: historyTitle(messages),
    messages: (messages || [])
      .filter((m) => m.text && m.text !== WELCOME_TEXT)
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
    extra_data: null
  }
}

function fromHistoryMessages(items) {
  const messages = [messageWithMarkdown('assistant', WELCOME_TEXT)]
  ;(items || []).forEach((item) => {
    if (!item.content) return
    messages.push(messageWithMarkdown(item.role === 'assistant' || item.role === 'model' ? 'assistant' : 'user', item.content))
  })
  return messages
}

Page({
  data: {
    themeClass: 'theme-light',
    input: '',
    loading: false,
    historyLoading: false,
    activeSessionId: '',
    historyItems: [],
    messages: [messageWithMarkdown('assistant', WELCOME_TEXT)]
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (!this.data.loading) this.newSession()
    ensureLogin().then(() => this.loadHistory()).catch(() => {
      wx.navigateTo({ url: '/pages/login/login' })
    })
  },

  handleInput(e) {
    this.setData({ input: e.detail.value })
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('psychology')
      .then((historyItems) => this.setData({ historyItems }))
      .catch(() => null)
      .finally(() => this.setData({ historyLoading: false }))
  },

  persistHistory(messages) {
    const payload = toHistoryPayload(messages)
    if (!payload.messages.length) return Promise.resolve(null)
    const request = this.data.activeSessionId
      ? updateHistory('psychology', this.data.activeSessionId, payload)
      : createHistory('psychology', payload)
    return request.then((session) => {
      this.setData({ activeSessionId: session.id })
      this.loadHistory()
      return session
    }).catch(() => null)
  },

  showHistory() {
    if (!this.data.historyItems.length) {
      wx.showToast({ title: '暂无历史疏导', icon: 'none' })
      return
    }
    wx.showActionSheet({
      itemList: this.data.historyItems.slice(0, 6).map((item) => item.title || '未命名记录'),
      success: (res) => {
        const session = this.data.historyItems[res.tapIndex]
        if (session) this.openHistory(session)
      }
    })
  },

  openHistory(session) {
    this.setData({
      activeSessionId: session.id,
      messages: fromHistoryMessages(session.messages)
    })
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  newSession() {
    this.setData({
      activeSessionId: '',
      input: '',
      messages: [messageWithMarkdown('assistant', WELCOME_TEXT)]
    })
  },

  sendMessage() {
    const userMsg = (this.data.input || '').trim()
    if (!userMsg || this.data.loading) return

    const nextMessages = this.data.messages.concat([messageWithMarkdown('user', userMsg)])
    this.setData({ input: '', messages: nextMessages, loading: true })

    const assistantIndex = nextMessages.length
    const streamingMessages = nextMessages.concat([messageWithMarkdown('assistant', '')])
    this.setData({ messages: streamingMessages })

    const updateAssistant = (text) => {
      const messages = this.data.messages.slice()
      messages[assistantIndex] = messageWithMarkdown('assistant', text || '顾问正在整理...')
      this.setData({ messages })
    }

    psychologyChatStream(
      SYSTEM_PROMPT,
      nextMessages.slice(0, -1).filter((m) => m.text && m.text !== WELCOME_TEXT).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
      userMsg,
      (_chunk, fullText) => updateAssistant(fullText)
    )
      .then((res) => {
        updateAssistant(res.text || '我听到了，我们可以继续慢慢拆解这个担心。')
        this.persistHistory(this.data.messages)
      })
      .catch((err) => {
        const messages = this.data.messages.slice()
        messages.splice(assistantIndex, 1)
        this.setData({ messages })
        wx.showModal({ title: '发送失败', content: err.message || '请稍后重试', showCancel: false })
      })
      .finally(() => this.setData({ loading: false }))
  }
})
