import { UserRole } from '../contexts/AuthContext';

/** Session « Connexion en mode Démo » (compte technique, pas un utilisateur MongoDB) */
export function isDemoSession(user: { id: string } | null | undefined): boolean {
  return user?.id === 'guest';
}

/**
 * Vérifie si un utilisateur a une permission spécifique
 * Utilise les permissions granulaires du rôle si disponibles, sinon utilise les priorités des rôles système
 */
export function hasPermission(role: UserRole | null | undefined, resource: string, action: string, targetId?: string): boolean {
  if (!role) {
    return false;
  }

  // Le Fondateur a toutes les permissions
  if (role.name === 'founder') {
    return true;
  }

  // Si le rôle a des permissions granulaires, les utiliser
  if (role.permissions && role.permissions.length > 0) {
    // Vérifier si le rôle a la permission "*:*" (toutes les permissions)
    const hasAllPermissions = role.permissions.some(
      p => p.resource === '*' && p.action === '*'
    );
    if (hasAllPermissions) {
      return true;
    }

    // Vérifier la permission spécifique
    const hasPermission = role.permissions.some(p => {
      // Permission exacte avec targetId
      if (targetId && p.targetId) {
        return p.resource === resource && p.action === action && p.targetId === targetId;
      }
      // Permission sans targetId
      if (!targetId && !p.targetId) {
        return p.resource === resource && p.action === action;
      }
      // Permission avec targetId générique (null) qui couvre tous les targetId
      if (p.targetId === null) {
        return p.resource === resource && p.action === action;
      }
      return false;
    });

    if (hasPermission) {
      return true;
    }

    // manage implique view, view_details, start, stop, restart, configure, view_logs (bot) pour server et bot
    if (resource === 'server' || resource === 'bot') {
      const manageImpliedActions = ['view', 'view_details', 'start', 'stop', 'restart', 'configure', 'view_logs'];
      if (manageImpliedActions.includes(action)) {
        const hasManage = role.permissions.some(
          p => p.resource === resource && p.action === 'manage' && (p.targetId == null || p.targetId === undefined)
        );
        if (hasManage) return true;
      }
    }
  }

  // Fallback : utiliser les priorités des rôles système pour compatibilité
  // profile:view est accessible à tous les utilisateurs authentifiés (guest ou plus)
  if (resource === 'profile' && action === 'view') {
    return true; // Tous les utilisateurs authentifiés peuvent voir leur profil
  }

  // Par défaut, refuser
  return false;
}

/**
 * Vérifie si un utilisateur a un rôle avec une priorité minimale
 * Utilise la priorité du rôle pour déterminer les permissions
 */
export function hasMinPriority(role: UserRole | null | undefined, minPriority: number): boolean {
  if (!role) {
    return false;
  }
  return role.priority >= minPriority;
}

/**
 * Vérifie si un utilisateur a un rôle spécifique ou un rôle avec priorité supérieure
 */
export function hasRoleOrHigher(role: UserRole | null | undefined, roleName: string): boolean {
  if (!role) {
    return false;
  }
  
  // Mapping des rôles système avec leurs priorités minimales
  const rolePriorityMap: Record<string, number> = {
    'founder': 100,
    'admin': 90,
    'moderator': 70,
    'advanced': 50,
    'user': 30,
    'guest': 10,
    'demo': 10,
  };
  
  const requiredPriority = rolePriorityMap[roleName] || 0;
  return role.priority >= requiredPriority;
}

/**
 * Vérifie si un utilisateur a un rôle spécifique
 */
export function hasRole(role: UserRole | null | undefined, roleName: string): boolean {
  if (!role) {
    return false;
  }
  return role.name === roleName;
}

/**
 * Vérifie si un utilisateur peut créer des tickets (user ou plus)
 */
export function canCreateTickets(role: UserRole | null | undefined): boolean {
  return hasRoleOrHigher(role, 'user');
}

/**
 * Vérifie si un utilisateur peut accéder au panel admin
 * Accès si : moderator+, priorité >= 50, OU au moins une permission admin (user:view, role:view, etc.)
 */
export function canAccessAdmin(role: UserRole | null | undefined): boolean {
  if (!role) return false;
  if (hasRoleOrHigher(role, 'moderator')) return true;
  if (role.priority >= 50) return true;
  // Permissions granulaires : accès si au moins une permission d'un onglet admin
  const adminPerms = [
    ['admin', 'access'], ['user', 'view'], ['user', 'validate'], ['role', 'view'], ['role', 'view_permissions'],
    ['monitoring', 'view'], ['audit', 'view'], ['alert', 'view'], ['server', 'admin_view'], ['ticket', 'view_all']
  ];
  return adminPerms.some(([r, a]) => hasPermission(role, r, a));
}

/**
 * Vérifie si un utilisateur est admin complet (admin ou founder)
 */
export function isFullAdmin(role: UserRole | null | undefined): boolean {
  if (!role) {
    return false;
  }
  return role.name === 'admin' || role.name === 'founder';
}


