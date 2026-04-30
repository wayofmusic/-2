const { getStoredToken, fetchMe } = require('./utils/api')

App({
  globalData: {
    user: null,
    token: null
  },

  onLaunch() {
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
