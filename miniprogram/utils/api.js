const { API_BASE_URL } = require('./config')

const TOKEN_KEY = 'speechpro_token'

function getStoredToken() {
  return wx.getStorageSync(TOKEN_KEY) || ''
}

function setStoredToken(token) {
  if (token) {
    wx.setStorageSync(TOKEN_KEY, token)
  } else {
    wx.removeStorageSync(TOKEN_KEY)
  }
}

function normalizeUser(raw) {
  if (!raw) return null
  return {
    id: raw.id,
    uid: raw.id,
    email: raw.email,
    isSyntheticEmail: /^wx_.+@wx\.speech\.xuebage\.top$/.test(raw.email || ''),
    displayName: raw.display_name || raw.displayName || '微信用户',
    phone: raw.phone || '',
    photoURL: raw.photo_url || raw.photoURL || '',
    points: raw.points || 0,
    credits: raw.credits || 0,
    tier: raw.tier || 'regular',
    role: raw.role || 'user',
    theme: raw.theme || 'system',
    locale: raw.locale || 'zh',
    isActive: raw.is_active !== false,
    checkInCount: raw.check_in_count || 0,
    lastCheckInAt: raw.last_check_in_at || null
  }
}

function request(path, options = {}) {
  const token = getStoredToken()
  const header = Object.assign({
    'Content-Type': 'application/json'
  }, options.header || {})

  if (token) {
    header.Authorization = `Bearer ${token}`
  }

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${API_BASE_URL}${path}`,
      method: options.method || 'GET',
      data: options.data || {},
      header,
      timeout: options.timeout || 30000,
      success(res) {
        const data = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data)
          return
        }
        const detail = data.detail || data.message || `请求失败：${res.statusCode}`
        reject(new Error(detail))
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络连接失败'))
      }
    })
  })
}

function loginWithWechatCode(code) {
  return request('/mp/auth/login', {
    method: 'POST',
    data: { code }
  }).then((result) => {
    setStoredToken(result.access_token)
    return {
      token: result.access_token,
      user: normalizeUser(result.user)
    }
  })
}

function wxLogin() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) resolve(res.code)
        else reject(new Error('微信登录未返回 code'))
      },
      fail(err) {
        reject(new Error(err.errMsg || '微信登录失败'))
      }
    })
  })
}

function login() {
  return wxLogin().then(loginWithWechatCode)
}

function fetchMe() {
  return request('/auth/me').then(normalizeUser)
}

function updateProfile(payload) {
  return request('/users/profile', {
    method: 'PATCH',
    data: payload
  }).then(normalizeUser)
}

function updatePassword(payload) {
  return request('/users/password', {
    method: 'PATCH',
    data: payload
  })
}

function speechChat(systemInstruction, messages, userMessage) {
  return request('/ai/speech/chat', {
    method: 'POST',
    data: {
      system_instruction: systemInstruction,
      messages,
      user_message: userMessage
    },
    timeout: 60000
  })
}

function speechFinalize(prompt) {
  return request('/ai/speech/finalize', {
    method: 'POST',
    data: { prompt },
    timeout: 90000
  })
}

function analyzeMediaFile(filePath, prompt) {
  const token = getStoredToken()
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${API_BASE_URL}/ai/video-analysis`,
      filePath,
      name: 'file',
      formData: { prompt },
      header: token ? { Authorization: `Bearer ${token}` } : {},
      timeout: 180000,
      success(res) {
        let data = {}
        try { data = JSON.parse(res.data || '{}') } catch (e) { data = {} }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data)
          return
        }
        reject(new Error(data.detail || data.message || `分析失败：${res.statusCode}`))
      },
      fail(err) {
        reject(new Error(err.errMsg || '上传失败，请检查网络'))
      }
    })
  })
}

function psychologyChat(systemInstruction, messages, userMessage) {
  return request('/ai/psychology/chat', {
    method: 'POST',
    data: {
      system_instruction: systemInstruction,
      messages,
      user_message: userMessage
    },
    timeout: 60000
  })
}

module.exports = {
  request,
  getStoredToken,
  setStoredToken,
  normalizeUser,
  login,
  loginWithWechatCode,
  fetchMe,
  updateProfile,
  updatePassword,
  analyzeMediaFile,
  speechChat,
  speechFinalize,
  psychologyChat
}
