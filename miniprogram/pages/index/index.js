const { ensureLogin } = require('../../utils/auth')

Page({
  data: { user: null, themeClass: 'theme-light' },
  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.globalData.user) {
      this.setData({ user: app.globalData.user })
      return
    }
    ensureLogin().then(({ user }) => this.setData({ user })).catch(() => this.setData({ user: null }))
  },
  goLogin() { wx.navigateTo({ url: '/pages/login/login' }) },
  goSpeech() { wx.switchTab({ url: '/pages/speech/speech' }) },
  goPsychology() { wx.switchTab({ url: '/pages/psychology/psychology' }) },
  goVideo() { wx.switchTab({ url: '/pages/video/video' }) },
  goMe() { wx.switchTab({ url: '/pages/me/me' }) }
})
