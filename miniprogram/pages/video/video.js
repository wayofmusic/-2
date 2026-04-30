const { ensureLogin } = require('../../utils/auth')
const { analyzeMediaFile, fetchMe } = require('../../utils/api')

const DEFAULT_PROMPT = `你是一位专业的演讲表达教练。请分析这段演讲视频/音频，并用中文输出结构化报告：
1. 内容核心摘要
2. 表达优势
3. 需要改进的地方
4. 如果是视频，请分析肢体语言、表情、眼神和台风；如果是音频，请分析语速、停顿、情绪和感染力
5. 给出 3 条下一次练习建议
6. 最后给出百分制评分。`

function pushTextSegment(segments, text, type) {
  if (!text) return
  segments.push({ text, type: type || 'text', className: type ? `md-inline-${type}` : 'md-inline-text' })
}

function parseInlineMarkdown(text) {
  const source = String(text || '')
  const segments = []
  let index = 0
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g
  let match

  while ((match = pattern.exec(source)) !== null) {
    pushTextSegment(segments, source.slice(index, match.index), 'text')
    const token = match[0]
    if (token.startsWith('`')) pushTextSegment(segments, token.slice(1, -1), 'code')
    else if (token.startsWith('**')) pushTextSegment(segments, token.slice(2, -2), 'strong')
    else if (token.startsWith('__')) pushTextSegment(segments, token.slice(2, -2), 'strong')
    else if (token.startsWith('*')) pushTextSegment(segments, token.slice(1, -1), 'em')
    index = match.index + token.length
  }

  pushTextSegment(segments, source.slice(index), 'text')
  return segments.length ? segments : [{ text: source, type: 'text', className: 'md-inline-text' }]
}

function flushParagraph(blocks, paragraphLines) {
  if (!paragraphLines.length) return
  const text = paragraphLines.join('\n')
  blocks.push({ type: 'paragraph', className: 'md-p', segments: parseInlineMarkdown(text) })
  paragraphLines.length = 0
}

function markdownToBlocks(markdown) {
  const text = String(markdown || '').replace(/\r\n/g, '\n')
  const lines = text.split('\n')
  const blocks = []
  const paragraphLines = []
  let listItems = []
  let listType = 'unordered'

  const flushList = () => {
    if (!listItems.length) return
    blocks.push({ type: 'list', className: 'md-list', listType, items: listItems })
    listItems = []
    listType = 'unordered'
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
      blocks.push({ type: `heading${level}`, className: `md-h md-h${level}`, segments: parseInlineMarkdown(heading[2]) })
      return
    }

    if (/^[-*_]{3,}$/.test(line)) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push({ type: 'divider', className: 'md-hr' })
      return
    }

    const list = line.match(/^([-*+]\s+|\d+[.)]\s+)(.+)$/)
    if (list) {
      flushParagraph(blocks, paragraphLines)
      const isOrdered = /^\d/.test(list[1])
      if (listItems.length && listType !== (isOrdered ? 'ordered' : 'unordered')) flushList()
      listType = isOrdered ? 'ordered' : 'unordered'
      listItems.push({ marker: isOrdered ? `${listItems.length + 1}.` : '•', segments: parseInlineMarkdown(list[2]) })
      return
    }

    const quote = line.match(/^>\s*(.+)$/)
    if (quote) {
      flushParagraph(blocks, paragraphLines)
      flushList()
      blocks.push({ type: 'quote', className: 'md-quote', segments: parseInlineMarkdown(quote[1]) })
      return
    }

    flushList()
    paragraphLines.push(line)
  })

  flushParagraph(blocks, paragraphLines)
  flushList()

  return blocks.length ? blocks : [{ type: 'paragraph', className: 'md-p', segments: parseInlineMarkdown('未生成报告') }]
}

Page({
  data: {
    user: null,
    file: null,
    loading: false,
    report: '',
    reportBlocks: [],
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

  startAnalyze() {
    if (!this.data.user) { wx.navigateTo({ url: '/pages/login/login' }); return }
    if (!this.data.file) { wx.showToast({ title: '请先选择文件', icon: 'none' }); return }
    if (this.data.file.size > 200 * 1024 * 1024) { wx.showToast({ title: '文件不能超过 200MB', icon: 'none' }); return }
    this.setData({ loading: true, report: '', reportBlocks: [] })
    wx.showLoading({ title: '分析中...' })
    analyzeMediaFile(this.data.file.path, this.data.prompt).then((res) => {
      const report = res.text || '未生成报告'
      this.setData({ report, reportBlocks: markdownToBlocks(report) })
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
