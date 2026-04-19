import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { Toaster } from 'sonner';

import { auth, db } from './lib/firebase';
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
  const isAuthReady = useUserStore((state: any) => state.isAuthReady);
  const theme = useUserStore((state: any) => state.profile?.theme);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      
      if (currentUser) {
        // user logged in, listen to firestore profile
        const unsubProfile = onSnapshot(doc(db, 'users', currentUser.uid), (docSnap) => {
          if (docSnap.exists()) {
            setProfile(docSnap.data() as any);
          } else {
            // First time login, create basic profile
            setDoc(doc(db, 'users', currentUser.uid), {
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              email: currentUser.email,
              photoURL: currentUser.photoURL,
              points: 50, // Starter points
              tier: 'regular',
              role: 'user',
              theme: 'system',
              locale: 'zh',
              createdAt: serverTimestamp(),
              checkInCount: 0
            });
          }
          setAuthReady(true);
        });
        return () => unsubProfile();
      } else {
        setProfile(null);
        setAuthReady(true);
      }
    });
    return () => unsubAuth();
  }, [setUser, setProfile, setAuthReady]);

  useEffect(() => {
    if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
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
