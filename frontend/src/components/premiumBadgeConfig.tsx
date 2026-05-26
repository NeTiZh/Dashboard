import React from 'react';

/** Types de rôles (Fondateur/Admin ont un style fixe, les autres utilisent couleur/icône Admin > Permissions) */
export type RoleType =
  | 'FONDATEUR'
  | 'ADMIN'
  | 'MODERATEUR'
  | 'UTILISATEUR_AVANCE'
  | 'UTILISATEUR'
  | 'INVITE';

export interface RoleConfig {
  gradientFrom: string;
  gradientVia?: string;
  gradientTo: string;
  glowColor: string;
  icon?: React.ReactNode;
}

/** Style prédéfini uniquement pour Fondateur et Admin (inchangé) */
export const roleConfigs: Record<'FONDATEUR' | 'ADMIN', RoleConfig> = {
  FONDATEUR: {
    gradientFrom: '#FFD700',
    gradientVia: '#FFA500',
    gradientTo: '#FF6347',
    glowColor: 'rgba(255, 215, 0, 0.7)',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
      </svg>
    ),
  },
  ADMIN: {
    gradientFrom: '#ef4444',
    gradientVia: '#dc2626',
    gradientTo: '#991b1b',
    glowColor: 'rgba(239, 68, 68, 0.5)',
    icon: (
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
};

/** Fallback neutre quand le rôle n'a pas de couleur définie dans Admin > Permissions */
export const DEFAULT_BADGE_STYLE: RoleConfig = {
  gradientFrom: '#6b7280',
  gradientVia: '#4b5563',
  gradientTo: '#374151',
  glowColor: 'rgba(107, 114, 128, 0.5)',
};
