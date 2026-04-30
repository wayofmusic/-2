function readEnv(name: keyof ImportMetaEnv): string {
  return (import.meta.env[name] || '').trim();
}

export const env = {
  appName: readEnv('VITE_APP_NAME') || '演说大师',
  appDescription:
    readEnv('VITE_APP_DESCRIPTION') ||
    'AI 演讲教练，支持讲稿生成、演讲分析、心理疏导与会员积分体系。',
};
