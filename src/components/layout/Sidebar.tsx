import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Video, MessageSquareHeart, Settings as SettingsIcon, ShieldAlert, LogOut, FileText, Menu, X, Crown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { Button } from '@/components/ui/Button';
import { useUserStore } from '@/store/userStore';
import { useState } from 'react';

export default function Sidebar() {
  const { profile, user } = useUserStore();
  const [isOpen, setIsOpen] = useState(false);
  const isAdmin = user?.email === 'deff.chai@gmail.com' || profile?.role === 'admin';

  const handleLogout = () => {
    signOut(auth);
  };

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: '演讲者档案' },
    { to: '/generator', icon: FileText, label: '讲稿生成' },
    { to: '/analysis', icon: Video, label: '分析评测' },
    { to: '/psychology', icon: MessageSquareHeart, label: '心理疏导' },
    { to: '/pricing', icon: Crown, label: 'VIP 会员' },
    { to: '/settings', icon: SettingsIcon, label: '账户设置' },
  ];

  if (isAdmin) {
    navItems.push({ to: '/admin', icon: ShieldAlert, label: '管理后台' });
  }

  return (
    <>
      {/* Mobile Top Navigation Bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-16 bg-background/80 backdrop-blur-md border-b border-border z-40 px-6 flex items-center justify-between">
        <h1 className="text-xl font-sans font-light tracking-[-0.5px] text-foreground">
          演说<span className="text-primary font-medium">大师</span>
        </h1>
        <Button variant="ghost" size="sm" className="p-2" onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </Button>
      </div>

      {/* Mobile Sidebar Overlay */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/50 z-40 backdrop-blur-sm" 
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar Content (Desktop and Mobile) */}
      <aside className={cn(
        "fixed md:sticky top-0 left-0 z-50 h-screen w-[280px] bg-background md:bg-transparent flex flex-col p-8 transition-transform duration-300 md:translate-x-0 border-r md:border-r-0 border-border shadow-2xl md:shadow-none",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="mb-12 flex items-center justify-between">
          <h1 className="text-[32px] font-sans font-light tracking-[-0.5px] text-foreground">
            演说<span className="text-primary font-medium">大师</span>
          </h1>
          <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setIsOpen(false)}>
            <X className="w-6 h-6" />
          </Button>
        </div>
        
        <nav className="flex-1 space-y-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setIsOpen(false)}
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
    </>
  );
}
