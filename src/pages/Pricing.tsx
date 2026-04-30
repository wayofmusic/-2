import { useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, Loader2, RefreshCcw, ShieldCheck, X, Zap } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { MEMBERSHIP_CONFIG } from '@/constants/membership';
import { createPaymentOrder, fetchMe, fetchPaymentOrder, PaymentOrder } from '@/lib/api';
import { useUserStore } from '@/store/userStore';

type CheckoutTarget = 'vip_yearly' | 'points_100' | 'points_300' | 'points_1200' | null;

export default function Pricing() {
  const { profile, setProfile, setUser } = useUserStore();
  const [loading, setLoading] = useState<CheckoutTarget>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);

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

  useEffect(() => {
    if (!activeOrder || activeOrder.status === 'paid') return;
    const timer = window.setInterval(async () => {
      try {
        const order = await fetchPaymentOrder(activeOrder.out_trade_no, true);
        if (order.status === 'paid') {
          await handlePaymentSuccess(order);
        } else {
          setActiveOrder(order);
        }
      } catch {
        // keep polling silently
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeOrder?.out_trade_no, activeOrder?.status, setProfile, setUser]);

  const tiers = [
    {
      name: '普通会员',
      price: '免费',
      description: '适合偶尔有演讲需求的用户',
      features: [
        `讲稿对话: ${MEMBERSHIP_CONFIG.CHAT_COST_REGULAR} 积分/次`,
        `视频测评: ${MEMBERSHIP_CONFIG.ANALYSIS_COST_REGULAR} 积分/次`,
        `心理疏导对话: ${MEMBERSHIP_CONFIG.CHAT_COST_REGULAR} 积分/次`,
        '基础历史记录管理',
      ],
      button: '当前层级',
      disabled: true,
      current: profile?.tier !== 'vip',
    },
    {
      name: 'VIP 年费会员',
      price: `¥${MEMBERSHIP_CONFIG.VIP_YEARLY_PRICE}`,
      description: '专为演讲频率高、有专业深造需求的人群设计',
      features: [
        `立刻赠送 ${MEMBERSHIP_CONFIG.VIP_POINTS_BONUS} 积分`,
        `讲稿对话: ${MEMBERSHIP_CONFIG.CHAT_COST_VIP} 积分/次 (极简消耗)`,
        `视频测评: ${MEMBERSHIP_CONFIG.ANALYSIS_COST_VIP} 积分/次 (半价)`,
        `心理疏导对话: ${MEMBERSHIP_CONFIG.CHAT_COST_VIP} 积分/次`,
        'VIP 到期前续费将自动顺延 1 年',
      ],
      button: profile?.tier === 'vip' ? '充值一年会员（赠送3000点）' : '充值一年会员（赠送3000点）',
      disabled: false,
      current: profile?.tier === 'vip',
      productCode: 'vip_yearly' as const,
    },
  ];

  const rechargeOptions = useMemo(() => MEMBERSHIP_CONFIG.RECHARGE_OPTIONS, []);

  const startCheckout = async (productCode: Exclude<CheckoutTarget, null>) => {
    setLoading(productCode);
    try {
      const order = await createPaymentOrder(productCode);
      setActiveOrder(order);
      toast.success('二维码已生成，请使用支付宝扫码支付。');
    } catch (error: any) {
      toast.error(error.message || '创建订单失败，请稍后重试');
    } finally {
      setLoading(null);
    }
  };

  const refreshOrder = async () => {
    if (!activeOrder) return;
    try {
      const order = await fetchPaymentOrder(activeOrder.out_trade_no, true);
      setActiveOrder(order);
      if (order.status === 'paid') {
        await handlePaymentSuccess(order);
      } else {
        setActiveOrder(order);
        toast.info('订单尚未支付，请完成扫码后再刷新。');
      }
    } catch (error: any) {
      toast.error(error.message || '刷新订单状态失败');
    }
  };

  return (
    <div className="space-y-12 pb-20">
      <div className="text-center max-w-2xl mx-auto">
        <h2 className="text-[40px] font-sans font-medium tracking-tight mb-4">会员计划与积分充值</h2>
        <p className="text-foreground/70 text-lg leading-relaxed">选择最适合您的提升方案，解锁更高效、更具深度的演说进阶之旅。</p>
      </div>

      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6" onClick={() => setActiveOrder(null)}>
          <Card className="relative w-full max-w-3xl border-2 border-primary/30 bg-background shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              onClick={() => setActiveOrder(null)}
              className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:text-foreground"
              aria-label="关闭支付弹窗"
            >
              <X className="h-5 w-5" />
            </button>
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-xl">
                <ShieldCheck className="w-5 h-5 text-primary" /> 支付宝扫码支付
              </CardTitle>
              <CardDescription>
                订单号：{activeOrder.out_trade_no} · 金额 ¥{activeOrder.amount_yuan}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-[280px,1fr] items-center">
              <div className="bg-white rounded-2xl p-4 border border-border mx-auto">
                {activeOrder.qr_code_image_url ? (
                  <img src={activeOrder.qr_code_image_url} alt="支付宝支付二维码" className="w-[240px] h-[240px] object-contain" />
                ) : (
                  <div className="w-[240px] h-[240px] grid place-items-center text-sm text-muted-foreground">二维码生成中...</div>
                )}
              </div>
              <div className="space-y-4">
                <div>
                  <div className="text-sm text-muted-foreground mb-1">购买内容</div>
                  <div className="text-lg font-medium">{getOrderDisplaySubject(activeOrder)}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground mb-1">支付状态</div>
                  <div className="text-lg font-medium text-primary">
                    {activeOrder.status === 'paid' ? '已支付' : '待支付'}
                  </div>
                </div>
                <div className="text-sm text-foreground/70 leading-relaxed">
                  请使用支付宝扫码完成付款。支付成功后，页面会自动更新；如果没有自动更新，可手动刷新订单状态。
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button onClick={refreshOrder} variant="outline">
                    <RefreshCcw className="w-4 h-4 mr-2" /> 刷新支付状态
                  </Button>
                  <Button variant="ghost" onClick={() => setActiveOrder(null)}>
                    关闭弹窗
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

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
                {tier.price !== '免费' && <span className="text-muted-foreground">/年</span>}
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
                onClick={tier.productCode ? () => startCheckout(tier.productCode) : undefined}
                disabled={tier.disabled || loading !== null}
                className="w-full h-12 text-base rounded-xl font-medium"
                variant={tier.productCode ? 'default' : 'outline'}
              >
                {loading === tier.productCode ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                {tier.button}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="max-w-5xl mx-auto pt-12 border-t border-border">
        <div className="grid md:grid-cols-12 gap-12 items-start">
          <div className="md:col-span-7">
            <h3 className="text-2xl font-sans font-medium mb-4 flex items-center gap-2">
              <Zap className="w-6 h-6 text-primary" /> 积分加油站
            </h3>
            <p className="text-foreground/70 mb-6 leading-relaxed">
              积分余额不足？您可以通过支付宝扫码快速充值获取更多积分。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {rechargeOptions.map((option) => (
                <div key={option.productCode} className={`p-6 rounded-2xl border ${option.price === 99 ? 'border-primary/30 bg-primary/5' : 'border-border bg-card'}`}>
                  <div className="text-sm text-muted-foreground mb-1 uppercase tracking-widest font-bold">
                    {option.price === 99 ? '进阶套餐' : option.price === 29 ? '热门套餐' : '入门套餐'}
                  </div>
                  <div className="text-3xl font-sans font-bold my-2">{option.points} 积分</div>
                  <div className="text-primary font-medium mb-4">¥{option.price.toFixed(2)}</div>
                  <Button
                    onClick={() => startCheckout(option.productCode)}
                    disabled={loading !== null}
                    variant={option.price === 99 ? 'default' : 'outline'}
                    className="w-full rounded-xl"
                  >
                    {loading === option.productCode ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CreditCard className="w-4 h-4 mr-2" />}
                    充值点数
                  </Button>
                </div>
              ))}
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
                  <span className="font-medium">{new Date(profile.vipExpiresAt).toLocaleDateString('zh-CN')}</span>
                </div>
              )}
              {activeOrder && (
                <div className="bg-background p-4 rounded-xl border border-dashed border-primary/30">
                  <div className="text-xs uppercase tracking-[2px] text-muted-foreground mb-2">最近订单</div>
                  <div className="text-sm font-medium">{getOrderDisplaySubject(activeOrder)}</div>
                  <div className="text-sm text-muted-foreground mt-1">状态：{activeOrder.status === 'paid' ? '已支付' : '待支付'}</div>
                </div>
              )}
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-sm text-foreground/75 leading-relaxed">
                支付完成后，VIP 与积分会自动到账。若您已经是 VIP，续费将从当前到期时间顺延 1 年。
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
