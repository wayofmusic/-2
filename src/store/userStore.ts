import { create } from 'zustand';
import { User } from 'firebase/auth';

interface UserProfile {
  uid: string;
  points: number;
  credits?: number;
  tier?: 'regular' | 'vip';
  vipExpiresAt?: any;
  role: 'user' | 'admin';
  displayName?: string;
  photoURL?: string;
  email?: string;
  theme?: 'light' | 'dark' | 'system';
  locale?: string;
  checkInCount?: number;
  lastCheckInAt?: any;
}

interface UserState {
  user: User | null;
  profile: UserProfile | null;
  isAuthReady: boolean;
  setUser: (user: User | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setAuthReady: (ready: boolean) => void;
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  profile: null,
  isAuthReady: false,
  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setAuthReady: (isAuthReady) => set({ isAuthReady }),
}));
