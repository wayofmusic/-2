const { ensureLogin } = require('../../utils/auth')
const { speechChatStream, speechFinalizeStream } = require('../../utils/api')
const { markdownToBlocks, messageWithMarkdown } = require('../../utils/markdown')

const INTERVIEW_PROMPT = '您是一位世界级的顶尖演讲教练与撰稿人。请通过对话引导用户，挖掘演讲主题、受众、目标、核心故事和预期时长。每次只问1-2个关键问题，回答要专业、温暖、简洁。'
const WELCOME_TEXT = '您好，我是您的专属演说教练。请先告诉我：这次演讲的主题是什么？听众是谁？你希望他们听完后产生什么行动？'

Page({
  data: {
    themeClass: 'theme-light',
    input: '',
    chatLoading: false,
    finalLoading: false,
    generatedScript: '',
    generatedScriptBlocks: [],
    messages: [messageWithMarkdown('assistant', WELCOME_TEXT)]
  },

  onShow() {
    ensureLogin().catch(() => {
      wx.navigateTo({ url: '/pages/login/login' })
    })
  },

  handleInput(e) {
    this.setData({ input: e.detail.value })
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
      messages[assistantIndex] = messageWithMarkdown('assistant', text || '正在生成...')
      this.setData({ messages })
    }

    speechChatStream(
      INTERVIEW_PROMPT,
      nextMessages.slice(0, -1).filter((m) => m.text).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
      userMsg,
      (_chunk, fullText) => updateAssistant(fullText)
    )
      .then((res) => {
        updateAssistant(res.text || '我已经收到，请继续补充。')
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
    const chatHistory = this.data.messages.map((m) => `${m.role === 'user' ? '用户' : '教练'}：${m.text}`).join('\n')
    const prompt = `请基于以下演说教练与用户的对话，整理生成一篇正式中文演讲稿。要求：\n1. 有抓人的开场。\n2. 正文有清晰小标题和逻辑结构。\n3. 语言自然、有力量。\n4. 结尾包含行动呼吁。\n\n对话记录：\n${chatHistory}`

    this.setData({ finalLoading: true, generatedScript: '', generatedScriptBlocks: markdownToBlocks('正在生成...') })
    const updateScript = (text) => {
      const generatedScript = text || ''
      this.setData({ generatedScript, generatedScriptBlocks: markdownToBlocks(generatedScript || '正在生成...') })
    }
    speechFinalizeStream(prompt, (_chunk, fullText) => updateScript(fullText))
      .then((res) => {
        updateScript(res.text || '')
        wx.showToast({ title: '已生成', icon: 'success' })
      })
      .catch((err) => wx.showModal({ title: '生成失败', content: err.message || '请稍后重试', showCancel: false }))
      .finally(() => this.setData({ finalLoading: false }))
  },

  copyScript() {
    wx.setClipboardData({ data: this.data.generatedScript || '' })
  }
})
