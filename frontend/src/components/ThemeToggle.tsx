import { useTheme } from '../contexts/ThemeContext';

interface ThemeToggleProps {
  variant?: 'default' | 'login';
}

export default function ThemeToggle({ variant = 'default' }: ThemeToggleProps) {
  const { isDark, toggleTheme } = useTheme();

  const switchWidth = variant === 'login' ? 'w-32' : 'w-28';
  const switchHeight = variant === 'login' ? 'h-10' : 'h-9';
  const thumbSize = variant === 'login' ? 'w-9 h-9' : 'w-8 h-8';
  const translateX = variant === 'login' ? 'translate-x-[5.5rem]' : 'translate-x-[5rem]';

  return (
    <button
      onClick={toggleTheme}
      className={`relative ${switchWidth} ${switchHeight} rounded-full transition-all duration-500 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-white/50`}
      aria-label="Toggle theme"
      title={isDark ? 'Passer en mode clair' : 'Passer en mode sombre'}
    >
      {/* Track - Glassmorphic background */}
      <div className={`absolute inset-0 rounded-full backdrop-blur-md transition-all duration-500 ${
        isDark 
          ? 'bg-gray-800/60 bg-gray-900/70' 
          : 'bg-gray-100/80 bg-gray-200/60'
      } shadow-[inset_0_2px_4px_rgba(0,0,0,0.1),0_4px_8px_rgba(0,0,0,0.1)]`}>
        {/* Neumorphic inner shadow */}
        <div className={`absolute inset-0 rounded-full transition-all duration-500 ${
          isDark 
            ? 'shadow-[inset_0_1px_2px_rgba(255,255,255,0.1),inset_0_-1px_2px_rgba(0,0,0,0.3)]' 
            : 'shadow-[inset_0_1px_2px_rgba(255,255,255,0.5),inset_0_-1px_2px_rgba(0,0,0,0.1)]'
        }`}></div>
      </div>

      {/* Text label - Inside the track */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`text-base font-bold text-white transition-all duration-500 ${
          isDark 
            ? 'translate-x-[-1.5rem]' 
            : 'translate-x-[1.5rem]'
        }`}>
          {isDark ? 'Dark' : 'Light'}
        </span>
      </div>

      {/* Toggle thumb - Glassmorphic circle */}
      <div className={`absolute top-0.5 left-0.5 ${thumbSize} rounded-full backdrop-blur-lg transform transition-transform duration-500 ease-in-out flex items-center justify-center z-10 ${
        isDark ? translateX : 'translate-x-0'
      } shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_2px_rgba(255,255,255,0.2)]`}>
        {/* Glassmorphic background */}
        <div className={`absolute inset-0 rounded-full transition-all duration-500 ${
          isDark 
            ? 'bg-gray-800/60 bg-gray-700/70' 
            : 'bg-white/60 bg-gray-100/70'
        }`}></div>
        
        {/* Inner glow highlight */}
        <div className={`absolute inset-0 rounded-full transition-all duration-500 ${
          isDark 
            ? 'shadow-[inset_0_1px_3px_rgba(255,255,255,0.3)]' 
            : 'shadow-[inset_0_1px_3px_rgba(255,255,255,0.5)]'
        }`}></div>

        {/* Icon container with glow */}
        <div className="relative z-10 flex items-center justify-center">
          {/* Sun icon for light mode */}
          {!isDark && (
            <svg 
              className="w-5 h-5 text-yellow-400 transition-all duration-500 drop-shadow-[0_0_8px_rgba(251,191,36,0.8)]"
              fill="currentColor" 
              viewBox="0 0 20 20"
            >
              <path fillRule="evenodd" d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" clipRule="evenodd" />
            </svg>
          )}

          {/* Moon icon for dark mode */}
          {isDark && (
            <svg 
              className="w-5 h-5 text-white transition-all duration-500 drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]"
              fill="currentColor" 
              viewBox="0 0 20 20"
            >
              <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
            </svg>
          )}
        </div>

        {/* Outer glow effect */}
        <div className={`absolute -inset-1 rounded-full blur-sm transition-opacity duration-500 ${
          isDark 
            ? 'bg-white/20 opacity-100' 
            : 'bg-yellow-400/30 opacity-100'
        }`}></div>
      </div>
    </button>
  );
}

