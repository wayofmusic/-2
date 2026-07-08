const { ensureLogin, logout } = require('../../utils/auth')
const { fetchMe, updateProfile, updatePassword, uploadAvatar, fetchAppFeatures } = require('../../utils/api')
const { applyChromeTheme } = require('../../utils/theme')

Page({
  data: {
    themeClass: 'theme-light',
    user: null,
    refreshing: false,
    savingProfile: false,
    savingPassword: false,
    activeAccountSheet: '',
    profileForm: { display_name: '', email: '', phone: '', avatarTempPath: '', avatarPreview: '' },
    passwordForm: { current_password: '', new_password: '' },
    themeOptions: [
      { value: 'system', label: '跟随系统' },
      { value: 'light', label: '浅色' },
      { value: 'dark', label: '深色' }
    ],
    themeMode: 'system',
    themeModeLabel: '跟随系统',
    wechatPayEnabled: false,
    checkinEnabled: false
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.getThemeState) {
      applyChromeTheme(app.getThemeState().activeTheme || 'light')
    } else {
      applyChromeTheme('light')
    }
    fetchAppFeatures().then((features) => {
      this.setData({
        wechatPayEnabled: !!features.wechat_pay_enabled,
        checkinEnabled: !!features.checkin_enabled
      })
    }).catch(() => this.setData({ wechatPayEnabled: false, checkinEnabled: false }))
    if (app.globalData.user) {
      this.applyUser(app.globalData.user)
      this.openProfilePromptIfNeeded(app.globalData.user)
    } else {
      ensureLogin().then(({ user }) => {
        this.applyUser(user)
        this.openProfilePromptIfNeeded(user)
      }).catch(() => this.setData({ user: null }))
    }
  },

  applyUser(user) {
    const visibleEmail = user && !user.isSyntheticEmail ? user.email : ''
    this.setData({
      user,
      avatarText: user && user.displayName ? user.displayName.slice(0, 1) : '演',
      profileForm: {
        display_name: user && user.displayName !== '微信用户' ? user.displayName : '',
        email: visibleEmail,
        phone: user ? (user.phone || '') : '',
        avatarTempPath: '',
        avatarPreview: user ? (user.photoURL || '') : ''
      }
    })
  },

  refreshUser() {
    this.setData({ refreshing: true })
    fetchMe().then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
      wx.showToast({ title: '已刷新', icon: 'success' })
    }).catch((err) => wx.showModal({ title: '刷新失败', content: err.message || '请稍后重试', showCancel: false }))
      .finally(() => this.setData({ refreshing: false }))
  },


  onProfileInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`profileForm.${field}`]: e.detail.value })
  },

  onChooseAvatar(e) {
    const avatarUrl = e.detail && e.detail.avatarUrl
    if (!avatarUrl) return
    this.setData({
      'profileForm.avatarTempPath': avatarUrl,
      'profileForm.avatarPreview': avatarUrl
    })
  },

  openProfilePromptIfNeeded(user) {
    const pending = wx.getStorageSync('speechpro_profile_prompt_pending')
    if (!pending || !user) return
    wx.removeStorageSync('speechpro_profile_prompt_pending')
    const needsProfile = !user.photoURL || !user.displayName || user.displayName === '微信用户'
    if (needsProfile) {
      this.setData({ activeAccountSheet: 'profile' })
    }
  },

  openAccountSheet(e) {
    const sheet = e.currentTarget.dataset.sheet
    this.setData({ activeAccountSheet: sheet })
  },

  closeAccountSheet() {
    if (this.data.savingProfile || this.data.savingPassword) return
    this.setData({ activeAccountSheet: '' })
  },

  noop() {},

  saveProfile() {
    const form = this.data.profileForm
    const payload = {}
    if (form.display_name) payload.display_name = form.display_name.trim()
    if (form.email) payload.email = form.email.trim()
    if (form.phone) payload.phone = form.phone.trim()
    if (!payload.display_name && !payload.email && !payload.phone && !form.avatarTempPath) {
      wx.showToast({ title: '请先填写资料', icon: 'none' })
      return
    }
    this.setData({ savingProfile: true })
    const uploadTask = form.avatarTempPath ? uploadAvatar(form.avatarTempPath) : Promise.resolve(null)
    uploadTask.then((avatarUser) => {
      if (!Object.keys(payload).length) return avatarUser || this.data.user
      return updateProfile(payload)
    }).then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
      this.setData({ activeAccountSheet: '' })
      wx.showToast({ title: '资料已保存', icon: 'success' })
    }).catch((err) => wx.showModal({ title: '保存失败', content: err.message || '请稍后重试', showCancel: false }))
      .finally(() => this.setData({ savingProfile: false }))
  },

  onPasswordInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`passwordForm.${field}`]: e.detail.value })
  },

  savePassword() {
    const form = this.data.passwordForm
    if (!form.new_password || form.new_password.length < 8) {
      wx.showToast({ title: '新密码至少 8 位', icon: 'none' })
      return
    }
    const payload = { new_password: form.new_password }
    if (form.current_password) payload.current_password = form.current_password
    this.setData({ savingPassword: true })
    updatePassword(payload).then(() => {
      this.setData({
        passwordForm: { current_password: '', new_password: '' },
        activeAccountSheet: ''
      })
      wx.showToast({ title: '密码已设置', icon: 'success' })
    }).catch((err) => wx.showModal({ title: '设置失败', content: err.message || '微信首次设置密码无需旧密码；普通账号需要填写旧密码。', showCancel: false }))
      .finally(() => this.setData({ savingPassword: false }))
  },

  goLogin() {
 ensureLogin().then(({ user }) => this.setData({ user })).catch(() => {
 wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
 })
 },

 goCheckin() { wx.navigateTo({ url: '/pages/checkin/checkin' }) },

 goMemory() { wx.navigateTo({ url: '/pages/memory/memory' }) },

 goPricing() { wx.navigateTo({ url: '/pages/pricing/pricing' }) },

  switchThemeMode(e) {
    const mode = e.currentTarget.dataset.mode
    const app = getApp()
    if (!app.setThemeMode) return
    const themeState = app.setThemeMode(mode)
    this.setData(themeState)
    wx.showToast({ title: `已切换为${themeState.themeModeLabel}`, icon: 'none' })
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前账号吗？',
      success: (res) => {
        if (res.confirm) {
          logout(); this.setData({ user: null }); wx.showToast({ title: '已退出', icon: 'success' })
        }
      }
    })
  }
})
