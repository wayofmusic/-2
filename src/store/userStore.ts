import { create } from 'zustand';

import { ApiUser, setStoredToken } from '@/lib/api';

interface UserState {
  user: ApiUser | null;
  profile: ApiUser | null;
  token: string | null;
  isAuthReady: boolean;
  setUser: (user: ApiUser | null) => void;
  setProfile: (profile: ApiUser | null) => void;
  setAuthReady: (ready: boolean) => void;
  setToken: (token: string | null) => void;
  clearAuth: () => void;
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  profile: null,
  token: null,
  isAuthReady: false,
  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setAuthReady: (isAuthReady) => set({ isAuthReady }),
  setToken: (token) => {
    setStoredToken(token);
    set({ token });
  },
  clearAuth: () => {
    setStoredToken(null);
    set({ user: null, profile: null, token: null, isAuthReady: true });
  },
}));
