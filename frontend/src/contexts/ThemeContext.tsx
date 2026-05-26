import { createContext, useContext, useEffect, ReactNode } from 'react';
import { THEME } from '../styles/theme.constants';

/**
 * 🎨 THÈME DARK PERMANENT
 * Le Light Mode n'existe plus. Ce contexte force le Dark Mode de manière permanente.
 */

interface ThemeContextType {
  isDark: true; // Toujours vrai
  toggleTheme: () => void; // Fonction vide pour compatibilité
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    // Force le Dark Mode de manière permanente
    document.documentElement.classList.add('dark');
    document.documentElement.style.backgroundColor = THEME.APP_BG;
    document.body.style.backgroundColor = THEME.APP_BG;
    document.body.style.color = THEME.TEXT_PRIMARY;
    
    // Nettoyer le localStorage des anciennes préférences
    localStorage.removeItem('theme');
  }, []);

  // Fonction vide pour compatibilité avec l'ancien code
  const toggleTheme = () => {
    console.warn('⚠️ Le switch de thème est désactivé. Dark Mode permanent activé.');
  };

  return (
    <ThemeContext.Provider value={{ isDark: true, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

