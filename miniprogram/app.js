const { getStoredToken, fetchMe } = require('./utils/api')
const { getSystemTheme, getStoredThemeMode, saveThemeMode, resolveTheme, getThemeClass, getThemeModeLabel, applyChromeTheme } = require('./utils/theme')

function syncOpenPagesTheme(themeState) {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  pages.forEach((page) => {
    if (page && page.setData) page.setData(themeState)
  })
}

App({
  globalData: {
    user: null,
    token: null,
    themeMode: 'system',
    systemTheme: 'light',
    activeTheme: 'light',
    themeClass: 'theme-light',
    speechChatMessages: [],
    speechChatSessionId: ''
  },

  onLaunch() {
    this.initTheme()

    if (wx.onThemeChange) {
      wx.onThemeChange(({ theme: nextTheme }) => {
        this.globalData.systemTheme = nextTheme === 'dark' ? 'dark' : 'light'
        this.applyThemeMode(this.globalData.themeMode)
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
  },

  initTheme() {
    const systemTheme = getSystemTheme()
    const themeMode = getStoredThemeMode()
    this.globalData.systemTheme = systemTheme
    this.applyThemeMode(themeMode)
  },

  applyThemeMode(themeMode) {
    const activeTheme = resolveTheme(themeMode, this.globalData.systemTheme || getSystemTheme())
    this.globalData.themeMode = themeMode
    this.globalData.activeTheme = activeTheme
    this.globalData.themeClass = getThemeClass(activeTheme)
    this.globalData.themeModeLabel = getThemeModeLabel(themeMode)
    applyChromeTheme(activeTheme)
    const themeState = this.getThemeState()
    syncOpenPagesTheme(themeState)
    return themeState
  },

  setThemeMode(themeMode) {
    const savedMode = saveThemeMode(themeMode)
    return this.applyThemeMode(savedMode)
  },

  getThemeState() {
    return {
      themeMode: this.globalData.themeMode,
      activeTheme: this.globalData.activeTheme,
      themeClass: this.globalData.themeClass,
      themeModeLabel: this.globalData.themeModeLabel || getThemeModeLabel(this.globalData.themeMode)
    }
  }
})
