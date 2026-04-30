export type AppTheme = 'light' | 'dark' | 'system';

const THEME_KEY = 'speechpro_theme';

export function getStoredTheme(): AppTheme | null {
  const value = localStorage.getItem(THEME_KEY);
  if (value === 'light' || value === 'dark' || value === 'system') return value;
  return null;
}

export function applyTheme(theme: AppTheme | null | undefined) {
  const nextTheme = theme || getStoredTheme() || 'system';
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = nextTheme === 'dark' || (nextTheme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', useDark);
  document.documentElement.style.colorScheme = useDark ? 'dark' : 'light';
  localStorage.setItem(THEME_KEY, nextTheme);
}
