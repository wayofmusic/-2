import { useState, useEffect, useRef } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BookOpen, Plus, Trash2, Save, X, FileText, Loader2, UploadCloud } from 'lucide-react';
import { KnowledgeItem, fetchKnowledgeBase, saveKnowledgeItem, deleteKnowledgeItem } from '@/lib/knowledge';
import { toast } from 'sonner';

export function AdminKnowledge() {
    const [items, setItems] = useState<KnowledgeItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [editingItem, setEditingItem] = useState<KnowledgeItem | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        const data = await fetchKnowledgeBase();
        setItems(data);
        setLoading(false);
    };

    const handleCreateNew = () => {
        setEditingItem({
            id: 'kb_' + Date.now().toString(),
            title: '',
            module: 'both',
            keywords: '',
            content: ''
        });
    };

    const handleSave = async () => {
        if (!editingItem) return;
        if (!editingItem.title.trim() || !editingItem.keywords.trim() || !editingItem.content.trim()) {
            toast.error("标题、触发关键词、知识内容均为必填项");
            return;
        }
        setSaving(true);
        try {
            await saveKnowledgeItem({
                ...editingItem,
                keywords: editingItem.keywords.replace(/，/g, ',') // normalize commas
            });
            toast.success("知识库已保存");
            setEditingItem(null);
            loadData();
        } catch (e) {
            console.error(e);
            toast.error("保存失败");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!window.confirm("确定删除该知识库？此操作不可恢复。")) return;
        await deleteKnowledgeItem(id);
        toast.success("已删除");
        loadData();
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            if (event.target && event.target.result) {
                setEditingItem(prev => prev ? { 
                    ...prev, 
                    content: prev.content ? prev.content + '\n\n' + event.target.result : event.target.result as string 
                } : prev);
                toast.success("文件文本已成功追加至下方工作区");
            }
            if (fileInputRef.current) fileInputRef.current.value = ""; // Reset limit
        };
        reader.onerror = () => {
            toast.error("文件读取失败，请确保您上传的是纯文本 (.txt, .md 等) 文件");
        };
        reader.readAsText(file);
    };

    return (
        <Card>
            <CardHeader className="border-b border-border/20 flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-3">
                    <BookOpen className="w-5 h-5 text-primary" /> 全局专业知识库 (Global Knowledge Skills)
                </CardTitle>
                <Button size="sm" onClick={handleCreateNew} disabled={!!editingItem} className="font-sans">
                    <Plus className="w-4 h-4 mr-1" /> 新增专业知识
                </Button>
            </CardHeader>
            <CardContent className="p-8">
                {editingItem ? (
                    <div className="bg-muted/5 border border-border p-6 rounded-lg space-y-6 animate-in zoom-in-95 font-sans">
                        <div className="flex justify-between items-center border-b border-border/30 pb-4">
                            <h3 className="font-bold text-lg text-foreground">编辑专业知识卡片</h3>
                            <Button variant="ghost" size="sm" onClick={() => setEditingItem(null)} className="h-8 shadow-none"><X className="w-4 h-4 mr-1"/> 取消</Button>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-6">
                            <div>
                                <label className="block text-sm font-bold mb-2 text-foreground">知识标题 *</label>
                                <input
                                    value={editingItem.title}
                                    onChange={e => setEditingItem({...editingItem, title: e.target.value})}
                                    placeholder="如：马云的演讲黄金法则 / 认知行为疗法"
                                    className="w-full bg-background border border-border/50 p-3 text-sm focus:outline-none focus:border-primary/50 text-foreground rounded-md"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-bold mb-2 text-foreground">适用场景 (模块) *</label>
                                <select
                                    value={editingItem.module}
                                    onChange={e => setEditingItem({...editingItem, module: e.target.value as any})}
                                    className="w-full bg-background border border-border/50 p-3 text-sm focus:outline-none focus:border-primary/50 text-foreground rounded-md appearance-none"
                                >
                                    <option value="both">全站通用 (讲稿 + 心理)</option>
                                    <option value="speech">仅 演说讲稿生成</option>
                                    <option value="psychology">仅 心理疏导教练</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-bold mb-2 text-foreground">触发关键词 * <span className="font-normal text-muted-foreground text-xs">(英文逗号分隔)</span></label>
                            <input
                                value={editingItem.keywords}
                                onChange={e => setEditingItem({...editingItem, keywords: e.target.value})}
                                placeholder="如：乔布斯, 发布会, 创始人, 黄金法则"
                                className="w-full bg-background border border-border/50 p-3 text-sm focus:outline-none focus:border-primary/50 text-foreground rounded-md"
                            />
                            <p className="text-xs text-muted-foreground mt-1.5">当用户聊天的文本中包含任意这里的关键词时，这段专业知识将被以“技能增强”的形式无感注入给演说大师进行参考和应用。</p>
                        </div>

                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <label className="block text-sm font-bold text-foreground">专业知识内容 (TXT/MARKDOWN) *</label>
                                <div>
                                    <input 
                                        type="file" 
                                        accept=".txt,.md,.csv,.json"
                                        className="hidden" 
                                        ref={fileInputRef} 
                                        onChange={handleFileUpload} 
                                    />
                                    <Button 
                                        variant="outline" 
                                        size="sm" 
                                        className="h-7 text-xs"
                                        onClick={() => fileInputRef.current?.click()}
                                    >
                                        <UploadCloud className="w-3 h-3 mr-1" />
                                        上传文件解析内容
                                    </Button>
                                </div>
                            </div>
                            <textarea
                                value={editingItem.content}
                                onChange={e => setEditingItem({...editingItem, content: e.target.value})}
                                placeholder="在这里粘贴该体系下的长篇专业知识、SOP、操作指南、或是经典语录与经验...\n\n支持大段文本，如几千字的演讲指导书。\n文件上传会自动追加到这里。"
                                rows={12}
                                className="w-full bg-background border border-border/50 p-4 text-[13px] font-mono leading-relaxed focus:outline-none focus:border-primary/50 text-foreground/90 rounded-md resize-y"
                            />
                        </div>

                        <div className="pt-2 flex justify-end">
                            <Button onClick={handleSave} disabled={saving} className="px-6 rounded-full shadow-md">
                                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                                保存该技能库
                            </Button>
                        </div>
                    </div>
                ) : (
                    loading ? (
                        <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                    ) : items.length === 0 ? (
                        <div className="text-center py-16 text-muted-foreground border border-dashed border-border/60 rounded-lg">
                            <BookOpen className="w-10 h-10 mx-auto mb-4 opacity-50" />
                            <p>您还可以向演说大师“喂”各种绝密的私搭技巧、大师SOP或内部文件。</p>
                            <p className="text-sm mt-1">设置后，会在用户触发相关关键词时智能调取。</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {items.map(item => (
                                <div key={item.id} className="border border-border/50 bg-card rounded-lg p-5 flex flex-col justify-between hover:border-border hover:shadow-sm transition-all group group-hover">
                                    <div>
                                        <div className="flex justify-between items-start mb-2">
                                            <h4 className="font-bold text-foreground font-sans line-clamp-1" title={item.title}>{item.title}</h4>
                                            <span className="text-[10px] px-2 py-0.5 bg-primary/10 text-primary rounded font-mono block whitespace-nowrap">
                                                {item.module === 'both' ? '全局通用' : item.module === 'speech' ? '讲稿专属' : '咨询专属'}
                                            </span>
                                        </div>
                                        <p className="text-xs text-muted-foreground line-clamp-2 mt-2 leading-relaxed">
                                            {item.content}
                                        </p>
                                        <div className="mt-4 flex flex-wrap gap-1.5">
                                            {item.keywords.split(',').splice(0, 3).map((kw, idx) => (
                                                <span key={idx} className="bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground rounded">
                                                    #{kw.trim()}
                                                </span>
                                            ))}
                                            {item.keywords.split(',').length > 3 && <span className="bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground rounded">...</span>}
                                        </div>
                                    </div>
                                    <div className="mt-6 pt-4 border-t border-border/10 flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Button variant="ghost" size="sm" className="h-7 text-xs px-3" onClick={() => setEditingItem(item)}>编辑内容</Button>
                                        <Button variant="destructive" size="sm" className="h-7 text-xs px-2" onClick={() => handleDelete(item.id)}><Trash2 className="w-3 h-3" /></Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}
            </CardContent>
        </Card>
    );
}
