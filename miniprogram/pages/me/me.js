const { ensureLogin, logout } = require('../../utils/auth')
const { fetchMe, checkIn, updateProfile, updatePassword } = require('../../utils/api')

Page({
  data: {
    themeClass: 'theme-light',
    user: null,
    refreshing: false,
    checkingIn: false,
    checkedInToday: false,
    checkInText: '每日打卡 +10 积分',
    savingProfile: false,
    savingPassword: false,
    profileForm: { display_name: '', email: '', phone: '' },
    passwordForm: { current_password: '', new_password: '' },
    themeOptions: [
      { value: 'system', label: '跟随系统' },
      { value: 'light', label: '浅色' },
      { value: 'dark', label: '深色' }
    ],
    themeMode: 'system',
    themeModeLabel: '跟随系统'
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.globalData.user) this.applyUser(app.globalData.user)
    else ensureLogin().then(({ user }) => this.applyUser(user)).catch(() => this.setData({ user: null }))
  },

  applyUser(user) {
    const visibleEmail = user && !user.isSyntheticEmail ? user.email : ''
    const lastCheckInAt = user && user.lastCheckInAt ? new Date(user.lastCheckInAt) : null
    const now = new Date()
    const checkedInToday = !!lastCheckInAt && lastCheckInAt.getFullYear() === now.getFullYear() && lastCheckInAt.getMonth() === now.getMonth() && lastCheckInAt.getDate() === now.getDate()
    this.setData({
      user,
      checkedInToday,
      checkInText: checkedInToday ? '今日已打卡' : '每日打卡 +10 积分',
      avatarText: user && user.displayName ? user.displayName.slice(0, 1) : '演',
      profileForm: {
        display_name: user && user.displayName !== '微信用户' ? user.displayName : '',
        email: visibleEmail,
        phone: user ? (user.phone || '') : ''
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

  dailyCheckIn() {
    if (this.data.checkedInToday || this.data.checkingIn) return
    this.setData({ checkingIn: true })
    checkIn().then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
      wx.showToast({ title: '打卡成功 +10', icon: 'success' })
    }).catch((err) => {
      const message = err.message || '请稍后重试'
      if (message.indexOf('Already checked in today') >= 0) {
        wx.showToast({ title: '今日已打卡', icon: 'none' })
        this.refreshUser()
      } else {
        wx.showModal({ title: '打卡失败', content: message, showCancel: false })
      }
    }).finally(() => this.setData({ checkingIn: false }))
  },

  onProfileInput(e) {
    const field = e.currentTarget.dataset.field
    this.setData({ [`profileForm.${field}`]: e.detail.value })
  },

  saveProfile() {
    const form = this.data.profileForm
    const payload = {}
    if (form.display_name) payload.display_name = form.display_name.trim()
    if (form.email) payload.email = form.email.trim()
    if (form.phone) payload.phone = form.phone.trim()
    if (!payload.display_name && !payload.email && !payload.phone) {
      wx.showToast({ title: '请先填写资料', icon: 'none' })
      return
    }
    this.setData({ savingProfile: true })
    updateProfile(payload).then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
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
      this.setData({ passwordForm: { current_password: '', new_password: '' } })
      wx.showToast({ title: '密码已设置', icon: 'success' })
    }).catch((err) => wx.showModal({ title: '设置失败', content: err.message || '微信首次设置密码无需旧密码；普通账号需要填写旧密码。', showCancel: false }))
      .finally(() => this.setData({ savingPassword: false }))
  },

  goLogin() { wx.navigateTo({ url: '/pages/login/login' }) },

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
