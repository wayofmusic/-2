import { apiDelete, apiGet, apiPost, apiPut } from './api';

export interface KnowledgeItem {
  id: string;
  title: string;
  module: 'speech' | 'psychology' | 'both';
  keywords: string;
  content: string;
}

export async function fetchKnowledgeBase(): Promise<KnowledgeItem[]> {
  try {
    return await apiGet<KnowledgeItem[]>('/api/app/knowledge');
  } catch (e) {
    console.error('Failed to fetch knowledge base', e);
    return [];
  }
}

export async function saveKnowledgeItem(item: KnowledgeItem): Promise<void> {
  if (item.id) {
    await apiPut(`/api/admin/knowledge/${item.id}`, item);
    return;
  }
  await apiPost('/api/admin/knowledge', item);
}

export async function deleteKnowledgeItem(id: string): Promise<void> {
  await apiDelete(`/api/admin/knowledge/${id}`);
}

export function injectKnowledge(userMsg: string, knowledgeList: KnowledgeItem[], targetModule: 'speech' | 'psychology'): string {
  const relevantKBs = knowledgeList.filter((kb) => {
    if (kb.module !== 'both' && kb.module !== targetModule) return false;
    if (!kb.keywords) return false;
    const kwList = kb.keywords.split(/[,，、|\n]+/).map((k) => k.trim()).filter(Boolean);
    return kwList.some((kw) => userMsg.toLowerCase().includes(kw.toLowerCase()));
  });

  if (relevantKBs.length === 0) return userMsg;

  const extraContext = relevantKBs
    .map((kb) => `【参考知识引擎：${kb.title}】\n${kb.content}`)
    .join('\n\n---\n\n');

  return `${userMsg}\n\n==========\n(以下为系统自动为您检索的权威解答参考规范。请在生成回复时，无缝且自然地应用这些知识作为您的专业背书，像一位绝顶高手一样解答，但绝对不要提级“根据参考资料”、“系统提示”等字眼，要表现得这些本来就是您自己的知识池)：\n\n${extraContext}`;
}
