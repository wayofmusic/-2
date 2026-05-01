const { ensureLogin } = require('../../utils/auth')
const { checkIn, fetchMe } = require('../../utils/api')

function hasCheckedInToday(user) {
  const lastCheckInAt = user && user.lastCheckInAt ? new Date(user.lastCheckInAt) : null
  const now = new Date()
  return !!lastCheckInAt && lastCheckInAt.getFullYear() === now.getFullYear() && lastCheckInAt.getMonth() === now.getMonth() && lastCheckInAt.getDate() === now.getDate()
}

Page({
  data: {
    user: null,
    themeClass: 'theme-light',
    checkingIn: false,
    checkedInToday: false,
    checkInText: '每日打卡 +10'
  },
  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    if (app.globalData.user) {
      this.applyUser(app.globalData.user)
      return
    }
    ensureLogin().then(({ user }) => this.applyUser(user)).catch(() => this.setData({ user: null, checkedInToday: false, checkInText: '每日打卡 +10' }))
  },
  applyUser(user) {
    const checkedInToday = hasCheckedInToday(user)
    this.setData({
      user,
      checkedInToday,
      checkInText: checkedInToday ? '今日已打卡' : '每日打卡 +10'
    })
  },
  dailyCheckIn() {
    if (!this.data.user) { this.goLogin(); return }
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
        fetchMe().then((user) => { getApp().globalData.user = user; this.applyUser(user) }).catch(() => null)
      } else {
        wx.showModal({ title: '打卡失败', content: message, showCancel: false })
      }
    }).finally(() => this.setData({ checkingIn: false }))
  },
  goLogin() { wx.navigateTo({ url: '/pages/login/login' }) },
  goSpeech() { wx.switchTab({ url: '/pages/speech/speech' }) },
  goPsychology() { wx.switchTab({ url: '/pages/psychology/psychology' }) },
  goVideo() { wx.switchTab({ url: '/pages/video/video' }) },
  goMe() { wx.switchTab({ url: '/pages/me/me' }) }
})
