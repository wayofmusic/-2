import { useTranslation } from "react-i18next";
import { useUserStore } from "@/store/userStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { db } from "@/lib/firebase";
import { doc, updateDoc } from "firebase/firestore";
import i18n from "@/lib/i18n";
import { Moon, Sun, Globe, CreditCard } from "lucide-react";
import { toast } from "sonner";

export default function Settings() {
  const { user, profile } = useUserStore();

  const handleThemeChange = async (theme: 'light' | 'dark') => {
    if (user) {
      await updateDoc(doc(db, 'users', user.uid), { theme });
    }
  };

  const buyPoints = () => {
    toast.info("支付网关集成（例如 Stripe）将在此处启动。");
  };

  return (
    <div className="space-y-12">
      <div>
        <span className="text-xs uppercase tracking-[2px] text-primary mb-6 block">账户管理</span>
        <h2 className="text-[32px] font-serif font-light mb-4">系统设置</h2>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-3">
              <Moon className="w-4 h-4" /> 界面外观
            </CardTitle>
          </CardHeader>
          <CardContent className="flex gap-4 pt-6">
            <Button 
              variant={profile?.theme === 'light' ? 'default' : 'outline'}
              onClick={() => handleThemeChange('light')}
            >
              <Sun className="w-4 h-4 mr-2" /> 浅色
            </Button>
            <Button 
              variant={profile?.theme === 'dark' ? 'default' : 'outline'}
              onClick={() => handleThemeChange('dark')}
            >
              <Moon className="w-4 h-4 mr-2" /> 深色
            </Button>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card">
          <CardHeader className="border-b border-border bg-card">
            <CardTitle className="flex items-center gap-3">
              <CreditCard className="w-4 h-4" /> 账单与等级
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="bg-background border border-primary p-6 mb-6">
               <h4 className="m-0 text-primary uppercase text-xs tracking-[2px] mb-2 font-bold">铂金行政会员</h4>
               <p className="text-sm font-sans my-4 text-foreground">无限次 AI 评测 • 高优先级 Gemini Tokens • 专属成长仪表盘</p>
               <div className="text-[24px] font-serif text-foreground">¥199 / 月</div>
            </div>
            <div className="flex gap-4">
              <Button onClick={buyPoints}>购买积分 (¥30)</Button>
              <Button onClick={buyPoints} variant="outline" className="border-primary text-primary">升级等级</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
