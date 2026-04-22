import { useUserStore } from "@/store/userStore";
import { MEMBERSHIP_CONFIG } from "@/constants/membership";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Check, Zap, Crown, CreditCard, Loader2 } from "lucide-react";
import { useState } from "react";
import { doc, updateDoc, increment, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";
import { addYears } from "date-fns";

export default function Pricing() {
  const { user, profile } = useUserStore();
  const [loading, setLoading] = useState<string | null>(null);

  const handleBuyVip = async () => {
    if (!user) return;
    setLoading('vip');
    try {
      const response = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'vip',
          amount: MEMBERSHIP_CONFIG.VIP_YEARLY_PRICE,
          userId: user.uid
        })
      });
      
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error(data.error || "无法创建支付订单");
      }
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "支付跳转失败，请检查配置");
    } finally {
      setLoading(null);
    }
  };

  const handleRecharge = async () => {
    if (!user) return;
    setLoading('recharge');
    try {
      const response = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'points',
          amount: 10, // ¥10.00
          userId: user.uid
        })
      });
      
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error(data.error || "无法创建支付订单");
      }
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "支付跳转失败，请检查配置");
    } finally {
      setLoading(null);
    }
  };

  const tiers = [
    {
      name: "普通会员",
      price: "免费",
      description: "适合偶尔有演讲需求的用户",
      features: [
        `讲稿对话: ${MEMBERSHIP_CONFIG.CHAT_COST_REGULAR} 积分/次`,
        `视频测评: ${MEMBERSHIP_CONFIG.ANALYSIS_COST_REGULAR} 积分/次`,
        "心理疏导对话",
        "基础历史记录管理"
      ],
      button: "当前层级",
      disabled: true,
      current: profile?.tier !== 'vip'
    },
    {
      name: "VIP 年费会员",
      price: `¥${MEMBERSHIP_CONFIG.VIP_YEARLY_PRICE}`,
      description: "专为演讲频率高、有专业深造需求的人群设计",
      features: [
        `立刻赠送 ${MEMBERSHIP_CONFIG.VIP_POINTS_BONUS} 积分`,
        `讲稿对话: ${MEMBERSHIP_CONFIG.CHAT_COST_VIP} 积分/次 (极简消耗)`,
        `视频测评: ${MEMBERSHIP_CONFIG.ANALYSIS_COST_VIP} 积分/次 (半价)`,
        "全模块优先访问权",
        "专享专家级提示词库"
      ],
      button: profile?.tier === 'vip' ? "已是 VIP" : "立即升级 VIP",
      disabled: profile?.tier === 'vip',
      variant: 'default' as const,
      current: profile?.tier === 'vip'
    }
  ];

  return (
    <div className="space-y-12 pb-20">
      <div className="text-center max-w-2xl mx-auto">
        <h2 className="text-[40px] font-sans font-medium tracking-tight mb-4">会员计划与积分充值</h2>
        <p className="text-foreground/70 text-lg leading-relaxed">
          选择最适合您的提升方案，解锁更高效、更具深度的演说进阶之旅。
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
        {tiers.map((tier) => (
          <Card key={tier.name} className={`relative flex flex-col h-full border-2 ${tier.current ? 'border-primary ring-2 ring-primary/20' : 'border-border'}`}>
            {tier.current && (
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary text-primary-foreground text-[10px] uppercase font-bold px-3 py-1 rounded-full tracking-[2px]">
                当前方案
              </div>
            )}
            <CardHeader className="text-center pb-8 border-b border-border/50 pt-10">
              <CardTitle className="text-2xl font-sans mb-2">{tier.name}</CardTitle>
              <div className="flex items-baseline justify-center gap-1 mt-4">
                <span className="text-5xl font-sans font-bold tracking-tighter">{tier.price}</span>
                {tier.price !== "免费" && <span className="text-muted-foreground">/年</span>}
              </div>
              <CardDescription className="pt-4">{tier.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col p-8 bg-muted/5">
              <ul className="space-y-4 mb-10 flex-1">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-sm text-foreground/80">
                    <Check className="w-5 h-5 text-primary shrink-0" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Button 
                onClick={tier.name === "VIP 年费会员" ? handleBuyVip : undefined}
                disabled={tier.disabled || loading !== null} 
                className="w-full h-12 text-base rounded-xl font-medium"
                variant={tier.name === "VIP 年费会员" ? "default" : "outline"}
              >
                {loading === 'vip' && tier.name === "VIP 年费会员" ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                {tier.button}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="max-w-5xl mx-auto pt-12 border-t border-border">
        <div className="grid md:grid-cols-12 gap-12 items-center">
          <div className="md:col-span-7">
            <h3 className="text-2xl font-sans font-medium mb-4 flex items-center gap-2">
              <Zap className="w-6 h-6 text-primary" /> 积分加油站
            </h3>
            <p className="text-foreground/70 mb-6 leading-relaxed">
              积分余额不足？您可以快速通过充值获取更多积分。每一颗积分都代表着您迈向演说巅峰的一小步。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-6 border border-border bg-card rounded-2xl">
                <div className="text-sm text-muted-foreground mb-1 uppercase tracking-widest font-bold">标准套餐</div>
                <div className="text-3xl font-sans font-bold my-2">100 积分</div>
                <div className="text-primary font-medium mb-4">¥10.00</div>
                <Button 
                  onClick={handleRecharge} 
                  disabled={loading !== null} 
                  variant="outline" 
                  className="w-full rounded-xl"
                >
                  {loading === 'recharge' ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CreditCard className="w-4 h-4 mr-2" />}
                  立即充值
                </Button>
              </div>
              <div className="p-6 border-2 border-primary/20 bg-primary/5 rounded-2xl flex flex-col items-center justify-center text-center">
                <Crown className="w-10 h-10 text-primary mb-3" />
                <p className="text-sm font-medium">VIP 会员更划算</p>
                <p className="text-xs text-muted-foreground mt-2">购买 VIP 直接到账 3000 点<br/>相当于充值 30 次！</p>
              </div>
            </div>
          </div>
          <div className="md:col-span-5 bg-muted/20 p-8 rounded-3xl border border-border">
            <h4 className="font-bold mb-4">账户余额</h4>
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-background p-4 rounded-xl border border-border">
                <span className="text-sm text-muted-foreground">当前层级</span>
                <span className="font-bold uppercase tracking-wider text-primary">{profile?.tier === 'vip' ? 'VIP 会员' : '普通会员'}</span>
              </div>
              <div className="flex justify-between items-center bg-background p-4 rounded-xl border border-border">
                <span className="text-sm text-muted-foreground">积分余额</span>
                <span className="text-2xl font-sans font-bold">{profile?.points || 0} 点</span>
              </div>
              {profile?.vipExpiresAt && (
                <div className="flex justify-between items-center bg-background p-4 rounded-xl border border-border">
                  <span className="text-sm text-muted-foreground">VIP 到期时间</span>
                  <span className="text-xs font-mono">{new Date(profile.vipExpiresAt.seconds * 1000).toLocaleDateString()}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
