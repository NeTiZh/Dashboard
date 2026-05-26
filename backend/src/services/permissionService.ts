import prisma from './db';

// Type pour les callbacks (structure Prisma RolePermission)
interface RolePermissionLike {
  resource: string;
  action: string;
  targetId?: string | null;
}

export interface PermissionCheck {
  resource: string;
  action: string;
  targetId?: string;
}

/**
 * Service pour gérer les permissions basées sur les rôles
 */
export class PermissionService {
  /**
   * Vérifie si un rôle a une permission spécifique
   */
  async hasPermission(
    roleId: string | null,
    resource: string,
    action: string,
    targetId?: string
  ): Promise<boolean> {
    if (!roleId) {
      return false;
    }

    // Récupérer le rôle avec ses permissions
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: {
        permissions: true
      }
    });

    if (!role) {
      return false;
    }

    // Vérifier si le rôle a la permission "*:*" (toutes les permissions)
    const hasAllPermissions = role.permissions.some(
      (p: RolePermissionLike) => p.resource === '*' && p.action === '*'
    );

    if (hasAllPermissions) {
      // Exception : le Fondateur peut tout faire
      // Les autres rôles avec *:* peuvent tout faire sauf modifier le Fondateur
      if (role.name === 'founder') {
        return true;
      }
      // Pour les autres rôles avec *:*, vérifier si on essaie de modifier le Fondateur
      if (resource === 'role' && action === 'edit') {
        // On vérifiera dans les routes si c'est le rôle Fondateur
        return true; // La vérification de priorité se fera dans les routes
      }
      return true;
    }

    // Vérifier la permission spécifique
    const hasExactPermission = role.permissions.some(
      (p: RolePermissionLike) =>
        p.resource === resource &&
        p.action === action &&
        (targetId ? p.targetId === targetId : (p.targetId === null || p.targetId === undefined))
    );
    if (hasExactPermission) return true;

    // manage implique view, view_details, start, stop, restart, configure, view_logs (bot) pour server et bot
    if (resource === 'server' || resource === 'bot') {
      const manageImpliedActions = ['view', 'view_details', 'start', 'stop', 'restart', 'configure', 'view_logs'];
      if (manageImpliedActions.includes(action)) {
        const hasManage = role.permissions.some(
          (p: RolePermissionLike) => p.resource === resource && p.action === 'manage' && (p.targetId === null || p.targetId === undefined)
        );
        if (hasManage) return true;
      }
    }

    return false;
  }

  /**
   * Vérifie si un utilisateur peut voir les logs d'une entité (serveur/bot).
   * Admin ou EntityPermission.canViewLogs ou server/bot:manage ou server/bot:view_logs
   */
  async userCanViewEntityLogs(userId: string, entityId: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: { include: { permissions: true } } }
    });
    if (!user) return false;

    // EntityPermission explicite pour cette entité
    const ep = await prisma.entityPermission.findFirst({
      where: { userId, entityId }
    });
    if (ep?.canViewLogs) return true;

    // Admin (founder ou server:manage / bot:manage sans targetId)
    const hasServerManage = await this.userHasPermission(userId, 'server', 'manage');
    const hasBotManage = await this.userHasPermission(userId, 'bot', 'manage');
    if (hasServerManage || hasBotManage) return true;

    // logs:view ou server:view_logs / bot:view_logs (avec targetId si applicable)
    const hasLogsView = await this.userHasPermission(userId, 'logs', 'view');
    const hasServerViewLogs = await this.userHasPermission(userId, 'server', 'view_logs', entityId)
      || await this.userHasPermission(userId, 'server', 'view_logs');
    const hasBotViewLogs = await this.userHasPermission(userId, 'bot', 'view_logs', entityId)
      || await this.userHasPermission(userId, 'bot', 'view_logs');
    if (hasLogsView || hasServerViewLogs || hasBotViewLogs) return true;

    return false;
  }

  /**
   * Vérifie si un utilisateur a une permission spécifique
   */
  async userHasPermission(
    userId: string,
    resource: string,
    action: string,
    targetId?: string
  ): Promise<boolean> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            permissions: true
          }
        }
      }
    });

    if (!user || !user.roleId) {
      return false;
    }

    return this.hasPermission(user.roleId, resource, action, targetId);
  }

  /**
   * Récupère toutes les permissions d'un rôle
   */
  async getRolePermissions(roleId: string): Promise<RolePermission[]> {
    const role = await prisma.role.findUnique({
      where: { id: roleId },
      include: {
        permissions: true
      }
    });

    return role?.permissions || [];
  }

  /**
   * Vérifie si un rôle peut modifier un autre rôle (basé sur la priorité)
   */
  async canModifyRole(modifierRoleId: string, targetRoleId: string): Promise<boolean> {
    const modifierRole = await prisma.role.findUnique({
      where: { id: modifierRoleId }
    });

    const targetRole = await prisma.role.findUnique({
      where: { id: targetRoleId }
    });

    if (!modifierRole || !targetRole) {
      return false;
    }

    // Le Fondateur peut tout modifier sauf lui-même
    if (modifierRole.name === 'founder') {
      return targetRole.name !== 'founder';
    }

    // Un rôle ne peut modifier que les rôles de priorité strictement inférieure
    return modifierRole.priority > targetRole.priority;
  }

  /**
   * Vérifie si un rôle peut attribuer un autre rôle (basé sur la priorité)
   */
  async canAssignRole(assignerRoleId: string, targetRoleId: string): Promise<boolean> {
    const assignerRole = await prisma.role.findUnique({
      where: { id: assignerRoleId }
    });

    const targetRole = await prisma.role.findUnique({
      where: { id: targetRoleId }
    });

    if (!assignerRole || !targetRole) {
      return false;
    }

    // Le Fondateur peut tout attribuer
    if (assignerRole.name === 'founder') {
      return true;
    }

    // Un rôle ne peut attribuer que les rôles de priorité inférieure ou égale
    return assignerRole.priority >= targetRole.priority;
  }

  /**
   * Vérifie si un rôle peut supprimer un autre rôle (basé sur la priorité)
   */
  async canDeleteRole(deleterRoleId: string, targetRoleId: string): Promise<boolean> {
    const deleterRole = await prisma.role.findUnique({
      where: { id: deleterRoleId }
    });

    const targetRole = await prisma.role.findUnique({
      where: { id: targetRoleId }
    });

    if (!deleterRole || !targetRole) {
      return false;
    }

    // Les rôles système ne peuvent pas être supprimés
    if (targetRole.isSystem) {
      return false;
    }

    // Un rôle ne peut pas supprimer son propre rôle
    if (deleterRoleId === targetRoleId) {
      return false;
    }

    // Le Fondateur peut supprimer tous les rôles non-système
    if (deleterRole.name === 'founder') {
      return !targetRole.isSystem;
    }

    // Un rôle ne peut supprimer que les rôles de priorité strictement inférieure
    return deleterRole.priority > targetRole.priority;
  }

  /**
   * Vérifie si un rôle peut modifier le rang d'un autre rôle
   */
  async canModifyRolePriority(
    modifierRoleId: string,
    targetRoleId: string,
    newPriority: number
  ): Promise<boolean> {
    const modifierRole = await prisma.role.findUnique({
      where: { id: modifierRoleId }
    });

    const targetRole = await prisma.role.findUnique({
      where: { id: targetRoleId }
    });

    if (!modifierRole || !targetRole) {
      return false;
    }

    // Le Fondateur peut tout modifier sauf lui-même
    if (modifierRole.name === 'founder') {
      return targetRole.name !== 'founder';
    }

    // Un rôle ne peut modifier que les rôles de priorité strictement inférieure
    if (modifierRole.priority <= targetRole.priority) {
      return false;
    }

    // Le nouveau rang ne peut pas être supérieur ou égal au rang du modificateur
    if (newPriority >= modifierRole.priority) {
      return false;
    }

    return true;
  }
}

// Export d'une instance singleton
export const permissionService = new PermissionService();

// Type pour les permissions de rôle
type RolePermission = {
  id: string;
  roleId: string;
  resource: string;
  action: string;
  targetId: string | null;
  conditions: string | null;
};

