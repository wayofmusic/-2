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

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  let response: Response;
  try {
    response = await fetch(path, { ...options, headers, signal: controller.signal });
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


export interface AIMessagePayload { role: 'user' | 'assistant' | 'system' | 'model'; content: string; }

export async function speechChat(systemInstruction: string, messages: AIMessagePayload[], userMessage: string) {
  return apiPost<{ text: string }>('/api/ai/speech/chat', {
    system_instruction: systemInstruction,
    messages,
    user_message: userMessage,
  });
}

export async function speechFinalize(prompt: string) {
  return apiPost<{ text: string }>('/api/ai/speech/finalize', { prompt });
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
  return apiPost<{ text: string }>('/api/media/analysis', {
    upload_id: uploadId,
    prompt,
  });
}
