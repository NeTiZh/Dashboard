import { useEffect } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string | React.ReactNode;
  children: React.ReactNode;
  size?: 'small' | 'medium' | 'large' | 'xlarge' | 'fullscreen';
}

export default function Modal({ isOpen, onClose, title, children, size = 'medium' }: ModalProps) {
  const sizeClasses = {
    small: 'w-[95vw] max-w-md md:max-w-md',
    medium: 'w-[95vw] max-w-2xl md:max-w-2xl',
    large: 'w-[95vw] max-w-4xl md:max-w-4xl',
    xlarge: 'w-[95vw] max-w-6xl md:max-w-6xl',
    fullscreen: 'w-full h-full max-w-full max-h-full m-0 rounded-none'
  };
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const isFullscreen = size === 'fullscreen';

  return (
    <div 
      className={`fixed inset-0 ${isFullscreen ? 'z-[100]' : 'z-50'} flex ${isFullscreen ? 'items-stretch' : 'items-center justify-center'} ${isFullscreen ? 'p-0' : 'p-2 sm:p-4'} bg-black/70 backdrop-blur-sm transition-opacity duration-300`}
      onClick={onClose}
    >
      <div 
        className={`bg-card-bg ${isFullscreen ? 'rounded-none' : 'rounded-xl'} shadow-2xl ${sizeClasses[size]} ${isFullscreen ? 'w-full h-full' : 'w-full'} border border-border-default transform transition-all duration-300 scale-100 ${isFullscreen ? 'max-h-full' : 'max-h-[90vh]'} flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-border-default">
          <h2 className="text-lg sm:text-xl font-bold text-text-primary flex-1 truncate pr-2">{title}</h2>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-300 hover:text-white bg-gray-600/50 hover:bg-gray-500/70 border border-gray-500/50 rounded-lg transition-colors duration-200 p-2 shrink-0"
            aria-label="Fermer"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 min-w-0">
          {children}
        </div>
      </div>
    </div>
  );
}

