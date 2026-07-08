const { ensureLogin } = require('../../utils/auth')
const { psychologyChatStream, listHistory, createHistory, updateHistory, deleteHistory, fetchMe } = require('../../utils/api')
const { messageWithMarkdown } = require('../../utils/markdown')
const { applyChromeTheme } = require('../../utils/theme')
const { decorateConversationSession, buildConversationExportText } = require('../../utils/history-manager')

const SYSTEM_PROMPT = '您是一位极具同理心、专业的心理咨询顾问，专注帮助用户克服舞台恐惧并建立公众演讲自信。请使用认知行为疗法和积极强化的方法，回答要简洁、实用、温暖，始终使用中文。表达像真人专家在做一对一陪伴，不要提到AI、模型或机器人。'
const WELCOME_TEXT = '上台前紧张是很正常的。我们先从一个具体担心开始：你最担心什么？'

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
  const messages = []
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
    historyPanelVisible: false,
    historyExportingId: '',
    historyDeletingId: '',
    messages: []
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.getThemeState) {
      applyChromeTheme(app.getThemeState().activeTheme || 'light')
    } else {
      applyChromeTheme('light')
    }
    if (!this.data.loading) this.newSession()
    ensureLogin().then(() => this.loadHistory()).catch(() => {
 wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
 })
  },

  handleInput(e) {
    this.setData({ input: e.detail.value })
  },

  useQuickText(e) {
    const text = e.currentTarget.dataset.text || ''
    this.setData({ input: text })
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('psychology')
      .then((historyItems) => this.setData({ historyItems: (historyItems || []).map((item) => decorateConversationSession(item, { defaultTitle: '演说信念辅导', emptySummary: '暂无辅导摘要' })) }))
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
    this.setData({ historyPanelVisible: true })
    if (!this.data.historyItems.length && !this.data.historyLoading) this.loadHistory()
  },

  closeHistoryPanel() {
    this.setData({ historyPanelVisible: false })
  },

  stopPropagation() {},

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
    this.setData({ historyExportingId: session.id })
    wx.setClipboardData({
      data: buildConversationExportText(session, '演说信念'),
      success: () => wx.showToast({ title: '已复制完整记录', icon: 'success' }),
      fail: () => wx.showToast({ title: '导出失败，请重试', icon: 'none' }),
      complete: () => this.setData({ historyExportingId: '' })
    })
  },

  deleteHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session || this.data.historyDeletingId) return
    wx.showModal({
      title: '删除辅导记录？',
      content: '删除后不可恢复。',
      confirmText: '删除',
      confirmColor: '#d84a3a',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ historyDeletingId: session.id })
        deleteHistory('psychology', session.id)
          .then(() => {
            const nextData = { historyItems: (this.data.historyItems || []).filter((item) => item.id !== session.id), historyDeletingId: '' }
            if (this.data.activeSessionId === session.id) Object.assign(nextData, { activeSessionId: '', messages: [], input: '' })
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
      activeSessionId: session.id,
      messages: fromHistoryMessages(session.messages)
    })
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  newSession() {
    this.setData({
      activeSessionId: '',
      input: '',
      messages: []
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
        fetchMe().then((user) => { getApp().globalData.user = user }).catch(() => null)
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
