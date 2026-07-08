const { ensureLogin } = require('../../utils/auth')
const { speechFinalizeStream, updateHistory, fetchMe } = require('../../utils/api')
const { markdownToBlocks } = require('../../utils/markdown')

Page({
  data: {
    themeClass: 'theme-light',
    summaryPoints: [],
    durationOptions: ['1分钟', '3分钟', '5分钟', '10分钟', '15分钟', '20分钟', '30分钟', '1小时', '2小时', '3小时', '其他'],
    durationIndex: 2,
    customDuration: '',
    showCustomDuration: false,
    styleOptions: ['激励型', '理性分析', '故事化', '专业严谨'],
    styleIndex: 0,
    generating: false,
    generatedScript: '',
    generatedScriptBlocks: [],
    chatMessages: [],
    sessionId: ''
  },

  onLoad() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    
    ensureLogin().then(() => {
      // 从全局状态获取对话记录
      const chatMessages = app.globalData.speechChatMessages || []
      const sessionId = app.globalData.speechChatSessionId || ''
      
      if (chatMessages.length < 3) {
        wx.showModal({
          title: '提示',
          content: '请先完成对话后再生成讲稿',
          showCancel: false,
          success: () => {
            wx.navigateBack()
          }
        })
        return
      }
      
      this.setData({ 
        chatMessages,
        sessionId,
        summaryPoints: this.extractSummaryPoints(chatMessages)
      })
    }).catch(() => {
 wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
 })
  },

  extractSummaryPoints(messages) {
    const points = []
    const userMessages = messages.filter(m => m.role === 'user' && m.text)
    
    // 提取关键信息
    if (userMessages.length > 0) {
      const firstMsg = userMessages[0].text
      if (firstMsg.length > 20) {
        points.push(`主题：${firstMsg.slice(0, 30)}${firstMsg.length > 30 ? '...' : ''}`)
      } else {
        points.push(`主题：${firstMsg}`)
      }
    }
    
    // 统计对话轮次
    points.push(`已进行 ${userMessages.length} 轮深度对话`)
    
    // 分析对话内容关键词
    const allText = userMessages.map(m => m.text).join(' ')
    if (allText.includes('团队') || allText.includes('员工')) {
      points.push('听众：团队成员')
    } else if (allText.includes('客户') || allText.includes('合作伙伴')) {
      points.push('听众：商务对象')
    } else if (allText.includes('学生') || allText.includes('同学')) {
      points.push('听众：学生群体')
    }
    
    return points
  },

  onDurationChange(e) {
    const index = parseInt(e.detail.value)
    const showCustom = this.data.durationOptions[index] === '其他'
    this.setData({ 
      durationIndex: index,
      showCustomDuration: showCustom,
      customDuration: showCustom ? this.data.customDuration : ''
    })
  },

  handleCustomDurationInput(e) {
    this.setData({ customDuration: e.detail.value })
  },

  onStyleChange(e) {
    this.setData({ styleIndex: parseInt(e.detail.value) })
  },

  generateScript() {
    if (this.data.generating) return
    
    const chatHistory = this.data.chatMessages
      .map((m) => `${m.role === 'user' ? '用户' : '专家'}：${m.text}`)
      .join('\n')
    
    let duration = this.data.durationOptions[this.data.durationIndex]
    if (duration === '其他') {
      duration = this.data.customDuration || '5分钟'
    }
    const style = this.data.styleOptions[this.data.styleIndex]
    
    const prompt = `请基于以下演说专家与用户的对话，整理生成一篇正式中文演讲稿。

要求：
1. 预计时长：${duration}
2. 演讲风格：${style}
3. 有抓人的开场白
4. 正文有清晰小标题和逻辑结构
5. 语言自然、有力量感
6. 结尾包含明确的行动呼吁

对话记录：
${chatHistory}`

    this.setData({ 
      generating: true, 
      generatedScript: '', 
      generatedScriptBlocks: markdownToBlocks('专家正在整理讲稿，预计需要 30-60 秒...')
    })
    
    // 安全超时：90 秒后强制完成
    const safetyTimeout = setTimeout(() => {
      if (this.data.generating) {
        console.warn('Safety timeout triggered')
        const currentScript = this.data.generatedScript
        if (currentScript && currentScript.length > 50) {
          // 有内容，显示为成功
          this.setData({ generating: false })
          wx.showToast({ title: '已生成', icon: 'success' })
        } else {
          // 没内容，显示为失败
          this.setData({ 
            generating: false,
            generatedScript: '',
            generatedScriptBlocks: []
          })
          wx.showModal({ 
            title: '生成超时', 
            content: '请检查网络连接后重试', 
            showCancel: false 
          })
        }
      }
    }, 90000)
    
    const updateScript = (text) => {
      const generatedScript = text || ''
      this.setData({ 
        generatedScript, 
        generatedScriptBlocks: markdownToBlocks(generatedScript || '专家正在整理...')
      })
    }
    
    speechFinalizeStream(prompt, (_chunk, fullText) => updateScript(fullText))
      .then((res) => {
        clearTimeout(safetyTimeout)
        updateScript(res.text || '')
        fetchMe().then((user) => { getApp().globalData.user = user }).catch(() => null)
        
        // 更新历史记录，保存生成的讲稿
        if (this.data.sessionId) {
          let finalDuration = this.data.durationOptions[this.data.durationIndex]
          if (finalDuration === '其他') {
            finalDuration = this.data.customDuration || '5分钟'
          }
          
          const payload = {
            title: this.data.summaryPoints[0] || '演说讲稿',
            messages: this.data.chatMessages
              .filter((m) => m.text)
              .map((m) => ({ 
                role: m.role === 'assistant' ? 'assistant' : 'user', 
                content: m.text 
              })),
            extra_data: { 
              generatedScript: res.text || this.data.generatedScript || '',
              duration: finalDuration,
              style: this.data.styleOptions[this.data.styleIndex]
            }
          }
          updateHistory('speech', this.data.sessionId, payload).catch(() => null)
        }
        
        wx.showToast({ title: '已生成', icon: 'success' })
      })
      .catch((err) => {
        clearTimeout(safetyTimeout)
        wx.showModal({ 
          title: '生成失败', 
          content: err.message || '请稍后重试', 
          showCancel: false 
        })
      })
      .finally(() => this.setData({ generating: false }))
  },

  copyScript() {
    wx.setClipboardData({ 
      data: this.data.generatedScript || '',
      success: () => {
        wx.showToast({ title: '已复制', icon: 'success' })
      }
    })
  },

  regenerate() {
    wx.showModal({
      title: '确认重新生成',
      content: '将使用相同参数重新生成讲稿，确定吗？',
      success: (res) => {
        if (res.confirm) {
          this.setData({ 
            generatedScript: '', 
            generatedScriptBlocks: [] 
          })
          this.generateScript()
        }
      }
    })
  }
})
