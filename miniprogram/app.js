const { getStoredToken, fetchMe } = require('./utils/api')

function getSystemTheme() {
  try {
    const info = wx.getSystemInfoSync()
    return info.theme === 'dark' ? 'dark' : 'light'
  } catch (e) {
    return 'light'
  }
}

function applyChromeTheme(theme) {
  const isDark = theme === 'dark'
  wx.setNavigationBarColor({
    frontColor: '#ffffff',
    backgroundColor: isDark ? '#0d0b08' : '#15120b'
  })
  if (wx.setTabBarStyle) {
    wx.setTabBarStyle({
      color: isDark ? '#9f9482' : '#8a8172',
      selectedColor: isDark ? '#f0c96b' : '#b8860b',
      backgroundColor: isDark ? '#15110c' : '#fffaf0',
      borderStyle: isDark ? 'black' : 'white'
    })
  }
}

App({
  globalData: {
    user: null,
    token: null,
    theme: 'light'
  },

  onLaunch() {
    const theme = getSystemTheme()
    this.globalData.theme = theme
    applyChromeTheme(theme)

    if (wx.onThemeChange) {
      wx.onThemeChange(({ theme: nextTheme }) => {
        const normalizedTheme = nextTheme === 'dark' ? 'dark' : 'light'
        this.globalData.theme = normalizedTheme
        applyChromeTheme(normalizedTheme)
      })
    }

    const token = getStoredToken()
    if (token) {
      this.globalData.token = token
      fetchMe()
        .then((user) => {
          this.globalData.user = user
        })
        .catch(() => {
          this.globalData.token = null
        })
    }
  }
})
