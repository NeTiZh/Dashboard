import { RoleType } from '../components/premiumBadgeConfig';
import { UserRole } from '../contexts/AuthContext';

/**
 * Liste des noms de rôles système
 */
const SYSTEM_ROLE_NAMES = ['founder', 'admin', 'moderator', 'advanced', 'user', 'guest', 'demo'];

/**
 * Vérifie si un rôle est un rôle système
 */
export function isSystemRole(role: UserRole | null | undefined): boolean {
  if (!role) return false;
  return SYSTEM_ROLE_NAMES.includes(role.name);
}

/**
 * Convertit un rôle en type de rôle pour le badge premium
 */
export function getPremiumBadgeRoleFromRole(role: UserRole | null | undefined): RoleType {
  if (!role) {
    return 'INVITE';
  }

  // Mapping des noms de rôles système vers RoleType
  const roleNameMap: Record<string, RoleType> = {
    'founder': 'FONDATEUR',
    'admin': 'ADMIN',
    'moderator': 'MODERATEUR',
    'advanced': 'UTILISATEUR_AVANCE',
    'user': 'UTILISATEUR',
    'guest': 'INVITE',
    'demo': 'INVITE',
  };

  // Si c'est un rôle système, utiliser le mapping
  if (roleNameMap[role.name]) {
    return roleNameMap[role.name];
  }

  // Pour les rôles custom, retourner 'UTILISATEUR' comme fallback
  // La couleur personnalisée sera appliquée via customColor
  return 'UTILISATEUR';
}

/**
 * Convertit un niveau de permission en type de rôle pour le badge premium (DEPRECATED)
 * @deprecated Utiliser getPremiumBadgeRoleFromRole à la place
 */
export function getPremiumBadgeRole(permission: number | undefined): RoleType {
  if (!permission) {
    return 'INVITE';
  }
  
  switch (permission) {
    case 1:
      return 'INVITE';
    case 2:
      return 'UTILISATEUR';
    case 3:
      return 'UTILISATEUR_AVANCE';
    case 4:
      return 'MODERATEUR';
    case 5:
      return 'ADMIN';
    default:
      return 'INVITE';
  }
}

/**
 * Retourne le label français pour un rôle
 */
export function getRoleLabel(role: RoleType): string {
  const labels: Record<RoleType, string> = {
    FONDATEUR: 'Fondateur',
    ADMIN: 'Administrateur',
    MODERATEUR: 'Modérateur',
    UTILISATEUR_AVANCE: 'Utilisateur avancé',
    UTILISATEUR: 'Utilisateur',
    INVITE: 'Invité',
  };
  return labels[role] || role;
}

/**
 * Retourne le label d'affichage d'un rôle utilisateur
 */
export function getRoleDisplayName(role: UserRole | null | undefined): string {
  if (!role) {
    return 'Invité';
  }
  return role.displayName;
}

