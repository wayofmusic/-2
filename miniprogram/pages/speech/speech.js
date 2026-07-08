const { ensureLogin } = require('../../utils/auth')
const { speechChatStream, speechFinalizeStream, listHistory, createHistory, updateHistory, fetchMe } = require('../../utils/api')
const { markdownToBlocks, messageWithMarkdown } = require('../../utils/markdown')
const { applyChromeTheme } = require('../../utils/theme')

const INTERVIEW_PROMPT = '您是一位资深演说训练专家与中文撰稿顾问。请通过对话引导用户，挖掘演讲主题、受众、目标、核心故事和预期时长。每次只问1-2个关键问题，回答要专业、温暖、简洁，像真人专家在做一对一咨询，不要提到AI、模型或机器人。'
const WELCOME_TEXT = '您好，我是您的专属演说专家。请先告诉我：这次演讲的主题是什么？听众是谁？你希望他们听完后产生什么行动？'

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
    chatLoading: false,
    finalLoading: false,
    historyLoading: false,
    activeSessionId: '',
    historyItems: [],
    generatedScript: '',
    generatedScriptBlocks: [],
    messages: [messageWithMarkdown('assistant', WELCOME_TEXT)]
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.getThemeState) {
      applyChromeTheme(app.getThemeState().activeTheme || 'light')
    } else {
      applyChromeTheme('light')
    }
    if (!this.data.chatLoading && !this.data.finalLoading) this.newSession()
    ensureLogin().then(() => this.loadHistory()).catch(() => {
 wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
 })
  },

  handleInput(e) {
    this.setData({ input: e.detail.value })
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('speech')
      .then((historyItems) => this.setData({ historyItems }))
      .catch(() => null)
      .finally(() => this.setData({ historyLoading: false }))
  },

  persistHistory(messages, extraData) {
    const payload = toHistoryPayload(messages, extraData)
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
    if (!this.data.historyItems.length) {
      wx.showToast({ title: '暂无历史咨询', icon: 'none' })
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
      messages: fromHistoryMessages(session.messages),
      generatedScript: (session.extraData && session.extraData.generatedScript) || '',
      generatedScriptBlocks: markdownToBlocks((session.extraData && session.extraData.generatedScript) || '')
    })
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  newSession() {
    this.setData({
      activeSessionId: '',
      input: '',
      generatedScript: '',
      generatedScriptBlocks: [],
      messages: [messageWithMarkdown('assistant', WELCOME_TEXT)]
    })
  },

  sendMessage() {
    const userMsg = (this.data.input || '').trim()
    if (!userMsg || this.data.chatLoading) return

    const nextMessages = this.data.messages.concat([messageWithMarkdown('user', userMsg)])
    this.setData({ input: '', messages: nextMessages, chatLoading: true })

    const assistantIndex = nextMessages.length
    const streamingMessages = nextMessages.concat([messageWithMarkdown('assistant', '')])
    this.setData({ messages: streamingMessages })

    const updateAssistant = (text) => {
      const messages = this.data.messages.slice()
      messages[assistantIndex] = messageWithMarkdown('assistant', text || '专家正在整理...')
      this.setData({ messages })
    }

    speechChatStream(
      INTERVIEW_PROMPT,
      nextMessages.slice(0, -1).filter((m) => m.text && m.text !== WELCOME_TEXT).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
      userMsg,
      (_chunk, fullText) => updateAssistant(fullText)
    )
      .then((res) => {
        updateAssistant(res.text || '我已经收到，请继续补充。')
        fetchMe().then((user) => { getApp().globalData.user = user }).catch(() => null)
        this.persistHistory(this.data.messages, { generatedScript: this.data.generatedScript || '' })
      })
      .catch((err) => {
        const messages = this.data.messages.slice()
        messages.splice(assistantIndex, 1)
        this.setData({ messages })
        wx.showModal({ title: '发送失败', content: err.message || '请稍后重试', showCancel: false })
      })
      .finally(() => this.setData({ chatLoading: false }))
  },

  generateFinal() {
    if (this.data.messages.length < 3 || this.data.finalLoading) return
    const chatHistory = this.data.messages.map((m) => `${m.role === 'user' ? '用户' : '专家'}：${m.text}`).join('\n')
    const prompt = `请基于以下演说专家与用户的对话，整理生成一篇正式中文演讲稿。要求：\n1. 有抓人的开场。\n2. 正文有清晰小标题和逻辑结构。\n3. 语言自然、有力量。\n4. 结尾包含行动呼吁。\n\n对话记录：\n${chatHistory}`

    this.setData({ finalLoading: true, generatedScript: '', generatedScriptBlocks: markdownToBlocks('专家正在整理...') })
    const updateScript = (text) => {
      const generatedScript = text || ''
      this.setData({ generatedScript, generatedScriptBlocks: markdownToBlocks(generatedScript || '专家正在整理...') })
    }
    speechFinalizeStream(prompt, (_chunk, fullText) => updateScript(fullText))
      .then((res) => {
        updateScript(res.text || '')
        fetchMe().then((user) => { getApp().globalData.user = user }).catch(() => null)
        this.persistHistory(this.data.messages, { generatedScript: res.text || this.data.generatedScript || '' })
        wx.showToast({ title: '已生成', icon: 'success' })
      })
      .catch((err) => wx.showModal({ title: '生成失败', content: err.message || '请稍后重试', showCancel: false }))
      .finally(() => this.setData({ finalLoading: false }))
  },

  copyScript() {
    wx.setClipboardData({ data: this.data.generatedScript || '' })
  }
})
