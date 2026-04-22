import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserStore } from '@/store/userStore';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';
import { doc, updateDoc, serverTimestamp, increment } from 'firebase/firestore';
import { toast } from 'sonner';
import { isToday } from 'date-fns';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Coins, CalendarCheck, Trophy } from 'lucide-react';

export default function Dashboard() {
  const { t } = useTranslation();
  const { user, profile } = useUserStore();
  const [loading, setLoading] = useState(false);

  const canCheckIn = profile?.lastCheckInAt 
    ? !isToday(profile.lastCheckInAt.toDate()) 
    : true;

  const handleCheckIn = async () => {
    if (!user || !canCheckIn || loading) return;
    setLoading(true);
    
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        points: increment(10),
        lastCheckInAt: serverTimestamp(),
        checkInCount: increment(1)
      });
      toast.success(t('check_in_success'));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      toast.error('Check-in failed');
    } finally {
      setLoading(false);
    }
  };

  const getRankInfo = (credits: number = 0) => {
    if (credits < 50) return { title: "初级演说者", percentage: "前 100%" };
    if (credits < 200) return { title: "中级演说者", percentage: "前 30%" };
    if (credits < 1000) return { title: "高级演说者", percentage: "前 5%" };
    return { title: "演说大师", percentage: "前 1%" };
  };

  const rankInfo = getRankInfo(profile?.credits);

  return (
    <div className="space-y-12 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between items-start gap-4">
        <div>
          <h2 className="text-[32px] font-sans font-light mb-2">演讲者档案</h2>
          <p className="text-foreground/80 font-sans">欢迎回来，{profile?.displayName || '演讲者'}。准备好提升自己了吗？</p>
        </div>
        <div>
           <div className={`px-4 py-2 rounded-xl border flex items-center gap-2 ${profile?.tier === 'vip' ? 'bg-primary/5 border-primary/30' : 'bg-muted/30 border-border'}`}>
              <Trophy className={`w-4 h-4 ${profile?.tier === 'vip' ? 'text-primary' : 'text-muted-foreground'}`} />
              <div>
                <div className="text-[10px] uppercase tracking-widest font-bold opacity-60 leading-none mb-1">当前身份</div>
                <div className="font-sans font-medium text-sm">{profile?.tier === 'vip' ? 'VIP 会员' : '普通用户'}</div>
              </div>
           </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "全球排名等级", value: rankInfo.title, extra: rankInfo.percentage, color: "bg-primary/40", icon: null },
          { label: "账号学分", value: profile?.credits || 0, extra: null, color: "bg-primary/40", icon: <Trophy className="w-5 h-5 text-primary/60" /> },
          { label: "账户积分", value: profile?.points || 0, extra: null, color: "bg-primary/40", icon: <Coins className="w-5 h-5 text-primary/60" /> },
          { label: "连续打卡", value: profile?.checkInCount || 0, extra: "天", color: "bg-primary/40", icon: <CalendarCheck className="w-5 h-5 text-primary/60" /> }
        ].map((item, idx) => (
          <Card key={idx} className="border-none shadow-xl bg-card/50 backdrop-blur-sm overflow-hidden hover:translate-y-[-4px] transition-all duration-300 relative">
            <div className={`absolute top-0 left-0 w-1 h-full ${item.color}`} />
            <CardHeader className="pb-0 px-8 pt-8 items-start space-y-2">
              <div className="flex items-center gap-2 w-full">
                {item.icon}
                <span className="text-base font-sans font-bold uppercase tracking-[2px] text-muted-foreground">{item.label}</span>
                {item.extra && !isNaN(Number(item.value)) ? (
                   <span className="ml-auto text-base font-sans font-bold text-muted-foreground">{item.extra}</span>
                ) : item.extra ? (
                  <span className="ml-auto text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full tracking-widest">{item.extra}</span>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="px-8 pb-8 pt-4">
              <div className="flex items-baseline gap-2">
                <span className={`${typeof item.value === 'string' && item.value.length > 6 ? 'text-2xl md:text-3xl' : 'text-4xl'} font-sans font-bold text-foreground tracking-tight`}>
                  {item.value}
                </span>
                {item.extra && !isNaN(Number(item.value)) && (
                   <span className="text-base font-sans font-semibold text-muted-foreground">{item.extra}</span>
                )}
              </div>
              <div className="w-12 h-1.5 bg-primary/20 rounded-full mt-4" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="bg-card/40 border-none shadow-xl backdrop-blur-sm">
        <CardHeader className="border-b border-border/50 px-8 py-6">
          <CardTitle className="flex items-center gap-3 text-lg font-sans font-bold">
            <div className="p-2 bg-primary/10 rounded-lg">
              <CalendarCheck className="w-5 h-5 text-primary" />
            </div>
            每日仪式
          </CardTitle>
        </CardHeader>
        <CardContent className="p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="space-y-6">
              <div className="flex flex-wrap gap-3">
                 {[1,2,3,4,5,6,7].map(d => (
                   <div key={d} className={`w-12 h-12 flex flex-col items-center justify-center rounded-xl border border-border transition-all duration-300 ${profile?.checkInCount && d <= (profile.checkInCount % 7 || 7) ? 'bg-primary text-background border-primary shadow-lg shadow-primary/20' : 'bg-muted/30 text-muted-foreground'}`}>
                     <span className="text-[10px] font-bold opacity-60 uppercase mb-0.5">D{d}</span>
                     <div className={`w-1 h-1 rounded-full ${profile?.checkInCount && d <= (profile.checkInCount % 7 || 7) ? 'bg-background' : 'bg-muted-foreground/30'}`} />
                   </div>
                 ))}
              </div>
              <p className="text-base text-foreground/70 font-sans font-medium flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary" />
                {canCheckIn ? "今日签到可获得 10 积分，保持您的卓越发声习惯。" : "今日已完成签到，明天继续努力。"}
              </p>
            </div>
            <Button 
              onClick={handleCheckIn} 
              disabled={!canCheckIn || loading} 
              size="lg"
              className={`rounded-2xl px-12 h-14 font-bold text-lg transition-all duration-300 ${!canCheckIn ? 'bg-muted text-muted-foreground grayscale cursor-not-allowed' : 'shadow-xl shadow-primary/20 hover:scale-[1.02] active:scale-[0.98]'}`}
            >
              {loading ? "处理中..." : canCheckIn ? "立即签到" : "明日再战"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
