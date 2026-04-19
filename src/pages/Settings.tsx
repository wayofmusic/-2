import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { auth, db } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";
import { updatePassword, updateProfile } from "firebase/auth";
import i18n from "@/lib/i18n";
import { Moon, Sun, Globe, CreditCard, User, Key, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function Settings() {
  const { user, profile } = useUserStore();
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [updatingProfile, setUpdatingProfile] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  useEffect(() => {
    if (profile?.displayName) {
      setDisplayName(profile.displayName);
    } else if (user?.displayName) {
      setDisplayName(user.displayName);
    }
  }, [profile, user]);

  const handleThemeChange = async (theme: 'light' | 'dark') => {
    if (user) {
      await updateDoc(doc(db, 'users', user.uid), { theme });
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !displayName.trim()) return;
    
    setUpdatingProfile(true);
    try {
      await updateProfile(user, { displayName: displayName.trim() });
      await updateDoc(doc(db, 'users', user.uid), { displayName: displayName.trim() });
      toast.success("称呼已更新");
    } catch (error: any) {
      console.error(error);
      toast.error("更新失败: " + error.message);
    } finally {
      setUpdatingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !password) return;

    // Check if the user is signed in with password
    const hasPasswordProvider = user.providerData.some(
      (provider) => provider.providerId === 'password'
    );
    
    if (!hasPasswordProvider) {
      toast.error("您使用的是第三方登录（如 Google），无法在此修改密码。");
      return;
    }

    if (password.length < 6) {
      toast.error("密码长度至少为 6 个字符");
      return;
    }

    setUpdatingPassword(true);
    try {
      await updatePassword(user, password);
      toast.success("密码已成功更新，建议重新登录");
      setPassword(""); // Clear input
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/requires-recent-login') {
        toast.error("为了安全起见，请退出并重新登录后再修改密码");
      } else {
        toast.error("修改密码失败: " + error.message);
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const buyPoints = () => {
    toast.info("支付网关集成（例如 Stripe）将在此处启动。");
  };

  return (
    <div className="space-y-12 pb-20">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">账户管理</span>
        <h2 className="text-[32px] font-sans font-light mb-4">系统设置</h2>
      </div>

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

        {/* Billing & Tier */}
        <Card className="border border-border bg-card">
          <CardHeader className="border-b border-border/20">
            <CardTitle className="flex items-center gap-3 text-sm">
              <CreditCard className="w-4 h-4" /> 账单与等级
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="bg-background border border-primary/20 p-6 mb-6 rounded-md relative overflow-hidden">
               <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl -translate-y-12 translate-x-12"></div>
               <h4 className="m-0 text-primary uppercase text-xs tracking-[2px] mb-2 font-bold relative z-10">铂金行政会员</h4>
               <p className="text-sm font-sans my-4 text-foreground/80 relative z-10">无限次演说大师评测 • 高优先级推理请求 • 专属成长仪表盘</p>
               <div className="text-[24px] font-sans text-foreground relative z-10">¥199 <span className="text-sm text-muted-foreground">/ 月</span></div>
            </div>
            <div className="flex gap-4">
              <Button onClick={buyPoints} className="flex-1">购买积分 (¥30)</Button>
              <Button onClick={buyPoints} variant="outline" className="flex-1 border-primary text-primary hover:bg-primary hover:text-primary-foreground">升级等级</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
