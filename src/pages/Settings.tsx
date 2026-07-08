import { useState, useEffect } from 'react';
import { useUserStore } from '@/store/userStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Moon, Sun, User, Key, Save, Loader2, Camera } from 'lucide-react';
import { toast } from 'sonner';
import { updateMyPassword, updateMyProfile, uploadMyAvatar } from '@/lib/api';
import { applyTheme } from '@/lib/theme';
import { MemoryManager } from '@/components/MemoryManager';

export default function Settings() {
  const { profile, setProfile, setUser } = useUserStore();
  const [displayName, setDisplayName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
  }, [profile]);

  const avatarSrc = profile?.photoURL || '';
  const avatarText = (profile?.displayName || profile?.email || '演').slice(0, 1).toUpperCase();

  const applyUpdatedUser = (updated: any) => {
    setProfile(updated);
    setUser(updated);
  };

  const handleAvatarUpload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('请选择 JPG、PNG 或 WebP 图片');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('头像图片不能超过 2MB');
      return;
    }
    setUploadingAvatar(true);
    try {
      const updated = await uploadMyAvatar(file);
      applyUpdatedUser(updated);
      toast.success('头像已更新');
    } catch (error: any) {
      toast.error('头像上传失败: ' + (error.message || '未知错误'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleThemeChange = async (theme: 'light' | 'dark') => {
    const previousTheme = profile?.theme;
    applyTheme(theme);
    if (profile) {
      const optimistic = { ...profile, theme };
      setProfile(optimistic);
      setUser(optimistic);
    }
    try {
      const updated = await updateMyProfile({ theme });
      applyUpdatedUser(updated);
      applyTheme(updated.theme);
      toast.success(theme === 'dark' ? '已切换为深色模式' : '已切换为浅色模式');
    } catch (error: any) {
      applyTheme(previousTheme || 'system');
      toast.error(error.message || '主题更新失败');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setUpdatingProfile(true);
    try {
      const updated = await updateMyProfile({ displayName: displayName.trim() });
      applyUpdatedUser(updated);
      toast.success('称呼已更新');
    } catch (error: any) {
      toast.error('更新失败: ' + (error.message || '未知错误'));
    } finally {
      setUpdatingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || password.length < 8) {
      toast.error('请输入当前密码，并确保新密码至少 8 位');
      return;
    }
    setUpdatingPassword(true);
    try {
      await updateMyPassword(currentPassword, password);
      toast.success('密码已成功更新');
      setCurrentPassword('');
      setPassword('');
    } catch (error: any) {
      toast.error('修改密码失败: ' + (error.message || '未知错误'));
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-12 pb-20">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">账户管理</span>
        <h2 className="text-[32px] font-sans font-light mb-4">系统设置</h2>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm"><User className="w-4 h-4" /> 个人资料</CardTitle>
          </CardHeader>
          <CardContent className="pt-6 space-y-6">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl overflow-hidden bg-primary/10 border border-primary/20 flex items-center justify-center text-2xl font-bold text-primary shrink-0">
                {avatarSrc ? <img src={avatarSrc} alt="头像" className="w-full h-full object-cover" /> : avatarText}
              </div>
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-medium cursor-pointer hover:opacity-90">
                  {uploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                  上传头像
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingAvatar}
                    onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                  />
                </label>
                <p className="text-[11px] text-muted-foreground">支持 JPG / PNG / WebP，最大 2MB。</p>
              </div>
            </div>

            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block font-bold">你的称呼 (Display Name)</label>
                <div className="flex gap-2">
                  <Input placeholder="请输入你的称呼" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
                  <Button type="submit" disabled={updatingProfile || !displayName.trim()}>
                    {updatingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">头像和称呼会用于账户展示，称呼也会用于演说分析报告中。</p>
            </form>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm"><Key className="w-4 h-4" /> 安全设置</CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <Input type="password" placeholder="当前密码" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              <div>
                <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block font-bold">修改登录密码</label>
                <div className="flex gap-2">
                  <Input type="password" placeholder="输入新密码 (至少8位)" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <Button type="submit" disabled={updatingPassword || password.length < 8} variant="outline">
                    {updatingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm"><Moon className="w-4 h-4" /> 界面外观</CardTitle>
          </CardHeader>
          <CardContent className="flex gap-4 pt-6">
            <Button variant={profile?.theme === 'light' ? 'default' : 'outline'} onClick={() => handleThemeChange('light')} className="flex-1"><Sun className="w-4 h-4 mr-2" /> 浅色</Button>
            <Button variant={profile?.theme === 'dark' ? 'default' : 'outline'} onClick={() => handleThemeChange('dark')} className="flex-1"><Moon className="w-4 h-4 mr-2" /> 深色</Button>
          </CardContent>
        </Card>

        <MemoryManager />
      </div>
    </div>
  );
}
