import React from 'react';

interface TicketBadgeProps {
  type: 'CREATEUR' | 'STAFF';
  className?: string;
}

const badgeConfigs = {
  CREATEUR: {
    gradientFrom: '#10b981', // emerald-500
    gradientVia: '#059669', // emerald-600
    gradientTo: '#047857', // emerald-700
    glowColor: 'rgba(16, 185, 129, 0.5)',
    label: 'Créateur',
  },
  STAFF: {
    gradientFrom: '#3b82f6', // blue-500
    gradientVia: '#2563eb', // blue-600
    gradientTo: '#1d4ed8', // blue-700
    glowColor: 'rgba(59, 130, 246, 0.5)',
    label: 'Staff',
  },
};

export default function TicketBadge({ type, className = '' }: TicketBadgeProps) {
  const config = badgeConfigs[type];

  const badgeStyle: React.CSSProperties = {
    background: `linear-gradient(90deg, ${config.gradientFrom} 0%, ${config.gradientVia} 50%, ${config.gradientTo} 100%)`,
    boxShadow: `
      0 0 15px ${config.glowColor},
      0 2px 8px rgba(0, 0, 0, 0.2),
      inset 0 1px 0 rgba(255, 255, 255, 0.2)
    `,
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
  };

  return (
    <span
      className={`
        inline-flex items-center
        px-2 py-0.5
        rounded-full
        text-white
        text-xs
        font-medium
        ${className}
      `}
      style={badgeStyle}
    >
      {config.label}
    </span>
  );
}

