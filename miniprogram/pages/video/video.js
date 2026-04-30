const { ensureLogin } = require('../../utils/auth')
const { analyzeMediaFile, fetchMe } = require('../../utils/api')

const DEFAULT_PROMPT = `你是一位专业的演讲表达教练。请分析这段演讲视频/音频，并用中文输出结构化报告：
1. 内容核心摘要
2. 表达优势
3. 需要改进的地方
4. 如果是视频，请分析肢体语言、表情、眼神和台风；如果是音频，请分析语速、停顿、情绪和感染力
5. 给出 3 条下一次练习建议
6. 最后给出百分制评分。`

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderInlineMarkdown(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<span class="md-code">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

function flushParagraph(blocks, paragraphLines) {
  if (!paragraphLines.length) return
  const content = paragraphLines.map((line) => renderInlineMarkdown(line)).join('<br/>')
  blocks.push('<p class="md-p">' + content + '</p>')
  paragraphLines.length = 0
}

function markdownToHtml(markdown) {
  const text = String(markdown || '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const blocks = []
  const paragraphLines = []
  let listItems = []

  const flushList = () => {
    if (!listItems.length) return
    blocks.push('<ul class="md-ul">' + listItems.map((item) => '<li>' + renderInlineMarkdown(item) + '</li>').join('') + '</ul>')
    listItems = []
  }

  lines.forEach((rawLine) => {
    const line = rawLine.trim()
    if (!line) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      return
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      const level = Math.min(heading[1].length, 3)
      blocks.push('<h' + level + ' class="md-h md-h' + level + '">' + renderInlineMarkdown(heading[2]) + '</h' + level + '>')
      return
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push('<hr class="md-hr"/>')
      return
    }

    const list = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)(.+)$/)
    if (list) {
      flushParagraph(blocks, paragraphLines)
      listItems.push(list[1])
      return
    }

    const quote = line.match(/^>\s*(.+)$/)
    if (quote) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push('<blockquote class="md-quote">' + renderInlineMarkdown(quote[1]) + '</blockquote>')
      return
    }

    flushList()
    paragraphLines.push(line)
  })

  flushParagraph(blocks, paragraphLines)
  flushList()

  return blocks.join('') || '<p class="md-p">未生成报告</p>'
}

Page({
  data: {
    user: null,
    file: null,
    loading: false,
    report: '',
    reportHtml: '',
    prompt: DEFAULT_PROMPT
  },

  onShow() {
    const app = getApp()
    if (app.globalData.user) this.setData({ user: app.globalData.user })
    else ensureLogin().then(({ user }) => this.setData({ user })).catch(() => this.setData({ user: null }))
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
        this.setData({ file: { path: item.tempFilePath, size: item.size || 0, sizeText: this.formatSize(item.size || 0), type: 'video', name: '演讲视频' }, report: '', reportHtml: '' })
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
        this.setData({ file: { path: item.path, size: item.size || 0, sizeText: this.formatSize(item.size || 0), type: 'audio', name: item.name || '音频文件' }, report: '', reportHtml: '' })
      },
      fail: (err) => { if (err.errMsg && !err.errMsg.includes('cancel')) wx.showToast({ title: '选择音频失败', icon: 'none' }) }
    })
  },

  clearFile() { this.setData({ file: null, report: '', reportHtml: '' }) },

  startAnalyze() {
    if (!this.data.user) { wx.navigateTo({ url: '/pages/login/login' }); return }
    if (!this.data.file) { wx.showToast({ title: '请先选择文件', icon: 'none' }); return }
    if (this.data.file.size > 200 * 1024 * 1024) { wx.showToast({ title: '文件不能超过 200MB', icon: 'none' }); return }
    this.setData({ loading: true, report: '', reportHtml: '' })
    wx.showLoading({ title: '分析中...' })
    analyzeMediaFile(this.data.file.path, this.data.prompt).then((res) => {
      const report = res.text || '未生成报告'
      this.setData({ report, reportHtml: markdownToHtml(report) })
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
