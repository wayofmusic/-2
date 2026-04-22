import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';
import { useUserStore } from '@/store/userStore';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { toast } from 'sonner';

export default function Login() {
  const navigate = useNavigate();
  const { user } = useUserStore();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) navigate('/dashboard');
  }, [user, navigate]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/operation-not-allowed') {
        toast.error("您尚未在 Firebase 控制台开启邮箱/密码登录功能。请使用 Google 登录，或前往 Firebase Console 开启 Email/Password。");
      } else if (error.code === 'auth/email-already-in-use') {
        toast.error("该邮箱已被注册，请直接登录。");
      } else if (error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
        toast.error("账号或密码错误。");
      } else {
        toast.error("认证失败: " + error.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/unauthorized-domain') {
        toast.error("域名未授权：请在 Firebase 控制台中将 " + window.location.hostname + " 添加到 Authorized Domains。");
      } else if (error.code === 'auth/popup-blocked') {
        toast.error("弹出窗口被拦截，请允许弹窗后重试。");
      } else {
        toast.error("Google 登录失败: " + error.message);
      }
    }
  };

  return (
    <div className="h-screen w-full flex flex-col items-center justify-center relative bg-background">
      <div className="text-center space-y-8 max-w-sm w-full px-6">
        <div>
          <h1 className="text-[48px] font-sans font-light tracking-[-0.5px] mb-4 text-foreground">
            演说<span className="text-primary">大师</span>
          </h1>
          <p className="text-foreground/80 font-sans text-lg tracking-wide">
            商业演说教练
          </p>
        </div>

        <div className="bg-card glass-panel border border-border p-8 text-left mt-8">
          <h2 className="text-2xl font-sans mb-6 text-foreground">{isLogin ? '欢迎回来' : '创建新账号'}</h2>
          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div>
              <label className="text-xs uppercase tracking-widest text-muted-foreground mb-2 block">邮箱地址 Email</label>
              <Input 
                type="email" 
                placeholder="exmaple@company.com" 
                value={email} 
                onChange={e => setEmail(e.target.value)} 
                required 
                className="text-base rounded-none"
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-widest text-muted-foreground mb-2 block">密码 Password</label>
              <Input 
                type="password" 
                placeholder="••••••••" 
                value={password} 
                onChange={e => setPassword(e.target.value)} 
                required 
                minLength={6}
                className="text-base rounded-none"
              />
            </div>
            
            <Button type="submit" disabled={loading} className="w-full bg-primary text-background hover:bg-primary/90 rounded-none border-none font-bold mt-4 h-12 uppercase tracking-widest">
              {loading ? "处理中..." : (isLogin ? '安全登录' : '注册并登录')}
            </Button>
          </form>

          <div className="mt-6 text-sm text-center text-muted-foreground">
            {isLogin ? "还没有账号？" : "已有账号？"}
            <button 
              type="button" 
              onClick={() => setIsLogin(!isLogin)}
              className="text-primary hover:underline ml-2 font-bold focus:outline-none"
            >
              {isLogin ? "立即注册" : "使用已有账号登录"}
            </button>
          </div>

          <div className="relative my-8">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs uppercase tracking-widest">
              <span className="bg-card px-4 text-muted-foreground font-sans">或者 OR</span>
            </div>
          </div>

          <Button variant="outline" className="w-full rounded-none h-12 font-bold" onClick={handleGoogleLogin}>
            使用 Google 账号继续
          </Button>
        </div>
      </div>
    </div>
  );
}
