export interface ApiUser {
  id: string;
  uid: string;
  email: string;
  displayName?: string | null;
  photoURL?: string | null;
  points: number;
  credits: number;
  tier: 'regular' | 'vip';
  vipExpiresAt?: string | null;
  role: 'user' | 'admin';
  isActive: boolean;
  theme: 'light' | 'dark' | 'system';
  locale: string;
  checkInCount: number;
  lastCheckInAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawUser {
  id: string;
  email: string;
  display_name?: string | null;
  photo_url?: string | null;
  points: number;
  credits: number;
  tier: 'regular' | 'vip';
  vip_expires_at?: string | null;
  role: 'user' | 'admin';
  is_active?: boolean;
  theme: 'light' | 'dark' | 'system';
  locale: string;
  check_in_count: number;
  last_check_in_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: RawUser;
}

export interface PaymentOrder {
  out_trade_no: string;
  product_code: string;
  subject: string;
  amount_cents: number;
  amount_yuan: string;
  status: 'pending' | 'paid' | 'closed' | 'failed';
  payment_url?: string | null;
  qr_code?: string | null;
  qr_code_image_url?: string | null;
  paid_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaUploadInitResponse {
  upload_id: string;
  upload_url: string;
  object_key: string;
  expires_in: number;
  required_headers: Record<string, string>;
}

export interface MediaUploadPublic {
  upload_id: string;
  status: string;
  object_key: string;
  size_bytes: number;
}

const TOKEN_KEY='***';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function mapUser(user: RawUser): ApiUser {
  return {
    id: user.id,
    uid: user.id,
    email: user.email,
    displayName: user.display_name,
    photoURL: user.photo_url,
    points: user.points,
    credits: user.credits,
    tier: user.tier,
    vipExpiresAt: user.vip_expires_at,
    role: user.role,
    isActive: user.is_active !== false,
    theme: user.theme,
    locale: user.locale,
    checkInCount: user.check_in_count,
    lastCheckInAt: user.last_check_in_at,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
}

async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);
  let response: Response;
  try {
    const { timeoutMs: _timeoutMs, ...fetchOptions } = options;
    response = await fetch(path, { ...fetchOptions, headers, signal: controller.signal });
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new Error('请求超时，请检查网络后重试');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.message || 'Request failed');
  }
  return data as T;
}

function mapPaymentOrder(order: PaymentOrder): PaymentOrder {
  return order;
}

export async function login(email: string, password: string) {
  const result = await request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setStoredToken(result.access_token);
  return { user: mapUser(result.user), token: result.access_token };
}

export async function register(email: string, password: string, displayName?: string) {
  const result = await request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, display_name: displayName, displayName }),
  });
  setStoredToken(result.access_token);
  return { user: mapUser(result.user), token: result.access_token };
}

export async function fetchMe() {
  const result = await request<RawUser>('/api/auth/me');
  return mapUser(result);
}

export async function updateMyProfile(payload: { displayName?: string; theme?: 'light'|'dark'|'system'; locale?: string }) {
  const body: Record<string, unknown> = {};
  if (payload.displayName !== undefined) body.display_name = payload.displayName;
  if (payload.theme !== undefined) body.theme = payload.theme;
  if (payload.locale !== undefined) body.locale = payload.locale;
  const result = await request<RawUser>('/api/me/profile', { method: 'PATCH', body: JSON.stringify(body) });
  return mapUser(result);
}

export async function uploadMyAvatar(file: File) {
  const form = new FormData();
  form.append('file', file);
  const result = await request<RawUser>('/api/me/avatar', { method: 'POST', body: form });
  return mapUser(result);
}

export async function updateMyPassword(currentPassword: string, newPassword: string) {
  return request<{ message: string }>('/api/me/password', {
    method: 'PATCH',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export async function checkIn() {
  const result = await request<RawUser>('/api/me/check-in', { method: 'POST' });
  return mapUser(result);
}

export async function createPaymentOrder(productCode: string) {
  const result = await request<{ order: PaymentOrder }>('/api/payments/orders', {
    method: 'POST',
    body: JSON.stringify({ product_code: productCode }),
  });
  return mapPaymentOrder(result.order);
}

export async function fetchPaymentOrder(outTradeNo: string, refresh = false) {
  const suffix = refresh ? '?refresh=true' : '';
  const result = await request<{ order: PaymentOrder }>(`/api/payments/orders/${outTradeNo}${suffix}`);
  return mapPaymentOrder(result.order);
}

export async function consumePoints(points: number, credits: number = points) {
  const result = await request<RawUser>('/api/me/consume-points', {
    method: 'POST',
    body: JSON.stringify({ points, credits }),
  });
  return mapUser(result);
}

export async function apiGet<T>(path: string) { return request<T>(path); }
export async function apiPost<T>(path: string, body?: unknown) {
  return request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
}
export async function apiPut<T>(path: string, body?: unknown) {
  return request<T>(path, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) });
}
export async function apiPatch<T>(path: string, body?: unknown) {
  return request<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });
}
export async function apiDelete<T>(path: string) { return request<T>(path, { method: 'DELETE' }); }

export interface UserMemory {
  id: string;
  user_id: string;
  scope: string;
  category: string;
  content: string;
  source: string;
  importance: number;
  confidence: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export async function listMemories(scope?: string) {
  const query = scope ? `?scope=${encodeURIComponent(scope)}` : '';
  return apiGet<UserMemory[]>(`/api/memories${query}`);
}

export async function createMemory(payload: { scope: string; category: string; content: string; importance: number; status?: string; confidence?: number; source?: string }) {
  return apiPost<UserMemory>('/api/memories', { ...payload, source: payload.source || 'manual', status: payload.status || 'active', confidence: payload.confidence ?? 1 });
}

export interface MemoryExtractCandidate {
  scope: string;
  category: string;
  content: string;
  importance: number;
  confidence: number;
  reason: string;
}

export async function extractMemoryPreview(payload: { scope: string; text: string }) {
  return request<{ memories: MemoryExtractCandidate[] }>('/api/memories/extract-preview', {
    method: 'POST',
    body: JSON.stringify(payload),
    timeoutMs: 90000,
  });
}

export async function extractMemoryUploadPreview(scope: string, file: File) {
  const form = new FormData();
  form.append('scope', scope);
  form.append('file', file);
  return request<{ memories: MemoryExtractCandidate[] }>('/api/memories/extract-upload-preview', { method: 'POST', body: form, timeoutMs: 90000 });
}

export async function updateMemory(memoryId: string, payload: Partial<{ scope: string; category: string; content: string; importance: number; status: string }>) {
  return apiPatch<UserMemory>(`/api/memories/${memoryId}`, payload);
}

export async function deleteMemory(memoryId: string) {
  return apiDelete<{ ok: boolean }>(`/api/memories/${memoryId}`);
}


export interface AIMessagePayload { role: 'user' | 'assistant' | 'system' | 'model'; content: string; }

export async function speechChat(systemInstruction: string, messages: AIMessagePayload[], userMessage: string) {
  return apiPost<{ text: string }>('/api/ai/speech/chat', {
    system_instruction: systemInstruction,
    messages,
    user_message: userMessage,
  });
}

export async function speechFinalize(prompt: string) {
  // AI 生成讲稿可能需要较长时间，设置 60 秒超时
  return request<{ text: string }>('/api/ai/speech/finalize', {
    method: 'POST',
    body: JSON.stringify({ prompt }),
    timeoutMs: 60000,
  });
}

// 流式输出：聊天对话
export async function* speechChatStream(
  systemInstruction: string,
  messages: AIMessagePayload[],
  userMessage: string
): AsyncGenerator<string, void, unknown> {
  const token = getStoredToken();
  const response = await fetch('/api/ai/speech/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      system_instruction: systemInstruction,
      messages,
      user_message: userMessage,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `HTTP ${response.status}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) yield chunk;
    }
  } finally {
    reader.releaseLock();
  }
}

// 流式输出：生成讲稿
export async function* speechFinalizeStream(prompt: string): AsyncGenerator<string, void, unknown> {
  const token = getStoredToken();
  const response = await fetch('/api/ai/speech/finalize/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ prompt }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || `HTTP ${response.status}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) yield chunk;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function psychologyChat(systemInstruction: string, messages: AIMessagePayload[], userMessage: string) {
  return apiPost<{ text: string }>('/api/ai/psychology/chat', {
    system_instruction: systemInstruction,
    messages,
    user_message: userMessage,
  });
}

export async function videoAnalysis(prompt: string, file: File) {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('file', file);

  const response = await fetch('/api/ai/video-analysis', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.message || 'Request failed');
  }
  return data as { text: string };
}

export async function initMediaUpload(file: File) {
  return apiPost<MediaUploadInitResponse>('/api/media/uploads/init', {
    filename: file.name,
    mime_type: file.type || 'application/octet-stream',
    size_bytes: file.size,
  });
}

export async function completeMediaUpload(uploadId: string, etag?: string) {
  return apiPost<MediaUploadPublic>(`/api/media/uploads/${uploadId}/complete`, { etag });
}

export async function analyzeUploadedMedia(uploadId: string, prompt: string) {
  return request<{ text: string }>('/api/media/analysis', {
    method: 'POST',
    body: JSON.stringify({
      upload_id: uploadId,
      prompt,
    }),
    timeoutMs: 180000,
  });
}
