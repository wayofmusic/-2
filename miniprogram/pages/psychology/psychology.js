const { ensureLogin } = require('../../utils/auth')
const { psychologyChatStream } = require('../../utils/api')
const { messageWithMarkdown } = require('../../utils/markdown')

const SYSTEM_PROMPT = '您是一位极具同理心、专业的心理咨询教练，专注帮助用户克服舞台恐惧并建立公众演讲自信。请使用认知行为疗法和积极强化的方法，回答要简洁、实用、温暖，始终使用中文。'
const WELCOME_TEXT = '您好，我是您的专属心理教练。对公开演讲感到紧张是完全正常的。你可以先告诉我：想到这次演讲时，你最担心的是什么？'

Page({
  data: {
    themeClass: 'theme-light',
    input: '',
    loading: false,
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
    if (!userMsg || this.data.loading) return

    const nextMessages = this.data.messages.concat([messageWithMarkdown('user', userMsg)])
    this.setData({ input: '', messages: nextMessages, loading: true })

    const assistantIndex = nextMessages.length
    const streamingMessages = nextMessages.concat([messageWithMarkdown('assistant', '')])
    this.setData({ messages: streamingMessages })

    const updateAssistant = (text) => {
      const messages = this.data.messages.slice()
      messages[assistantIndex] = messageWithMarkdown('assistant', text || '正在生成...')
      this.setData({ messages })
    }

    psychologyChatStream(
      SYSTEM_PROMPT,
      nextMessages.slice(0, -1).filter((m) => m.text).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text })),
      userMsg,
      (_chunk, fullText) => updateAssistant(fullText)
    )
      .then((res) => {
        updateAssistant(res.text || '我听到了，我们可以继续慢慢拆解这个担心。')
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
