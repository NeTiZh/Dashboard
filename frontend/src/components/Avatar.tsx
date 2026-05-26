import { useState } from 'react';

interface AvatarProps {
  user: {
    id: string;
    username: string;
    avatar?: string | null;
  };
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const sizeClasses = {
  sm: 'w-8 h-8 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-14 h-14 text-xl',
  xl: 'w-24 h-24 text-4xl'
};

export default function Avatar({ user, size = 'md', className = '' }: AvatarProps) {
  const sizeClass = sizeClasses[size];
  const initial = user.username.charAt(0).toUpperCase();
  const [imageError, setImageError] = useState(false);

  if (user.avatar && !imageError) {
    // L'avatar est maintenant stocké en base64 dans la BDD (format: data:image/png;base64,...)
    // On peut l'utiliser directement
    return (
      <img
        src={user.avatar}
        alt={user.username}
        className={`${sizeClass} rounded-full object-cover shadow-lg ${className}`}
        onError={() => setImageError(true)}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white font-bold shadow-lg ${className}`}
    >
      {initial}
    </div>
  );
}

