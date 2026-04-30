const { doLogin } = require('../../utils/auth')

Page({
  data: {
    loading: false,
    themeClass: 'theme-light'
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
  },

  handleLogin() {
    if (this.data.loading) return
    this.setData({ loading: true })
    doLogin()
      .then(() => {
        wx.showToast({ title: '登录成功', icon: 'success' })
        wx.switchTab({ url: '/pages/index/index' })
      })
      .catch((err) => {
        wx.showModal({ title: '登录失败', content: err.message || '请稍后重试', showCancel: false })
      })
      .finally(() => {
        this.setData({ loading: false })
      })
  }
})
