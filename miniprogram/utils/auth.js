const { login, fetchMe, setStoredToken, getStoredToken } = require('./api')

function getAppSafe() {
  try {
    return getApp()
  } catch (e) {
    return null
  }
}

function syncUserToApp(user, token) {
  const app = getAppSafe()
  if (app) {
    app.globalData.user = user || null
    if (token !== undefined) app.globalData.token = token || null
  }
}

function ensureLogin() {
  const token = getStoredToken()
  if (token) {
    return fetchMe()
      .then((user) => {
        syncUserToApp(user, token)
        return { user, token }
      })
      .catch(() => doLogin())
  }
  return doLogin()
}

function doLogin() {
  return login().then((result) => {
    syncUserToApp(result.user, result.token)
    return result
  })
}

function logout() {
  setStoredToken('')
  syncUserToApp(null, null)
}

module.exports = {
  ensureLogin,
  doLogin,
  logout,
  syncUserToApp
}
