/**
 * Toutes les permissions disponibles dans le système
 * Organisées par ressource pour faciliter l'affichage dans l'interface
 */

export interface PermissionGroup {
  resource: string;
  label: string;
  permissions: Permission[];
}

export interface Permission {
  key: string;
  label: string;
  description?: string;
  resource: string;
  action: string;
  targetId?: string;
}

export const ALL_PERMISSIONS: PermissionGroup[] = [
  {
    resource: 'dashboard',
    label: 'Dashboard',
    permissions: [
      {
        key: 'dashboard:view',
        label: 'Voir le dashboard',
        description: 'Accès de base au dashboard',
        resource: 'dashboard',
        action: 'view'
      },
      {
        key: 'dashboard:view_metrics',
        label: 'Voir les métriques détaillées',
        description: 'Voir CPU, RAM, Disque, Réseau',
        resource: 'dashboard',
        action: 'view_metrics'
      }
    ]
  },
  {
    resource: 'server',
    label: 'Serveurs',
    permissions: [
      {
        key: 'server:view',
        label: 'Voir les serveurs',
        description: 'Voir la liste des serveurs',
        resource: 'server',
        action: 'view'
      },
      {
        key: 'server:view_details',
        label: 'Voir les détails',
        description: 'Voir CPU, RAM, Disque des serveurs',
        resource: 'server',
        action: 'view_details'
      },
      {
        key: 'server:start',
        label: 'Démarrer un serveur',
        description: 'Bouton démarrer',
        resource: 'server',
        action: 'start'
      },
      {
        key: 'server:stop',
        label: 'Arrêter un serveur',
        description: 'Bouton arrêter',
        resource: 'server',
        action: 'stop'
      },
      {
        key: 'server:restart',
        label: 'Redémarrer un serveur',
        description: 'Bouton redémarrer',
        resource: 'server',
        action: 'restart'
      },
      {
        key: 'server:configure',
        label: 'Configurer un serveur',
        description: 'Configurer reboot auto',
        resource: 'server',
        action: 'configure'
      },
      {
        key: 'server:manage',
        label: 'Gérer un serveur',
        description: 'Gérer la configuration complète',
        resource: 'server',
        action: 'manage'
      },
      {
        key: 'server:admin_view',
        label: 'Voir la gestion Admin',
        description: 'Accès à l\'onglet Admin des serveurs',
        resource: 'server',
        action: 'admin_view'
      },
      {
        key: 'server:admin_manage',
        label: 'Gérer les serveurs (Admin)',
        description: 'Créer, modifier, supprimer des serveurs',
        resource: 'server',
        action: 'admin_manage'
      },
      {
        key: 'server:maintenance',
        label: 'Mode maintenance',
        description: 'Activer/désactiver le mode maintenance et utiliser Start/Stop en maintenance',
        resource: 'server',
        action: 'maintenance'
      }
    ]
  },
  {
    resource: 'bot',
    label: 'Bots',
    permissions: [
      {
        key: 'bot:view',
        label: 'Voir les bots',
        description: 'Voir la liste des bots',
        resource: 'bot',
        action: 'view'
      },
      {
        key: 'bot:view_details',
        label: 'Voir les détails',
        description: 'Voir les métriques des bots',
        resource: 'bot',
        action: 'view_details'
      },
      {
        key: 'bot:start',
        label: 'Démarrer un bot',
        resource: 'bot',
        action: 'start'
      },
      {
        key: 'bot:stop',
        label: 'Arrêter un bot',
        resource: 'bot',
        action: 'stop'
      },
      {
        key: 'bot:restart',
        label: 'Redémarrer un bot',
        resource: 'bot',
        action: 'restart'
      },
      {
        key: 'bot:view_logs',
        label: 'Voir les logs',
        description: 'Voir les logs des bots (stdout/stderr fusionnés)',
        resource: 'bot',
        action: 'view_logs'
      }
    ]
  },
  {
    resource: 'profile',
    label: 'Profil',
    permissions: [
      {
        key: 'profile:view',
        label: 'Voir son profil',
        description: 'Accès à la page profil',
        resource: 'profile',
        action: 'view'
      },
      {
        key: 'profile:edit',
        label: 'Modifier son profil',
        description: 'Modifier username, email, avatar',
        resource: 'profile',
        action: 'edit'
      },
      {
        key: 'profile:change_password',
        label: 'Changer le mot de passe',
        resource: 'profile',
        action: 'change_password'
      }
    ]
  },
  {
    resource: 'ticket',
    label: 'Tickets',
    permissions: [
      {
        key: 'ticket:create',
        label: 'Créer un ticket',
        resource: 'ticket',
        action: 'create'
      },
      {
        key: 'ticket:view_own',
        label: 'Voir ses propres tickets',
        resource: 'ticket',
        action: 'view_own'
      },
      {
        key: 'ticket:view_all',
        label: 'Voir tous les tickets',
        description: 'Voir tous les tickets (modérateurs+)',
        resource: 'ticket',
        action: 'view_all'
      },
      {
        key: 'ticket:reply',
        label: 'Répondre aux tickets',
        resource: 'ticket',
        action: 'reply'
      },
      {
        key: 'ticket:close',
        label: 'Fermer un ticket',
        description: 'Fermer ses propres tickets ou tous',
        resource: 'ticket',
        action: 'close'
      },
      {
        key: 'ticket:delete',
        label: 'Supprimer un ticket',
        description: 'Supprimer définitivement',
        resource: 'ticket',
        action: 'delete'
      }
    ]
  },
  {
    resource: 'alert',
    label: 'Alertes',
    permissions: [
      {
        key: 'alert:view',
        label: 'Voir les alertes',
        description: 'Accéder à la page d\'alertes',
        resource: 'alert',
        action: 'view'
      },
      {
        key: 'alert:resolve',
        label: 'Résoudre les alertes',
        description: 'Marquer comme résolu',
        resource: 'alert',
        action: 'resolve'
      },
      {
        key: 'alert:configure',
        label: 'Configurer les seuils',
        description: 'Modifier les seuils d\'alerte',
        resource: 'alert',
        action: 'configure'
      },
      {
        key: 'alert:delete',
        label: 'Supprimer les alertes',
        description: 'Supprimer définitivement les alertes résolues',
        resource: 'alert',
        action: 'delete'
      }
    ]
  },
  {
    resource: 'admin',
    label: 'Administration',
    permissions: [
      {
        key: 'admin:access',
        label: 'Accéder au panel admin',
        description: 'Accès au panel d\'administration',
        resource: 'admin',
        action: 'access'
      },
      {
        key: 'admin:monitoring:view',
        label: 'Voir le monitoring',
        description: 'Voir les statistiques détaillées',
        resource: 'monitoring',
        action: 'view'
      }
    ]
  },
  {
    resource: 'user',
    label: 'Utilisateurs',
    permissions: [
      {
        key: 'admin:users:view',
        label: 'Voir les utilisateurs',
        resource: 'user',
        action: 'view'
      },
      {
        key: 'admin:users:create',
        label: 'Créer un utilisateur',
        resource: 'user',
        action: 'create'
      },
      {
        key: 'admin:users:edit',
        label: 'Modifier un utilisateur',
        resource: 'user',
        action: 'edit'
      },
      {
        key: 'admin:users:delete',
        label: 'Supprimer un utilisateur',
        resource: 'user',
        action: 'delete'
      },
      {
        key: 'admin:users:validate',
        label: 'Valider un compte',
        resource: 'user',
        action: 'validate'
      },
      {
        key: 'admin:users:ban',
        label: 'Bannir un utilisateur',
        resource: 'user',
        action: 'ban'
      },
      {
        key: 'admin:users:unban',
        label: 'Débannir un utilisateur',
        resource: 'user',
        action: 'unban'
      }
    ]
  },
  {
    resource: 'role',
    label: 'Rôles',
    permissions: [
      {
        key: 'roles:view',
        label: 'Voir les rôles',
        resource: 'role',
        action: 'view'
      },
      {
        key: 'roles:create',
        label: 'Créer un rôle',
        resource: 'role',
        action: 'create'
      },
      {
        key: 'roles:edit',
        label: 'Modifier un rôle',
        resource: 'role',
        action: 'edit'
      },
      {
        key: 'roles:delete',
        label: 'Supprimer un rôle',
        resource: 'role',
        action: 'delete'
      },
      {
        key: 'roles:assign',
        label: 'Attribuer un rôle',
        description: 'Attribuer un rôle à un utilisateur',
        resource: 'role',
        action: 'assign'
      },
      {
        key: 'roles:view_permissions',
        label: 'Voir les permissions',
        description: 'Voir les permissions d\'un rôle',
        resource: 'role',
        action: 'view_permissions'
      }
    ]
  },
  {
    resource: 'audit',
    label: 'Journal d\'Audit',
    permissions: [
      {
        key: 'admin:audit:view',
        label: 'Voir les logs d\'audit',
        description: 'Accès au journal d\'audit pour voir toutes les actions',
        resource: 'audit',
        action: 'view'
      }
    ]
  },
  {
    resource: 'vps',
    label: 'VPS - Gestion du serveur',
    permissions: [
      {
        key: 'vps:view',
        label: 'Voir la page VPS',
        description: 'Accès à la page de gestion VPS',
        resource: 'vps',
        action: 'view'
      },
      {
        key: 'vps:analyze',
        label: 'Analyser les répertoires',
        description: 'Analyser le contenu des répertoires et naviguer dans les dossiers',
        resource: 'vps',
        action: 'analyze'
      },
      {
        key: 'vps:create',
        label: 'Créer fichiers/dossiers',
        description: 'Créer des fichiers ou dossiers sur le VPS',
        resource: 'vps',
        action: 'create'
      },
      {
        key: 'vps:delete',
        label: 'Supprimer fichiers/dossiers',
        description: 'Supprimer des fichiers ou dossiers sur le VPS',
        resource: 'vps',
        action: 'delete'
      },
      {
        key: 'vps:rename',
        label: 'Renommer fichiers/dossiers',
        description: 'Renommer des fichiers ou dossiers sur le VPS',
        resource: 'vps',
        action: 'rename'
      },
      {
        key: 'vps:edit',
        label: 'Éditer des fichiers',
        description: 'Modifier le contenu des fichiers texte sur le VPS',
        resource: 'vps',
        action: 'edit'
      },
      {
        key: 'vps:console',
        label: 'Accéder à la console SSH',
        description: 'Utiliser la console SSH pour exécuter des commandes sur le VPS',
        resource: 'vps',
        action: 'console'
      }
    ]
  }
];

/**
 * Récupère toutes les clés de permissions
 */
export function getAllPermissionKeys(): string[] {
  return ALL_PERMISSIONS.flatMap(group => group.permissions.map(p => p.key));
}

/**
 * Récupère une permission par sa clé
 */
export function getPermissionByKey(key: string): Permission | undefined {
  for (const group of ALL_PERMISSIONS) {
    const perm = group.permissions.find(p => p.key === key);
    if (perm) return perm;
  }
  return undefined;
}

/**
 * Convertit une permission en format string pour l'API
 */
export function permissionToString(permission: Permission): string {
  if (permission.targetId) {
    return `${permission.resource}:${permission.action}:${permission.targetId}`;
  }
  return `${permission.resource}:${permission.action}`;
}

