const { ensureLogin } = require('../../utils/auth')
const { analyzeMediaFile, fetchMe, listHistory, createHistory, deleteHistory } = require('../../utils/api')
const { markdownToBlocks } = require('../../utils/markdown')
const { applyChromeTheme } = require('../../utils/theme')
const { decorateReportSession, buildReportExportText } = require('../../utils/history-manager')

const DEFAULT_PROMPT = `你是一位专业的演讲表达教练。请分析这段演讲视频/音频，并用中文输出结构化报告：
1. 内容核心摘要
2. 表达优势
3. 需要改进的地方
4. 如果是视频，请分析肢体语言、表情、眼神和台风；如果是音频，请分析语速、停顿、情绪和感染力
5. 给出 3 条下一次练习建议
6. 最后给出百分制评分。输出时像真人专家的测评报告，不要提到AI、模型或机器人。`

function reportTitle(file) {
  const name = file && file.name ? file.name : '表达测评'
  return name.length > 24 ? `${name.slice(0, 24)}...` : name
}

Page({
  data: {
    themeClass: 'theme-light',
    user: null,
    file: null,
    loading: false,
    historyLoading: false,
    historyItems: [],
    historyPanelVisible: false,
    historyExportingId: '',
    historyDeletingId: '',
    report: '',
    reportBlocks: [],
    prompt: DEFAULT_PROMPT
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.getThemeState) {
      applyChromeTheme(app.getThemeState().activeTheme || 'light')
    } else {
      applyChromeTheme('light')
    }
    if (!this.data.loading) this.setData({ file: null, report: '', reportBlocks: [] })
    if (app.globalData.user) {
      this.setData({ user: app.globalData.user })
      this.loadHistory()
    } else {
      ensureLogin().then(({ user }) => { this.setData({ user }); this.loadHistory() }).catch(() => this.setData({ user: null }))
    }
  },

  loadHistory() {
    this.setData({ historyLoading: true })
    return listHistory('video-analysis')
      .then((historyItems) => this.setData({ historyItems: (historyItems || []).map(decorateReportSession) }))
      .catch(() => null)
      .finally(() => this.setData({ historyLoading: false }))
  },

  showHistory() {
    this.setData({ historyPanelVisible: true })
    if (!this.data.historyItems.length && !this.data.historyLoading) this.loadHistory()
  },

  closeHistoryPanel() { this.setData({ historyPanelVisible: false }) },
  stopPropagation() {},
  findHistoryById(id) { return (this.data.historyItems || []).find((item) => item.id === id) },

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
      data: buildReportExportText(session, '专家点评报告'),
      success: () => wx.showToast({ title: '已复制完整报告', icon: 'success' }),
      fail: () => wx.showToast({ title: '导出失败，请重试', icon: 'none' }),
      complete: () => this.setData({ historyExportingId: '' })
    })
  },

  deleteHistoryById(e) {
    const session = this.findHistoryById(e.currentTarget.dataset.id)
    if (!session || this.data.historyDeletingId) return
    wx.showModal({
      title: '删除历史报告？',
      content: '删除后不可恢复。',
      confirmText: '删除',
      confirmColor: '#d84a3a',
      success: (res) => {
        if (!res.confirm) return
        this.setData({ historyDeletingId: session.id })
        deleteHistory('video-analysis', session.id)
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

  openHistory(session) {
    const assistant = (session.messages || []).find((m) => m.role === 'assistant' || m.role === 'model')
    const report = assistant ? assistant.content : ''
    const extra = session.extraData || {}
    this.setData({
      report,
      reportBlocks: markdownToBlocks(report),
      file: extra.file || null
    })
    wx.showToast({ title: '已打开历史', icon: 'success' })
  },

  formatSize(size) {
    return (size / 1024 / 1024).toFixed(2)
  },

  chooseVideo() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 300,
      success: (res) => {
        const item = res.tempFiles && res.tempFiles[0]
        if (!item) return
        this.setData({ file: { path: item.tempFilePath, size: item.size || 0, sizeText: this.formatSize(item.size || 0), type: 'video', name: '演讲视频' }, report: '', reportBlocks: [] })
      },
      fail: (err) => { if (err.errMsg && !err.errMsg.includes('cancel')) wx.showToast({ title: '选择视频失败', icon: 'none' }) }
    })
  },

  chooseAudio() {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['mp3', 'wav', 'm4a'],
      success: (res) => {
        const item = res.tempFiles && res.tempFiles[0]
        if (!item) return
        this.setData({ file: { path: item.path, size: item.size || 0, sizeText: this.formatSize(item.size || 0), type: 'audio', name: item.name || '音频文件' }, report: '', reportBlocks: [] })
      },
      fail: (err) => { if (err.errMsg && !err.errMsg.includes('cancel')) wx.showToast({ title: '选择音频失败', icon: 'none' }) }
    })
  },

  clearFile() { this.setData({ file: null, report: '', reportBlocks: [] }) },

  saveReportHistory(report) {
    if (!report) return Promise.resolve(null)
    const file = this.data.file ? Object.assign({}, this.data.file, { path: '' }) : null
    return createHistory('video-analysis', {
      title: reportTitle(this.data.file),
      messages: [
        { role: 'user', content: file ? `上传${file.type === 'video' ? '视频' : '音频'}：${file.name}` : '上传表达素材' },
        { role: 'assistant', content: report }
      ],
      extra_data: { file }
    }).then((session) => {
      this.loadHistory()
      return session
    }).catch(() => null)
  },

  startAnalyze() {
    if (!this.data.user) {
 ensureLogin().then(({ user }) => {
 this.setData({ user })
 this.startAnalyze()
 }).catch(() => wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' }))
 return
 }
    if (!this.data.file) { wx.showToast({ title: '请先选择文件', icon: 'none' }); return }
    if (this.data.file.size > 200 * 1024 * 1024) { wx.showToast({ title: '文件不能超过 200MB', icon: 'none' }); return }
    this.setData({ loading: true, report: '', reportBlocks: [] })
    wx.showLoading({ title: '分析中...' })
    analyzeMediaFile(this.data.file.path, this.data.prompt).then((res) => {
      const report = res.text || '未生成报告'
      this.setData({ report, reportBlocks: markdownToBlocks(report) })
      this.saveReportHistory(report)
      return fetchMe().then((user) => { getApp().globalData.user = user; this.setData({ user }) }).catch(() => null)
    }).catch((err) => {
      wx.showModal({ title: '分析失败', content: err.message || '请稍后重试', showCancel: false })
    }).finally(() => {
      wx.hideLoading()
      this.setData({ loading: false })
    })
  },

  copyReport() {
    if (!this.data.report) return
    wx.setClipboardData({ data: this.data.report })
  }
})
