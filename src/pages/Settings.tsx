import { useState, useEffect } from 'react';
import { useUserStore } from '@/store/userStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Moon, Sun, User, Key, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { updateMyPassword, updateMyProfile } from '@/lib/api';
import { applyTheme } from '@/lib/theme';

export default function Settings() {
  const { profile, setProfile, setUser } = useUserStore();
  const [displayName, setDisplayName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
  }, [profile]);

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
      setProfile(updated);
      setUser(updated);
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
      setProfile(updated);
      setUser(updated);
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
      <div><span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">账户管理</span><h2 className="text-[32px] font-sans font-light mb-4">系统设置</h2></div>
      <div className="grid gap-6 md:grid-cols-2">
        {/* Profile Settings */}
        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm">
              <User className="w-4 h-4" /> 个人资料
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block font-bold">你的称呼 (Display Name)</label>
                <div className="flex gap-2">
                  <Input 
                    placeholder="请输入你的称呼" 
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                  <Button type="submit" disabled={updatingProfile || !displayName.trim()}>
                    {updatingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">此称呼将用于演说分析报告中</p>
            </form>
          </CardContent>
        </Card>

        {/* Security Settings */}
        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm">
              <Key className="w-4 h-4" /> 安全设置
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div>
                <label className="text-xs uppercase tracking-[1px] text-muted-foreground mb-2 block font-bold">修改登录密码</label>
                <div className="flex gap-2">
                  <Input 
                    type="password"
                    placeholder="输入新密码 (至少6位)" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <Button type="submit" disabled={updatingPassword || password.length < 6} variant="outline">
                    {updatingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">注意：若您一直使用 Google 快捷登录，则无需修改此密码</p>
            </form>
          </CardContent>
        </Card>

        {/* Appearance Settings */}
        <Card className="border border-border">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm">
              <Moon className="w-4 h-4" /> 界面外观
            </CardTitle>
          </CardHeader>
          <CardContent className="flex gap-4 pt-6">
            <Button 
              variant={profile?.theme === 'light' ? 'default' : 'outline'}
              onClick={() => handleThemeChange('light')}
              className="flex-1"
            >
              <Sun className="w-4 h-4 mr-2" /> 浅色
            </Button>
            <Button 
              variant={profile?.theme === 'dark' ? 'default' : 'outline'}
              onClick={() => handleThemeChange('dark')}
              className="flex-1"
            >
              <Moon className="w-4 h-4 mr-2" /> 深色
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
