const { doLogin } = require('../../utils/auth')

Page({
  data: {
    loading: false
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
