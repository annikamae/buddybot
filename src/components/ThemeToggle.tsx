'use client';

import { Moon, Sun } from 'lucide-react';

const LABEL = 'Switch between light and dark mode';

// The `dark` class on <html> is the only state; the inline script in layout.tsx
// sets it before first paint and CSS picks the matching icon.
export function ThemeToggle() {
  const toggle = () => {
    const isDark = document.documentElement.classList.toggle('dark');
    try {
      localStorage.setItem('buddy-theme', isDark ? 'dark' : 'light');
    } catch {
      // storage unavailable — theme still applies for this session
    }
  };

  return (
    <button type="button" onClick={toggle} aria-label={LABEL} title={LABEL} className="glass-btn glass-btn-icon">
      <Sun size={18} className="hidden dark:block" aria-hidden="true" />
      <Moon size={18} className="dark:hidden" aria-hidden="true" />
    </button>
  );
}
