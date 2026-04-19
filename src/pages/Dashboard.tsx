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
          <span className="text-xs uppercase tracking-[2px] text-primary mb-6 display-block">演讲者档案</span>
          <h2 className="text-[32px] font-sans font-light mb-2">仪表盘</h2>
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
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border mx-6 my-2 px-0 py-4">
            <span className="text-xs uppercase tracking-[2px] text-muted-foreground">全球排名等级</span>
            <span className="text-xs uppercase tracking-[2px] text-primary">{rankInfo.percentage}</span>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="text-4xl font-sans font-light text-foreground min-h-[40px] whitespace-nowrap overflow-hidden text-ellipsis leading-tight tracking-tight max-w-[200px]" title={rankInfo.title} style={{fontSize: rankInfo.title.length > 4 ? '1.875rem' : '2.25rem'}}>{rankInfo.title}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border mx-6 my-2 px-0 py-4">
            <span className="text-xs uppercase tracking-[2px] text-muted-foreground">账号学分</span>
            <Trophy className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent className="pt-6">
            <div className="text-4xl font-sans font-light text-foreground">{profile?.credits || 0}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border mx-6 my-2 px-0 py-4">
            <span className="text-xs uppercase tracking-[2px] text-muted-foreground">账户积分</span>
            <Coins className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent className="pt-6">
            <div className="text-4xl font-sans font-light text-foreground">{profile?.points || 0}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 border-b border-border mx-6 my-2 px-0 py-4">
            <span className="text-xs uppercase tracking-[2px] text-muted-foreground">连续打卡</span>
            <CalendarCheck className="w-4 h-4 text-primary" />
          </CardHeader>
          <CardContent className="pt-6">
            <div className="text-4xl font-sans font-light text-foreground">{profile?.checkInCount || 0} <span className="text-sm font-sans text-muted-foreground font-normal">天</span></div>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-card">
        <CardHeader className="border-b border-border">
          <CardTitle className="flex items-center gap-3">
            <CalendarCheck className="w-4 h-4 text-primary" />
            每日仪式
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <div className="grid grid-cols-7 gap-2 my-2">
                 {[1,2,3,4,5,6,7].map(d => (
                   <div key={d} className={`w-8 h-8 flex items-center justify-center text-xs border border-border ${profile?.checkInCount && d <= (profile.checkInCount % 7 || 7) ? 'bg-primary text-background border-primary' : 'text-muted-foreground'}`}>
                     D{d}
                   </div>
                 ))}
              </div>
              <p className="text-sm text-foreground/80 mt-4 font-sans">
                {canCheckIn ? "今日签到可获得 10 积分，保持您的卓越发声习惯。" : "今日已完成签到。"}
              </p>
            </div>
            <Button onClick={handleCheckIn} disabled={!canCheckIn || loading} className="w-full md:w-auto">
              {canCheckIn ? "立即签到" : "已完成"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
