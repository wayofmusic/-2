import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useUserStore } from '@/store/userStore';
import Sidebar from './Sidebar';
import { useEffect, useRef } from 'react';

export default function AppLayout() {
  const { user } = useUserStore();
  const location = useLocation();
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [location.pathname, location.search]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex h-screen w-full bg-border overflow-hidden relative" style={{ gap: 'var(--app-gap)' }}>
      <Sidebar />
      <main ref={mainRef} className="flex-1 h-full overflow-y-auto bg-background/50 glass-panel border-l-0 md:rounded-l-[var(--radius)] md:mt-2 md:mb-2 md:mr-2 shadow-sm p-6 md:p-12 pt-20 md:pt-12">
        <div className="max-w-6xl mx-auto w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
