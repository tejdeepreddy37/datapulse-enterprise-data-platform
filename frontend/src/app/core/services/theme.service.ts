import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly THEME_KEY = 'datapulse_theme';
  readonly currentTheme = signal<Theme>(this.getInitialTheme());

  constructor() {
    this.applyTheme(this.currentTheme());
  }

  toggleTheme(): void {
    const nextTheme: Theme = this.currentTheme() === 'light' ? 'dark' : 'light';
    this.setTheme(nextTheme);
  }

  setTheme(theme: Theme): void {
    this.currentTheme.set(theme);
    try {
      localStorage.setItem(this.THEME_KEY, theme);
    } catch {
      // Handle storage quota / sandbox restrictions gracefully
    }
    this.applyTheme(theme);
  }

  private getInitialTheme(): Theme {
    try {
      const saved = localStorage.getItem(this.THEME_KEY) as Theme | null;
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
    } catch {
      // In sandboxed environments or private browsing
    }
    // Default to 'light' for first-time visitors as per enterprise design standard
    return 'light';
  }

  private applyTheme(theme: Theme): void {
    document.documentElement.setAttribute('data-theme', theme);
  }
}
