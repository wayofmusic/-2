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

function normalizeAssetUrl(url) {
  if (!url) return ''
  if (/^https?:\/\//.test(url)) return url
  const origin = API_BASE_URL.replace(/\/api\/?$/, '')
  return `${origin}${url.startsWith('/') ? url : `/${url}`}`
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
    photoURL: normalizeAssetUrl(raw.photo_url || raw.photoURL || ''),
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

function createUtf8StreamDecoder() {
  if (typeof TextDecoder !== 'undefined') {
    const decoder = new TextDecoder('utf-8')
    return {
      decode(buffer, done) {
        return decoder.decode(buffer, { stream: !done })
      }
    }
  }

  let pending = []
  return {
    decode(buffer, done) {
      const bytes = pending.concat(Array.prototype.slice.call(new Uint8Array(buffer || new ArrayBuffer(0))))
      pending = []
      let result = ''
      for (let i = 0; i < bytes.length; i += 1) {
        const byte = bytes[i]
        if (byte < 0x80) {
          result += String.fromCharCode(byte)
          continue
        }
        let needed = 0
        let code = 0
        if ((byte & 0xe0) === 0xc0) { needed = 1; code = byte & 0x1f }
        else if ((byte & 0xf0) === 0xe0) { needed = 2; code = byte & 0x0f }
        else if ((byte & 0xf8) === 0xf0) { needed = 3; code = byte & 0x07 }
        else { continue }
        if (i + needed >= bytes.length) {
          pending = bytes.slice(i)
          break
        }
        for (let j = 1; j <= needed; j += 1) code = (code << 6) | (bytes[i + j] & 0x3f)
        i += needed
        if (code > 0xffff) {
          code -= 0x10000
          result += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff))
        } else {
          result += String.fromCharCode(code)
        }
      }
      if (done && pending.length) pending = []
      return result
    }
  }
}

function requestStream(path, options = {}) {
  const token = getStoredToken()
  const header = Object.assign({
    'Content-Type': 'application/json',
    Accept: 'text/plain'
  }, options.header || {})

  if (token) {
    header.Authorization = `Bearer ${token}`
  }

  return new Promise((resolve, reject) => {
    let fullText = ''
    let settled = false
    const decoder = createUtf8StreamDecoder()
    const task = wx.request({
      url: `${API_BASE_URL}${path}`,
      method: options.method || 'POST',
      data: options.data || {},
      header,
      timeout: options.timeout || 120000,
      enableChunked: true,
      responseType: 'arraybuffer',
      success(res) {
        if (settled) return
        settled = true
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const finalChunk = fullText
            ? decoder.decode(new ArrayBuffer(0), true)
            : decoder.decode(res.data || new ArrayBuffer(0), true)
          if (finalChunk) {
            fullText += finalChunk
            if (options.onChunk) options.onChunk(finalChunk, fullText)
          }
          resolve({ text: fullText })
          return
        }
        let detail = `请求失败：${res.statusCode}`
        try {
          const body = decoder.decode(res.data, true)
          const parsed = JSON.parse(body || '{}')
          detail = parsed.detail || parsed.message || detail
        } catch (e) {}
        reject(new Error(detail))
      },
      fail(err) {
        if (settled) return
        settled = true
        reject(new Error(err.errMsg || '网络连接失败'))
      }
    })

    if (task && task.onChunkReceived) {
      task.onChunkReceived((res) => {
        const chunk = decoder.decode(res.data, false)
        if (!chunk) return
        fullText += chunk
        if (options.onChunk) options.onChunk(chunk, fullText)
      })
    }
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
  return request('/me/profile', {
    method: 'PATCH',
    data: payload
  }).then(normalizeUser)
}

function uploadAvatar(filePath) {
  const token = getStoredToken()
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${API_BASE_URL}/me/avatar`,
      filePath,
      name: 'file',
      header: token ? { Authorization: `Bearer ${token}` } : {},
      timeout: 60000,
      success(res) {
        let data = {}
        try { data = JSON.parse(res.data || '{}') } catch (e) { data = {} }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(normalizeUser(data))
          return
        }
        reject(new Error(data.detail || data.message || `头像上传失败：${res.statusCode}`))
      },
      fail(err) {
        reject(new Error(err.errMsg || '头像上传失败，请检查网络'))
      }
    })
  })
}

function checkIn() {
  return request('/me/check-in', { method: 'POST' }).then(normalizeUser)
}

function normalizeHistorySession(session) {
  if (!session) return null
  return {
    id: session.id,
    type: session.type,
    title: session.title || '未命名记录',
    extraData: session.extra_data || {},
    createdAt: session.created_at,
    updatedAt: session.updated_at,
    messages: (session.messages || []).map((message) => ({
      id: message.id,
      role: message.role === 'model' ? 'assistant' : message.role,
      content: message.content || '',
      sortOrder: message.sort_order || 0
    }))
  }
}

function listHistory(type) {
  return request(`/history/${type}`).then((items) => (items || []).map(normalizeHistorySession))
}

function createHistory(type, payload) {
  return request(`/history/${type}`, { method: 'POST', data: payload }).then(normalizeHistorySession)
}

function updateHistory(type, sessionId, payload) {
  return request(`/history/${type}/${sessionId}`, { method: 'PATCH', data: payload }).then(normalizeHistorySession)
}

function deleteHistory(type, sessionId) {
  return request(`/history/${type}/${sessionId}`, { method: 'DELETE' })
}

function listMemories(scope) {
  return request(`/memories${scope ? `?scope=${encodeURIComponent(scope)}` : ''}`)
}

function createMemory(payload) {
  return request('/memories', { method: 'POST', data: Object.assign({ source: 'manual', status: 'active', confidence: 1 }, payload) })
}

function updateMemory(memoryId, payload) {
  return request(`/memories/${memoryId}`, { method: 'PATCH', data: payload })
}

function deleteMemory(memoryId) {
  return request(`/memories/${memoryId}`, { method: 'DELETE' })
}

function updatePassword(payload) {
  return request('/me/password', {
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

function speechChatStream(systemInstruction, messages, userMessage, onChunk) {
  return requestStream('/ai/speech/chat/stream', {
    method: 'POST',
    data: {
      system_instruction: systemInstruction,
      messages,
      user_message: userMessage
    },
    timeout: 120000,
    onChunk
  })
}

function speechFinalize(prompt) {
  return request('/ai/speech/finalize', {
    method: 'POST',
    data: { prompt },
    timeout: 90000
  })
}

function speechFinalizeStream(prompt, onChunk) {
  return requestStream('/ai/speech/finalize/stream', {
    method: 'POST',
    data: { prompt },
    timeout: 180000,
    onChunk
  })
}

function checkSpeechReadiness(messages) {
  return request('/ai/speech/check-readiness', {
    method: 'POST',
    data: { messages },
    timeout: 30000
  })
}

function fetchAppFeatures() {
  return request('/app/features')
}

function createWechatJsapiOrder(productCode) {
  return request('/payments/wechat/jsapi-orders', {
    method: 'POST',
    data: { product_code: productCode },
    timeout: 60000
  })
}

function fetchPaymentOrder(outTradeNo, refresh) {
  return request(`/payments/orders/${outTradeNo}${refresh ? '?refresh=true' : ''}`)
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

function psychologyChatStream(systemInstruction, messages, userMessage, onChunk) {
  return requestStream('/ai/psychology/chat/stream', {
    method: 'POST',
    data: {
      system_instruction: systemInstruction,
      messages,
      user_message: userMessage
    },
    timeout: 120000,
    onChunk
  })
}

module.exports = {
  request,
  requestStream,
  getStoredToken,
  setStoredToken,
  normalizeUser,
  login,
  loginWithWechatCode,
  fetchMe,
  updateProfile,
  uploadAvatar,
  checkIn,
  listHistory,
  createHistory,
  updateHistory,
  deleteHistory,
  listMemories,
  createMemory,
  updateMemory,
  deleteMemory,
  updatePassword,
  fetchAppFeatures,
  createWechatJsapiOrder,
  fetchPaymentOrder,
  analyzeMediaFile,
  speechChat,
  speechChatStream,
  speechFinalize,
  speechFinalizeStream,
  checkSpeechReadiness,
  psychologyChat,
  psychologyChatStream
}
