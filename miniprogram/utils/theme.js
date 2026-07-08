const THEME_MODE_KEY = 'speechpro_theme_mode'
const THEME_MODES = ['system', 'light', 'dark']

function getSystemTheme() {
  try {
    const info = wx.getSystemInfoSync()
    return info.theme === 'dark' ? 'dark' : 'light'
  } catch (e) {
    return 'light'
  }
}

function normalizeThemeMode(mode) {
  return THEME_MODES.includes(mode) ? mode : 'system'
}

function getStoredThemeMode() {
  try {
    return normalizeThemeMode(wx.getStorageSync(THEME_MODE_KEY))
  } catch (e) {
    return 'system'
  }
}

function saveThemeMode(mode) {
  const normalized = normalizeThemeMode(mode)
  wx.setStorageSync(THEME_MODE_KEY, normalized)
  return normalized
}

function resolveTheme(mode, systemTheme) {
  const normalized = normalizeThemeMode(mode)
  if (normalized === 'dark') return 'dark'
  if (normalized === 'light') return 'light'
  return systemTheme === 'dark' ? 'dark' : 'light'
}

function getThemeClass(activeTheme) {
  return activeTheme === 'dark' ? 'theme-dark' : 'theme-light'
}

function getThemeModeLabel(mode) {
  if (mode === 'dark') return '深色'
  if (mode === 'light') return '浅色'
  return '跟随系统'
}

function applyChromeTheme(activeTheme) {
  const isDark = activeTheme === 'dark'
  wx.setNavigationBarColor({
    frontColor: isDark ? '#ffffff' : '#000000',
    backgroundColor: isDark ? '#0d0b08' : '#fff5e1'
  })
  if (wx.setTabBarStyle) {
    wx.setTabBarStyle({
      color: isDark ? '#9f9482' : '#8a8172',
      selectedColor: isDark ? '#f0c96b' : '#b8860b',
      backgroundColor: isDark ? '#15110c' : '#fffaf0',
      borderStyle: isDark ? 'black' : 'white'
    })
  }
  if (wx.setBackgroundColor) {
    wx.setBackgroundColor({
      backgroundColor: isDark ? '#0b0806' : '#fff5e1',
      backgroundColorTop: isDark ? '#0b0806' : '#fff5e1',
      backgroundColorBottom: isDark ? '#0b0806' : '#fff5e1'
    })
  }
}

module.exports = {
  THEME_MODES,
  getSystemTheme,
  normalizeThemeMode,
  getStoredThemeMode,
  saveThemeMode,
  resolveTheme,
  getThemeClass,
  getThemeModeLabel,
  applyChromeTheme
}
