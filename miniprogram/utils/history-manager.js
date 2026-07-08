function truncateText(text, limit) {
  const clean = `${text || ''}`.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  return clean.length > limit ? `${clean.slice(0, limit)}...` : clean
}

function formatHistoryTime(value) {
  if (!value) return '刚刚'
  const date = new Date(value)
  if (isNaN(date.getTime())) return '刚刚'
  const now = new Date()
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const isYesterday = date.getFullYear() === yesterday.getFullYear() && date.getMonth() === yesterday.getMonth() && date.getDate() === yesterday.getDate()
  const h = `${date.getHours()}`.padStart(2, '0')
  const m = `${date.getMinutes()}`.padStart(2, '0')
  if (sameDay) return `今天 ${h}:${m}`
  if (isYesterday) return `昨天 ${h}:${m}`
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`
}

function getMessages(session) {
  return session && session.messages ? session.messages : []
}

function decorateConversationSession(session, options) {
  const opts = options || {}
  const messages = getMessages(session)
  const userMessages = messages.filter((m) => m.role === 'user' && m.content)
  const assistantCount = messages.filter((m) => (m.role === 'assistant' || m.role === 'model') && m.content).length
  const roundCount = Math.max(userMessages.length, assistantCount)
  const generatedScript = session && session.extraData && session.extraData.generatedScript
  const firstUser = userMessages[0]
  return Object.assign({}, session, {
    displayTitle: session.title || opts.defaultTitle || '未命名记录',
    summary: truncateText(firstUser ? firstUser.content : (opts.emptySummary || '暂无对话摘要'), 42),
    updatedText: formatHistoryTime(session.updatedAt || session.createdAt),
    messageCountText: `${roundCount || messages.length || 0} 轮`,
    hasGeneratedScript: !!generatedScript
  })
}

function decorateQuickSession(session) {
  const extra = session.extraData || {}
  const form = extra.formData || {}
  const generatedScript = extra.generatedScript || ''
  return Object.assign({}, session, {
    displayTitle: session.title || form.topic || '快速生成讲稿',
    summary: truncateText(form.goal || form.content || '快速生成记录', 42),
    updatedText: formatHistoryTime(session.updatedAt || session.createdAt),
    messageCountText: form.duration ? `时长 ${form.duration}` : '快速生成',
    hasGeneratedScript: !!generatedScript
  })
}

function decorateReportSession(session) {
  const messages = getMessages(session)
  const user = messages.find((m) => m.role === 'user' && m.content)
  const assistant = messages.find((m) => (m.role === 'assistant' || m.role === 'model') && m.content)
  return Object.assign({}, session, {
    displayTitle: session.title || '专家点评报告',
    summary: truncateText(user ? user.content : (assistant ? assistant.content : '测评报告'), 42),
    updatedText: formatHistoryTime(session.updatedAt || session.createdAt),
    messageCountText: '测评报告',
    hasGeneratedScript: !!assistant
  })
}

function buildConversationExportText(session, label) {
  const lines = []
  lines.push(`《${session.displayTitle || session.title || label || '历史记录'}》`)
  lines.push('')
  lines.push(`更新时间：${formatHistoryTime(session.updatedAt || session.createdAt)}`)
  lines.push(`对话轮次：${session.messageCountText || ''}`)
  lines.push('')
  lines.push('【对话记录】')
  getMessages(session).forEach((message) => {
    if (!message.content) return
    const role = message.role === 'assistant' || message.role === 'model' ? (label === '演说信念' ? '心理顾问' : '演说专家') : '用户'
    lines.push('')
    lines.push(`${role}：`)
    lines.push(message.content)
  })
  const generatedScript = session.extraData && session.extraData.generatedScript
  if (generatedScript) {
    lines.push('')
    lines.push('【正式讲稿】')
    lines.push(generatedScript)
  }
  return lines.join('\n')
}

function buildQuickExportText(session) {
  const extra = session.extraData || {}
  const form = extra.formData || {}
  const lines = []
  lines.push(`《${session.displayTitle || session.title || form.topic || '快速生成讲稿'}》`)
  lines.push('')
  lines.push(`更新时间：${formatHistoryTime(session.updatedAt || session.createdAt)}`)
  lines.push('')
  lines.push('【填写信息】')
  lines.push(`演讲主题：${form.topic || ''}`)
  lines.push(`目标听众：${form.audience || ''}`)
  lines.push(`演讲目标：${form.goal || ''}`)
  lines.push(`预计时长：${form.duration || ''}`)
  if (form.style) lines.push(`演讲风格：${form.style}`)
  lines.push(`核心内容：${form.content || ''}`)
  if (extra.generatedScript) {
    lines.push('')
    lines.push('【正式讲稿】')
    lines.push(extra.generatedScript)
  }
  return lines.join('\n')
}

function buildReportExportText(session, reportLabel) {
  const assistant = getMessages(session).find((m) => (m.role === 'assistant' || m.role === 'model') && m.content)
  const lines = []
  lines.push(`《${session.displayTitle || session.title || reportLabel || '专家点评报告'}》`)
  lines.push('')
  lines.push(`更新时间：${formatHistoryTime(session.updatedAt || session.createdAt)}`)
  lines.push('')
  lines.push(`【${reportLabel || '专家点评报告'}】`)
  lines.push(assistant ? assistant.content : '')
  return lines.join('\n')
}

module.exports = {
  truncateText,
  formatHistoryTime,
  decorateConversationSession,
  decorateQuickSession,
  decorateReportSession,
  buildConversationExportText,
  buildQuickExportText,
  buildReportExportText
}
