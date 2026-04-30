import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';

import { fetchMe, getStoredToken } from './lib/api';
import { applyTheme, getStoredTheme } from './lib/theme';
import { useUserStore } from './store/userStore';
import './lib/i18n';

import AppLayout from './components/layout/AppLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import VideoAnalysis from './pages/VideoAnalysis';
import Psychology from './pages/Psychology';
import Settings from './pages/Settings';
import AdminDashboard from './pages/AdminDashboard';
import SpeechGenerator from './pages/SpeechGenerator';
import Pricing from './pages/Pricing';

export default function App() {
  const setUser = useUserStore((state: any) => state.setUser);
  const setProfile = useUserStore((state: any) => state.setProfile);
  const setAuthReady = useUserStore((state: any) => state.setAuthReady);
  const setToken = useUserStore((state: any) => state.setToken);
  const clearAuth = useUserStore((state: any) => state.clearAuth);
  const isAuthReady = useUserStore((state: any) => state.isAuthReady);
  const theme = useUserStore((state: any) => state.profile?.theme);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      applyTheme(getStoredTheme() || 'system');
      clearAuth();
      return;
    }
    setToken(token);
    fetchMe()
      .then((me) => {
        setUser(me);
        setProfile(me);
        applyTheme(me.theme);
      })
      .catch(() => {
        clearAuth();
      })
      .finally(() => {
        setAuthReady(true);
      });
  }, [clearAuth, setAuthReady, setProfile, setToken, setUser]);

  useEffect(() => {
    applyTheme(theme || getStoredTheme() || 'system');
  }, [theme]);

  if (!isAuthReady) {
    return <div className="h-screen w-screen flex items-center justify-center">Loading...</div>;
  }

  return (
    <BrowserRouter>
      <Toaster position="top-right" />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<AppLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="generator" element={<SpeechGenerator />} />
          <Route path="analysis" element={<VideoAnalysis />} />
          <Route path="psychology" element={<Psychology />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="settings" element={<Settings />} />
          <Route path="admin" element={<AdminDashboard />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
