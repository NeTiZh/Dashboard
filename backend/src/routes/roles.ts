import { Router, Request, Response } from 'express';
import { isAuth } from '../middleware/auth';
import { permissionService } from '../services/permissionService';
import prisma from '../services/db';
import { auditService } from '../services/auditService';
import { getRequestUserWithRole, sessionHasPermission } from '../utils/demoSession';

// Types pour les callbacks (structure Prisma)
interface RolePermissionLike {
  resource: string;
  action: string;
  targetId?: string | null;
}
interface RoleWithDetails {
  id: string;
  name: string;
  priority: number;
  displayName: string;
  description: string | null;
  color: string;
  icon: string | null;
  isSystem: boolean;
  isDefault: boolean;
  permissions: RolePermissionLike[];
  _count: { users: number };
  createdAt: Date;
  updatedAt: Date;
}

const router = Router();

// Interface pour étendre Request avec user (utilise le type global défini dans auth.ts)
type AuthRequest = Request;

// GET /api/roles - Lister tous les rôles
router.get('/', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    // Récupérer le rôle de l'utilisateur pour filtrer les rôles qu'il peut voir
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Vérifier la permission de voir les rôles (role:view) ou de voir les permissions (role:view_permissions)
    const canView = await sessionHasPermission(req.user, 'role', 'view')
      || await sessionHasPermission(req.user, 'role', 'view_permissions');

    if (!canView) {
      return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
    }

    // Récupérer tous les rôles, triés par priorité décroissante puis par date de création
    const allRoles = await prisma.role.findMany({
      include: {
        permissions: true,
        _count: {
          select: { users: true }
        }
      },
      orderBy: [
        { priority: 'desc' },
        { createdAt: 'asc' }
      ]
    });

    // Filtrer les rôles que l'utilisateur peut voir (rang inférieur ou égal)
    const visibleRoles = allRoles.filter((role: RoleWithDetails) => {
      // Le Fondateur peut tout voir
      if (userRole.name === 'founder') {
        return true;
      }
      // Les autres peuvent voir les rôles de priorité inférieure ou égale
      return userRole.priority >= role.priority;
    });

    return res.json({
      success: true,
      roles: visibleRoles.map((role: RoleWithDetails) => ({
        id: role.id,
        name: role.name,
        displayName: role.displayName,
        description: role.description,
        color: role.color,
        icon: role.icon,
        priority: role.priority,
        isSystem: role.isSystem,
        isDefault: role.isDefault,
        userCount: role._count.users,
        permissionsCount: role.permissions.length,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt
      }))
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération des rôles:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/roles/:id - Détails d'un rôle avec ses permissions
router.get('/:id', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    // Récupérer l'utilisateur avec son rôle
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Vérifier la permission de voir les permissions
    const canViewPermissions = await sessionHasPermission(
      req.user,
      'role',
      'view_permissions'
    );

    if (!canViewPermissions) {
      return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
    }

    const role = await prisma.role.findUnique({
      where: { id },
      include: {
        permissions: {
          orderBy: [
            { resource: 'asc' },
            { action: 'asc' }
          ]
        },
        _count: {
          select: { users: true }
        }
      }
    });

    if (!role) {
      return res.status(404).json({ success: false, error: 'Rôle non trouvé' });
    }

    // Le Fondateur peut tout voir, sinon vérifier la priorité
    if (userRole.name !== 'founder' && userRole.priority < role.priority) {
      return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
    }

    // Vérifier si le rôle a toutes les permissions (*:*)
    const hasAllPermissions = role.permissions.some(
      (p: RolePermissionLike) => p.resource === '*' && p.action === '*'
    );

    return res.json({
      success: true,
      role: {
        id: role.id,
        name: role.name,
        displayName: role.displayName,
        description: role.description,
        color: role.color,
        icon: role.icon,
        priority: role.priority,
        isSystem: role.isSystem,
        isDefault: role.isDefault,
        userCount: role._count.users,
        hasAllPermissions,
        permissions: role.permissions,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt
      }
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération du rôle:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/roles - Créer un nouveau rôle
router.post('/', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    // Récupérer le rôle de l'utilisateur pour vérifier la priorité
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Le Fondateur peut toujours créer
    if (userRole.name !== 'founder') {
      // Vérifier la permission de créer des rôles
      const canCreate = await sessionHasPermission(
        req.user,
        'role',
        'create'
      );

      if (!canCreate) {
        return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
      }
    }

    const { name, displayName, description, color, icon, priority, permissions } = req.body;

    // Validation
    if (!name || !displayName) {
      return res.status(400).json({ success: false, error: 'Name et displayName sont requis' });
    }

    if (name.length < 2) {
      return res.status(400).json({ success: false, error: 'Le nom doit contenir au moins 2 caractères' });
    }

    // Vérifier si le nom existe déjà
    const existingRole = await prisma.role.findUnique({
      where: { name }
    });

    if (existingRole) {
      return res.status(409).json({ success: false, error: 'Ce nom de rôle existe déjà' });
    }

    // Le nouveau rôle ne peut pas avoir une priorité supérieure ou égale au rôle de l'utilisateur
    const newPriority = priority || 50;
    if (userRole.name !== 'founder' && newPriority >= userRole.priority) {
      return res.status(403).json({
        success: false,
        error: `Vous ne pouvez pas créer un rôle avec une priorité supérieure ou égale à la vôtre (${userRole.priority})`
      });
    }

    // Créer le rôle
    const role = await prisma.role.create({
      data: {
        name,
        displayName,
        description: description || null,
        color: color || 'gray',
        icon: icon || null,
        priority: newPriority,
        isSystem: false,
        isDefault: false
      }
    });

    // Créer les permissions si fournies
    if (permissions && Array.isArray(permissions)) {
      // Si permissions contient "*:*", créer une seule permission spéciale
      if (permissions.includes('*:*')) {
        await prisma.rolePermission.create({
          data: {
            roleId: role.id,
            resource: '*',
            action: '*',
            targetId: null
          }
        });
      } else {
        // Créer les permissions individuelles
        for (const perm of permissions) {
          if (typeof perm === 'string') {
            // Format: "resource:action" ou "resource:action:targetId"
            const parts = perm.split(':');
            if (parts.length >= 2) {
              await prisma.rolePermission.create({
                data: {
                  roleId: role.id,
                  resource: parts[0],
                  action: parts[1],
                  targetId: parts[2] || null
                }
              });
            }
          } else if (typeof perm === 'object' && perm.resource && perm.action) {
            // Format: { resource, action, targetId }
            await prisma.rolePermission.create({
              data: {
                roleId: role.id,
                resource: perm.resource,
                action: perm.action,
                targetId: perm.targetId || null
              }
            });
          }
        }
      }
    }

    // Logger la création du rôle
    await auditService.logFromRequest(
      req,
      'role:create',
      'role',
      role.id,
      {
        description: 'Création d\'un nouveau rôle',
        roleName: role.name,
        displayName: role.displayName
      },
      true
    );

    return res.status(201).json({
      success: true,
      role: {
        id: role.id,
        name: role.name,
        displayName: role.displayName,
        description: role.description,
        color: role.color,
        icon: role.icon,
        priority: role.priority,
        isSystem: role.isSystem,
        isDefault: role.isDefault
      }
    });
  } catch (error: any) {
    console.error('Erreur lors de la création du rôle:', error);
    await auditService.logFromRequest(req, 'role:create', 'role', null, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// PATCH /api/roles/:id - Modifier un rôle
router.patch('/:id', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    // Récupérer l'utilisateur avec son rôle
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Le Fondateur peut toujours modifier (sauf lui-même)
    if (userRole.name === 'founder') {
      // Pas besoin de vérifier la permission granulaire pour le Fondateur
    } else {
      // Vérifier la permission de modifier des rôles
      const canEdit = await sessionHasPermission(
        req.user,
        'role',
        'edit'
      );

      if (!canEdit) {
        return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
      }
    }

    // Récupérer le rôle à modifier
    const targetRole = await prisma.role.findUnique({
      where: { id }
    });

    if (!targetRole) {
      return res.status(404).json({ success: false, error: 'Rôle non trouvé' });
    }

    // Le Fondateur ne peut pas être modifié
    if (targetRole.name === 'founder') {
      return res.status(403).json({ success: false, error: 'Le rôle Fondateur ne peut pas être modifié' });
    }

    // Seul le Fondateur peut modifier le rôle Démo / Invité
    if ((targetRole.name === 'guest' || targetRole.name === 'demo') && userRole.name !== 'founder') {
      return res.status(403).json({ success: false, error: 'Seul le Fondateur peut modifier le rôle Démo' });
    }

    // Vérifier que l'utilisateur peut modifier ce rôle (priorité)
    const canModify = await permissionService.canModifyRole(user.roleId, targetRole.id);
    if (!canModify) {
      return res.status(403).json({
        success: false,
        error: 'Vous ne pouvez pas modifier un rôle de priorité supérieure ou égale à la vôtre'
      });
    }

    const { displayName, description, color, icon, priority, permissions } = req.body;

    // Préparer les données de mise à jour
    const updateData: any = {};

    if (displayName !== undefined) updateData.displayName = displayName;
    if (description !== undefined) updateData.description = description || null;
    if (color !== undefined) updateData.color = color;
    if (icon !== undefined) updateData.icon = icon || null;

    // Gérer la modification de priorité
    if (priority !== undefined) {
      // Vérifier que l'utilisateur peut modifier la priorité
      const canModifyPriority = await permissionService.canModifyRolePriority(
        user.roleId,
        targetRole.id,
        priority
      );

      if (!canModifyPriority) {
        return res.status(403).json({
          success: false,
          error: `Vous ne pouvez pas donner une priorité supérieure ou égale à la vôtre (${userRole.priority})`
        });
      }

      updateData.priority = priority;
    }

    // Mettre à jour le rôle
    const updatedRole = await prisma.role.update({
      where: { id },
      data: updateData
    });

    // Mettre à jour les permissions si fournies
    if (permissions !== undefined) {
      // Supprimer les anciennes permissions
      await prisma.rolePermission.deleteMany({
        where: { roleId: id }
      });

      // Créer les nouvelles permissions
      if (Array.isArray(permissions)) {
        if (permissions.includes('*:*')) {
          await prisma.rolePermission.create({
            data: {
              roleId: id,
              resource: '*',
              action: '*',
              targetId: null
            }
          });
        } else {
          for (const perm of permissions) {
            if (typeof perm === 'string') {
              const parts = perm.split(':');
              if (parts.length >= 2) {
                await prisma.rolePermission.create({
                  data: {
                    roleId: id,
                    resource: parts[0],
                    action: parts[1],
                    targetId: parts[2] || null
                  }
                });
              }
            } else if (typeof perm === 'object' && perm.resource && perm.action) {
              await prisma.rolePermission.create({
                data: {
                  roleId: id,
                  resource: perm.resource,
                  action: perm.action,
                  targetId: perm.targetId || null
                }
              });
            }
          }
        }
      }
    }

    // Logger la modification du rôle
    await auditService.logFromRequest(
      req,
      'role:update',
      'role',
      id,
      {
        description: 'Modification d\'un rôle',
        roleName: updatedRole.name,
        displayName: updatedRole.displayName
      },
      true
    );

    return res.json({
      success: true,
      role: updatedRole
    });
  } catch (error: any) {
    console.error('Erreur lors de la modification du rôle:', error);
    const { id: roleId } = req.params;
    await auditService.logFromRequest(req, 'role:update', 'role', roleId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// DELETE /api/roles/:id - Supprimer un rôle
router.delete('/:id', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    // Récupérer l'utilisateur avec son rôle
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Le Fondateur peut toujours supprimer (sauf lui-même)
    if (userRole.name !== 'founder') {
      // Vérifier la permission de supprimer des rôles
      const canDelete = await sessionHasPermission(
        req.user,
        'role',
        'delete'
      );

      if (!canDelete) {
        return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
      }
    }

    // Récupérer le rôle à supprimer
    const targetRole = await prisma.role.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!targetRole) {
      return res.status(404).json({ success: false, error: 'Rôle non trouvé' });
    }

    // Vérifier les protections
    const canDeleteRole = await permissionService.canDeleteRole(user.roleId, targetRole.id);
    if (!canDeleteRole) {
      return res.status(403).json({
        success: false,
        error: 'Vous ne pouvez pas supprimer ce rôle (rôle système, priorité insuffisante, ou votre propre rôle)'
      });
    }

    // Vérifier si des utilisateurs utilisent ce rôle
    if (targetRole._count.users > 0) {
      return res.status(400).json({
        success: false,
        error: `Ce rôle est utilisé par ${targetRole._count.users} utilisateur(s). Réassignez-les avant de supprimer le rôle.`
      });
    }

    // Logger avant suppression pour avoir le nom
    const roleName = targetRole.name;
    const displayName = targetRole.displayName;

    // Supprimer le rôle (les permissions seront supprimées automatiquement via onDelete: Cascade)
    await prisma.role.delete({
      where: { id }
    });

    // Logger la suppression
    await auditService.logFromRequest(
      req,
      'role:delete',
      'role',
      id,
      {
        description: 'Suppression d\'un rôle',
        roleName,
        displayName
      },
      true
    );

    return res.json({
      success: true,
      message: 'Rôle supprimé avec succès'
    });
  } catch (error: any) {
    console.error('Erreur lors de la suppression du rôle:', error);
    const { id: roleId } = req.params;
    await auditService.logFromRequest(req, 'role:delete', 'role', roleId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/roles/:id/assign - Attribuer un rôle à un utilisateur
router.post('/:id/assign', isAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id: roleId } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ success: false, error: 'userId est requis' });
    }

    // Récupérer l'utilisateur avec son rôle
    const user = await getRequestUserWithRole(req.user);

    if (!user || !user.roleId || !user.role) {
      return res.status(403).json({ success: false, error: 'Rôle non trouvé' });
    }

    const userRole = user.role;

    // Le Fondateur peut toujours attribuer
    if (userRole.name !== 'founder') {
      // Vérifier la permission d'attribuer des rôles
      const canAssign = await sessionHasPermission(
        req.user,
        'role',
        'assign'
      );

      if (!canAssign) {
        return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
      }
    }

    // Récupérer le rôle à attribuer
    const targetRole = await prisma.role.findUnique({
      where: { id: roleId }
    });

    if (!targetRole) {
      return res.status(404).json({ success: false, error: 'Rôle non trouvé' });
    }

    // Récupérer l'utilisateur à qui attribuer le rôle
    const targetUser = await prisma.user.findUnique({
      where: { id: userId }
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    // Vérifier que l'utilisateur peut attribuer ce rôle (priorité)
    const canAssignRole = await permissionService.canAssignRole(user.roleId, targetRole.id);
    if (!canAssignRole) {
      return res.status(403).json({
        success: false,
        error: 'Vous ne pouvez pas attribuer un rôle de priorité supérieure à la vôtre'
      });
    }

    // Attribuer le rôle
    await prisma.user.update({
      where: { id: userId },
      data: { roleId: roleId }
    });

    // Logger l'attribution du rôle
    await auditService.logFromRequest(
      req,
      'role:assign',
      'role',
      roleId,
      {
        description: 'Attribution d\'un rôle à un utilisateur',
        roleName: targetRole.name,
        displayName: targetRole.displayName,
        targetUserId: userId,
        targetUsername: targetUser.username
      },
      true
    );

    return res.json({
      success: true,
      message: 'Rôle attribué avec succès'
    });
  } catch (error: any) {
    console.error('Erreur lors de l\'attribution du rôle:', error);
    const { id: roleIdParam } = req.params;
    await auditService.logFromRequest(req, 'role:assign', 'role', roleIdParam, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

export default router;

