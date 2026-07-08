const { ensureLogin } = require('../../utils/auth')
const { listMemories, createMemory, updateMemory, deleteMemory } = require('../../utils/api')
const { applyChromeTheme } = require('../../utils/theme')

const scopeOptions = [
  { value: 'global', label: '全局' },
  { value: 'speech', label: '讲稿' },
  { value: 'psychology', label: '演说信念' },
  { value: 'video-analysis', label: '专家点评' }
]
const categoryOptions = [
  { value: 'identity_role', label: '身份角色' },
  { value: 'expression_scene', label: '表达场景' },
  { value: 'audience_profile', label: '听众画像' },
  { value: 'expression_style', label: '表达风格' },
  { value: 'content_asset', label: '内容资产' },
  { value: 'expression_issue', label: '表达问题' },
  { value: 'psychological_state', label: '心理状态' },
  { value: 'growth_track', label: '成长轨迹' },
  { value: 'other', label: '其他' },
  { value: 'identity', label: '身份' },
  { value: 'style_preference', label: '风格偏好' },
  { value: 'common_scene', label: '常用场景' },
  { value: 'business_material', label: '业务素材' },
  { value: 'audience', label: '常见听众' },
  { value: 'speech_asset', label: '表达资产' },
  { value: 'psychology_pattern', label: '信念模式' }
]

function labelOf(options, value) {
  const item = options.find(option => option.value === value)
  return item ? item.label : value
}

Page({
  data: {
    themeClass: 'theme-light',
    scopeOptions,
    categoryOptions,
    importanceOptions: [5, 4, 3, 2, 1],
    scopeIndex: 0,
    categoryIndex: 0,
    importanceIndex: 1,
    form: { scope: 'global', category: 'identity_role', content: '', importance: 4 },
    memories: [],
    loading: false,
    saving: false
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) {
      const state = app.getThemeState()
      this.setData(state)
      applyChromeTheme(state.activeTheme || 'light')
    }
    ensureLogin().then(() => this.loadMemories()).catch(() => wx.showToast({ title: '登录失败', icon: 'none' }))
  },

  decorate(items) {
    return (items || []).map(item => Object.assign({}, item, {
      scopeLabel: labelOf(scopeOptions, item.scope),
      categoryLabel: labelOf(categoryOptions, item.category)
    }))
  },

  loadMemories() {
    this.setData({ loading: true })
    return listMemories()
      .then(items => this.setData({ memories: this.decorate(items) }))
      .catch(err => wx.showToast({ title: err.message || '加载失败', icon: 'none' }))
      .finally(() => this.setData({ loading: false }))
  },

  onScopeChange(e) {
    const index = Number(e.detail.value)
    this.setData({ scopeIndex: index, 'form.scope': scopeOptions[index].value })
  },

  onCategoryChange(e) {
    const index = Number(e.detail.value)
    this.setData({ categoryIndex: index, 'form.category': categoryOptions[index].value })
  },

  onImportanceChange(e) {
    const index = Number(e.detail.value)
    this.setData({ importanceIndex: index, 'form.importance': this.data.importanceOptions[index] })
  },

  onContentInput(e) {
    this.setData({ 'form.content': e.detail.value })
  },

  saveMemory() {
    const form = this.data.form
    if (!form.content.trim()) return wx.showToast({ title: '请填写记忆内容', icon: 'none' })
    this.setData({ saving: true })
    createMemory(Object.assign({}, form, { content: form.content.trim() }))
      .then(() => {
        this.setData({ form: { scope: 'global', category: 'identity_role', content: '', importance: 4 }, scopeIndex: 0, categoryIndex: 0, importanceIndex: 1 })
        wx.showToast({ title: '已保存', icon: 'success' })
        this.loadMemories()
      })
      .catch(err => wx.showToast({ title: err.message || '保存失败', icon: 'none' }))
      .finally(() => this.setData({ saving: false }))
  },

  archiveMemory(e) {
    const id = e.currentTarget.dataset.id
    updateMemory(id, { status: 'archived' }).then(() => {
      this.setData({ memories: this.data.memories.filter(item => item.id !== id) })
      wx.showToast({ title: '已归档', icon: 'success' })
    }).catch(err => wx.showToast({ title: err.message || '归档失败', icon: 'none' }))
  },

  removeMemory(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除表达记忆？',
      content: '删除后不可恢复。',
      confirmText: '删除',
      confirmColor: '#d84a3a',
      success: res => {
        if (!res.confirm) return
        deleteMemory(id).then(() => {
          this.setData({ memories: this.data.memories.filter(item => item.id !== id) })
          wx.showToast({ title: '已删除', icon: 'success' })
        }).catch(err => wx.showToast({ title: err.message || '删除失败', icon: 'none' }))
      }
    })
  }
})
