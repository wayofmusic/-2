import { apiGet } from './api';

export interface AIConfig {
  video_direct_upload_enabled?: boolean;
  provider_type?: 'google' | 'custom';
  custom_base_url?: string;
  custom_model?: string;
  is_paid_enabled?: boolean;
  paid_base_url?: string;
  paid_model?: string;
}

export interface PromptConfig {
  video_analysis_prompt?: string | null;
  speech_generator_chat_prompt?: string | null;
  speech_interview_prompt?: string | null;
  psychology_prompt?: string | null;
}

export async function getPromptConfig(): Promise<PromptConfig> {
  try {
    return await apiGet<PromptConfig>('/api/app/prompts');
  } catch (err) {
    console.warn('Failed to fetch prompt config, using defaults');
    return {};
  }
}

export async function getGlobalAIConfig(): Promise<AIConfig> {
  try {
    return await apiGet<AIConfig>('/api/app/ai-config');
  } catch (err) {
    console.warn('Failed to fetch AI config, using defaults');
    return {};
  }
}
