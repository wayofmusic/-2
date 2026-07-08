const { ensureLogin } = require('../../utils/auth')
const { speechFinalizeStream, fetchMe, listHistory, createHistory, deleteHistory } = require('../../utils/api')
const { markdownToBlocks } = require('../../utils/markdown')
const { applyChromeTheme } = require('../../utils/theme')
const { decorateQuickSession, buildQuickExportText } = require('../../utils/history-manager')

Page({
  data: {
    themeClass: 'theme-light',
    formData: {
      topic: '',
      audience: '',
      goal: '',
      duration: '',
      content: '',
      style: ''
    },
    durationOptions: ['1分钟', '3分钟', '5分钟', '10分钟', '15分钟', '20分钟', '30分钟', '1小时', '2小时', '3小时', '其他'],
    durationIndex: -1,
    customDuration: '',
    showCustomDuration: false,
    styleOptions: ['激励型', '理性分析', '故事化', '专业严谨'],
    styleIndex: -1,
    isFormValid: false,
    generating: false,
    showResult: false,
    generatedScript: '',
    generatedScriptBlocks: [],
    historyLoading: false,
    historyPanelVisible: false,
    historyItems: [],
    historyExportingId: '',
    historyDeletingId: ''
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())

    // Sync native navbar/tabBar to active theme (handles 'follow-system', light, dark)
    if (app.getThemeState) {
      const activeTheme = (app.getThemeState().activeTheme) || 'light'
      applyChromeTheme(activeTheme)
    } else {
      applyChromeTheme('light')
    }

    ensureLogin().then(() => this.loadHistory()).catch(() => {
 wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
 })
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('speech-quick')
      .then((historyItems) => this.setData({ historyItems: (historyItems || []).map(decorateQuickSession) }))
      .catch(() => null)
      .finally(() => this.setData({ historyLoading: false }))
  },

  showHistory() {
    this.setData({ historyPanelVisible: true })
    if (!this.data.historyItems.length && !this.data.historyLoading) this.loadHistory()
  },

  closeHistoryPanel() {
    this.setData({ historyPanelVisible: false })
  },

  stopPropagation() {
    // 阻止事件冒泡，防止点击内容区关闭弹窗
  },

  findHistoryById(id) {
    return (this.data.historyItems || []).find((item) => item.id === id)
  },

  openHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session) return
    const extra = session.extraData || {}
    const formData = extra.formData || {}
    this.setData({
      formData: Object.assign({ topic: '', audience: '', goal: '', duration: '', content: '', style: '' }, formData),
      customDuration: formData.duration || '',
      showResult: !!extra.generatedScript,
      generatedScript: extra.generatedScript || '',
      generatedScriptBlocks: markdownToBlocks(extra.generatedScript || ''),
      historyPanelVisible: false
    })
    this.validateForm()
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  exportHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session) return
    this.setData({ historyExportingId: session.id })
    wx.setClipboardData({
      data: buildQuickExportText(session),
      success: () => wx.showToast({ title: '已复制完整记录', icon: 'success' }),
      fail: () => wx.showToast({ title: '导出失败，请重试', icon: 'none' }),
      complete: () => this.setData({ historyExportingId: '' })
    })
  },

  deleteHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session || this.data.historyDeletingId) return
    wx.showModal({
      title: '删除生成记录？',
      content: '删除后不可恢复，已生成的讲稿也会一并删除。',
      confirmText: '删除',
      confirmColor: '#d84a3a',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ historyDeletingId: session.id })
        deleteHistory('speech-quick', session.id)
          .then(() => {
            this.setData({ historyItems: (this.data.historyItems || []).filter((item) => item.id !== session.id), historyDeletingId: '' })
            wx.showToast({ title: '已删除', icon: 'success' })
          })
          .catch((err) => {
            this.setData({ historyDeletingId: '' })
            wx.showToast({ title: err.message || '删除失败', icon: 'none' })
          })
      }
    })
  },

  handleTopicInput(e) {
    this.setData({ 'formData.topic': e.detail.value })
    this.validateForm()
  },

  handleAudienceInput(e) {
    this.setData({ 'formData.audience': e.detail.value })
    this.validateForm()
  },

  handleGoalInput(e) {
    this.setData({ 'formData.goal': e.detail.value })
    this.validateForm()
  },

  handleContentInput(e) {
    this.setData({ 'formData.content': e.detail.value })
    this.validateForm()
  },

  onDurationChange(e) {
    const index = parseInt(e.detail.value)
    const selectedOption = this.data.durationOptions[index]
    const showCustom = selectedOption === '其他'
    this.setData({ 
      durationIndex: index,
      'formData.duration': showCustom ? '' : selectedOption,
      showCustomDuration: showCustom,
      customDuration: showCustom ? this.data.customDuration : ''
    })
    this.validateForm()
  },

  handleCustomDurationInput(e) {
    const value = e.detail.value
    this.setData({ 
      customDuration: value,
      'formData.duration': value
    })
    this.validateForm()
  },

  onStyleChange(e) {
    const index = parseInt(e.detail.value)
    this.setData({ 
      styleIndex: index,
      'formData.style': this.data.styleOptions[index]
    })
  },

  validateForm() {
    const { topic, audience, goal, duration, content } = this.data.formData
    const isValid = !!(topic.trim() && audience.trim() && goal.trim() && duration && content.trim())
    this.setData({ isFormValid: isValid })
  },

  generateScript() {
    if (!this.data.isFormValid || this.data.generating) return

    const { topic, audience, goal, duration, content, style } = this.data.formData

    const prompt = `请基于以下信息生成一篇正式中文演讲稿：

【演讲主题】
${topic}

【目标听众】
${audience}

【演讲目标】
${goal}

【预计时长】
${duration}

【核心内容】
${content}

${style ? `【演讲风格】\n${style}\n` : ''}

【要求】
1. 开场要抓人，能快速吸引听众注意力
2. 正文有清晰的小标题和逻辑结构
3. 语言自然、有力量感、符合${style || '专业'}风格
4. 结尾包含明确的行动呼吁
5. 整体时长控制在${duration}左右
6. 充分利用核心内容中的论点、故事、案例和数据`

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
        createHistory('speech-quick', {
          title: topic.length > 24 ? `${topic.slice(0, 24)}...` : topic,
          messages: [
            { role: 'user', content: `快速生成讲稿：${topic}` },
            { role: 'assistant', content: res.text || this.data.generatedScript || '' }
          ],
          extra_data: {
            formData: Object.assign({}, this.data.formData),
            generatedScript: res.text || this.data.generatedScript || ''
          }
        }).then(() => this.loadHistory()).catch(() => null)
        
        // 显示结果弹窗
        this.setData({ showResult: true })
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

  closeResult() {
    this.setData({ showResult: false })
  },

  stopPropagation() {
    // 阻止事件冒泡，防止点击内容区关闭弹窗
  }
})
