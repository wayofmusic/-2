const { ensureLogin } = require('../../utils/auth')
const { fetchMe } = require('../../utils/api')

Page({
  data: {
    user: null,
    themeClass: 'theme-light'
  },
  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.globalData.user) {
      this.setData({ user: app.globalData.user })
      return
    }
    ensureLogin().then(({ user }) => this.setData({ user }))
      .catch(() => this.setData({ user: null }))
  },
  goLogin() {
    ensureLogin().then(({ user }) => this.setData({ user })).catch(() => {
      wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' })
    })
  },
  goCheckin() { wx.navigateTo({ url: '/pages/checkin/checkin' }) },
  goSpeech() { wx.switchTab({ url: '/pages/speech-chat/speech-chat' }) },
  goPsychology() { wx.switchTab({ url: '/pages/psychology/psychology' }) },
  goVideo() { wx.switchTab({ url: '/pages/video/video' }) },
  goMe() { wx.switchTab({ url: '/pages/me/me' }) }
})
