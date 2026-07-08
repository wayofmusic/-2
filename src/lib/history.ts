import { apiGet, apiPost, apiPatch, apiDelete } from './api';

export interface ChatMessage {
  role: 'user' | 'model' | 'assistant' | 'system';
  text: string;
}

export interface ChatSession {
  id: string;
  userId: string;
  type: string;
  title: string;
  messages: ChatMessage[];
  extraData?: any;
  createdAt: string;
  updatedAt: string;
}

interface RawChatSession {
  id: string;
  user_id: string;
  type: string;
  title: string;
  extra_data?: any;
  created_at: string;
  updated_at: string;
  messages: { role: ChatMessage['role']; content: string; sort_order: number }[];
}

function mapSession(session: RawChatSession): ChatSession {
  return {
    id: session.id,
    userId: session.user_id,
    type: session.type,
    title: session.title,
    extraData: session.extra_data,
    createdAt: session.created_at,
    updatedAt: session.updated_at,
    messages: [...session.messages].sort((a,b) => a.sort_order - b.sort_order).map(m => ({ role: m.role, text: m.content })),
  };
}

export const saveChatSession = async (_userId: string, type: string, sessionId: string | null, title: string, messages: any[], extraData: any = {}): Promise<string> => {
  const payload = {
    title,
    extra_data: extraData,
    messages: messages.map((message: any) => ({ role: message.role, content: message.text ?? message.content ?? '' })),
  };
  const response = sessionId
    ? await apiPatch<RawChatSession>(`/api/history/${type}/${sessionId}`, payload)
    : await apiPost<RawChatSession>(`/api/history/${type}`, payload);
  return response.id;
};

export const getChatHistory = async (_userId: string, type: string): Promise<ChatSession[]> => {
  const sessions = await apiGet<RawChatSession[]>(`/api/history/${type}`);
  return sessions.map(mapSession);
};

export const deleteChatSession = async (type: string, sessionId: string): Promise<void> => {
  await apiDelete<{ ok: boolean }>(`/api/history/${type}/${sessionId}`);
};
