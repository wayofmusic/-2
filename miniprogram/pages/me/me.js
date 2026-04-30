const { ensureLogin, logout } = require('../../utils/auth')
const { fetchMe } = require('../../utils/api')

Page({
  data: {
    user: null,
    refreshing: false
  },

  onShow() {
    const app = getApp()
    if (app.globalData.user) {
      this.setData({ user: app.globalData.user })
    } else {
      ensureLogin()
        .then(({ user }) => this.setData({ user }))
        .catch(() => this.setData({ user: null }))
    }
  },

  refreshUser() {
    this.setData({ refreshing: true })
    fetchMe()
      .then((user) => {
        getApp().globalData.user = user
        this.setData({ user })
        wx.showToast({ title: '已刷新', icon: 'success' })
      })
      .catch((err) => wx.showModal({ title: '刷新失败', content: err.message || '请稍后重试', showCancel: false }))
      .finally(() => this.setData({ refreshing: false }))
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出当前微信账号吗？',
      success: (res) => {
        if (res.confirm) {
          logout()
          this.setData({ user: null })
          wx.showToast({ title: '已退出', icon: 'success' })
        }
      }
    })
  }
})
