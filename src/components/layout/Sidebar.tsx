import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Video, MessageSquareHeart, Settings as SettingsIcon, ShieldAlert, LogOut, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { Button } from '@/components/ui/Button';
import { useUserStore } from '@/store/userStore';

export default function Sidebar() {
  const { profile, user } = useUserStore();
  const isAdmin = user?.email === 'deff.chai@gmail.com' || profile?.role === 'admin';

  const handleLogout = () => {
    signOut(auth);
  };

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: '仪表盘' },
    { to: '/generator', icon: FileText, label: '讲稿生成' },
    { to: '/analysis', icon: Video, label: '分析评测' },
    { to: '/psychology', icon: MessageSquareHeart, label: '心理疏导' },
    { to: '/settings', icon: SettingsIcon, label: '账户设置' },
  ];

  if (isAdmin) {
    navItems.push({ to: '/admin', icon: ShieldAlert, label: '管理后台' });
  }

  return (
    <aside className="w-[280px] bg-transparent flex flex-col h-full hidden md:flex p-8">
      <div className="mb-12">
        <h1 className="text-[32px] font-serif font-light tracking-[-0.5px] text-foreground">
          SPEECH<span className="text-primary">PRO</span>
        </h1>
      </div>
      
      <nav className="flex-1 space-y-4">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-4 py-2 text-sm uppercase tracking-[2px] transition-colors decoration-transparent",
                isActive 
                  ? "text-primary font-bold" 
                  : "text-muted-foreground hover:text-foreground"
              )
            }
          >
            <item.icon className="w-5 h-5" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto pt-6 border-t border-border/50">
        <Button variant="ghost" className="w-full justify-start text-sm text-muted-foreground hover:text-foreground p-0 mb-4" onClick={handleLogout}>
          <LogOut className="w-5 h-5 mr-3" />
          退出登录
        </Button>
      </div>
    </aside>
  );
}
