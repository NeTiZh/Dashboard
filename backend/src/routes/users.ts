import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { isAuth, checkPermission, checkPermissionAny } from '../middleware/auth';
import { permissionService } from '../services/permissionService';
import prisma from '../services/db';
import { auditService } from '../services/auditService';

const router = Router();

router.use(isAuth);

// GET /api/users - Lister tous les utilisateurs (user:view OU admin:access)
router.get('/', checkPermissionAny([['user', 'view'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        roleId: true,
        status: true,
        avatar: true,
        createdAt: true,
        updatedAt: true,
        role: {
          select: {
            id: true,
            name: true,
            displayName: true,
            color: true,
            icon: true,
            priority: true
          }
        }
      } as any,
      orderBy: { createdAt: 'desc' }
    });

    return res.json({ success: true, users });
  } catch (error: any) {
    console.error('Erreur liste utilisateurs:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/users/pending - Lister les comptes en attente (user:validate OU admin:access)
router.get('/pending', checkPermissionAny([['user', 'validate'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    const pendingUsers = await prisma.user.findMany({
      where: { status: 'pending' },
      select: {
        id: true,
        username: true,
        email: true,
        roleId: true,
        avatar: true,
        createdAt: true,
        role: {
          select: {
            id: true,
            name: true,
            displayName: true,
            color: true,
            icon: true,
            priority: true
          }
        }
      } as any,
      orderBy: { createdAt: 'desc' }
    });

    return res.json({ success: true, users: pendingUsers });
  } catch (error: any) {
    console.error('Erreur liste utilisateurs en attente:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/users - Créer un compte (user:create OU admin:access)
router.post('/', checkPermissionAny([['user', 'create'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    var { username, email, password } = req.body;

    // Validation
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, error: 'Username, email et password sont requis' });
    }

    username = username.trim();

    if (username.length < 3) {
      return res.status(400).json({ success: false, error: 'Le username doit contenir au moins 3 caractères' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'Le mot de passe doit contenir au moins 6 caractères' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ success: false, error: 'Email invalide' });
    }

    // Vérifier si l'utilisateur existe déjà
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ username }, { email }]
      }
    });

    if (existingUser) {
      return res.status(409).json({ success: false, error: 'Ce username ou email est déjà utilisé' });
    }

    // Assigner le rôle par défaut si aucun roleId n'est fourni
    let roleToAssign = null;
    if (req.body.roleId) {
      const role = await prisma.role.findUnique({ where: { id: req.body.roleId } });
      if (!role) {
        return res.status(400).json({ success: false, error: 'Rôle non trouvé' });
      }
      roleToAssign = req.body.roleId;
    } else {
      const defaultRole = await prisma.role.findFirst({ 
        where: { isDefault: true },
        orderBy: { priority: 'asc' }
      });
      if (defaultRole) {
        roleToAssign = defaultRole.id;
      }
    }

    // Hash du mot de passe
    const hashedPassword = await bcrypt.hash(password, 10);

    // Créer l'utilisateur avec status "active" (créé par admin)
    const user = await prisma.user.create({
      data: {
        username,
        email,
        password: hashedPassword,
        roleId: roleToAssign,
        status: 'active'
      },
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        avatar: true,
        createdAt: true
      } as any
    });

    // Logger la création d'utilisateur
    const assignedRole = roleToAssign ? await prisma.role.findUnique({ where: { id: roleToAssign }, select: { displayName: true } }) : null;
    const createdUserId = (user as any).id;
    await auditService.logFromRequest(
      req,
      'user:create',
      'user',
      createdUserId,
      {
        description: 'Création d\'un nouvel utilisateur',
        createdUsername: user.username,
        createdEmail: email, // Sera masqué automatiquement par sanitizeDetails
        assignedRole: assignedRole?.displayName || 'Par défaut'
      },
      true
    );

    return res.status(201).json({ success: true, user });
  } catch (error: any) {
    console.error('Erreur création utilisateur:', error);
    await auditService.logFromRequest(req, 'user:create', 'user', null, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/users/:id/validate - Valider un compte en attente
router.post('/:id/validate', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    if (user.status !== 'pending') {
      return res.status(400).json({ success: false, error: 'Ce compte n\'est pas en attente de validation' });
    }

    // Note: Les permissions 1-5 sont dépréciées, on utilise maintenant les rôles
    // Si un roleId est fourni, l'utiliser, sinon assigner le rôle par défaut (guest)
    const { roleId } = req.body;
    
    let roleToAssign = null;
    if (roleId) {
      const role = await prisma.role.findUnique({ where: { id: roleId } });
      if (!role) {
        return res.status(400).json({ success: false, error: 'Rôle non trouvé' });
      }
      roleToAssign = roleId;
    } else {
      // Assigner le rôle par défaut (guest)
      const defaultRole = await prisma.role.findFirst({ 
        where: { isDefault: true },
        orderBy: { priority: 'asc' }
      });
      if (defaultRole) {
        roleToAssign = defaultRole.id;
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: {
        status: 'active',
        roleId: roleToAssign
      },
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        updatedAt: true
      }
    });

    // Logger la validation
    const assignedRole = roleToAssign ? await prisma.role.findUnique({ where: { id: roleToAssign }, select: { displayName: true } }) : null;
    await auditService.logFromRequest(
      req,
      'user:validate',
      'user',
      id,
      {
        description: 'Validation d\'un compte utilisateur',
        targetUsername: updatedUser.username,
        assignedRole: assignedRole?.displayName || 'Par défaut'
      },
      true
    );

    return res.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Erreur validation utilisateur:', error);
    const { id: userId } = req.params;
    await auditService.logFromRequest(req, 'user:validate', 'user', userId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/users/:id/reject - Rejeter un compte (user:validate OU admin:access)
router.post('/:id/reject', checkPermissionAny([['user', 'validate'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    if (user.status !== 'pending') {
      return res.status(400).json({ success: false, error: 'Ce compte n\'est pas en attente de validation' });
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { status: 'rejected' },
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        updatedAt: true
      }
    });

    // Logger le rejet
    await auditService.logFromRequest(
      req,
      'user:reject',
      'user',
      id,
      {
        description: 'Rejet d\'un compte utilisateur',
        targetUsername: updatedUser.username
      },
      true
    );

    return res.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Erreur rejet utilisateur:', error);
    const { id: userId } = req.params;
    await auditService.logFromRequest(req, 'user:reject', 'user', userId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// Cette route est dépréciée - utiliser POST /api/roles/:id/assign à la place
// PATCH /api/users/:id/permission - Modifier la permission d'un utilisateur (DEPRECATED)
router.patch('/:id/permission', async (req: Request, res: Response) => {
  return res.status(410).json({ 
    success: false, 
    error: 'Cette route est dépréciée. Utilisez POST /api/roles/:id/assign pour assigner un rôle.' 
  });
});

// DELETE /api/users/:id - Supprimer un utilisateur (user:delete OU admin:access)
router.delete('/:id', checkPermissionAny([['user', 'delete'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    // Empêcher de supprimer son propre compte
    if (user.id === req.user?.id) {
      return res.status(400).json({ success: false, error: 'Vous ne pouvez pas supprimer votre propre compte' });
    }

    // Logger avant suppression pour avoir le username
    const usernameToDelete = user.username;

    // Supprimer l'utilisateur (les tickets seront supprimés en cascade grâce à onDelete: Cascade dans le schema)
    await prisma.user.delete({
      where: { id }
    });

    // Logger la suppression
    await auditService.logFromRequest(
      req,
      'user:delete',
      'user',
      id,
      {
        description: 'Suppression d\'un utilisateur',
        targetUsername: usernameToDelete
      },
      true
    );

    return res.json({ success: true, message: 'Utilisateur supprimé avec succès' });
  } catch (error: any) {
    console.error('Erreur suppression utilisateur:', error);
    const { id: userId } = req.params;
    await auditService.logFromRequest(req, 'user:delete', 'user', userId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/users/:id/ban - Bannir un utilisateur (user:ban OU admin:access)
router.post('/:id/ban', checkPermissionAny([['user', 'ban'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    // Vérifier la permission de bannir (user:ban ou admin:access)
    const canBan = await permissionService.userHasPermission(req.user.id, 'user', 'ban')
      || await permissionService.userHasPermission(req.user.id, 'admin', 'access');

    if (!canBan) {
      return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
    }

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    if (user.id === req.user.id) {
      return res.status(400).json({ success: false, error: 'Vous ne pouvez pas vous bannir vous-même' });
    }

    // Vérifier qu'on ne ban pas un utilisateur avec un rôle supérieur
    if (user.roleId) {
      const userRole = await prisma.role.findUnique({ where: { id: user.roleId } });
      const currentUser = await prisma.user.findUnique({ 
        where: { id: req.user.id },
        include: { role: true }
      });
      
      if (userRole && currentUser?.role && userRole.priority >= currentUser.role.priority) {
        return res.status(403).json({ 
          success: false, 
          error: 'Vous ne pouvez pas bannir un utilisateur avec un rôle de priorité supérieure ou égale' 
        });
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { status: 'banned' },
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        updatedAt: true
      }
    });

    // Logger le bannissement
    await auditService.logFromRequest(
      req,
      'user:ban',
      'user',
      id,
      {
        description: 'Bannissement d\'un utilisateur',
        targetUsername: updatedUser.username,
        reason: req.body.reason || null
      },
      true
    );

    return res.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Erreur bannissement utilisateur:', error);
    const { id: userId } = req.params;
    await auditService.logFromRequest(req, 'user:ban', 'user', userId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/users/:id/unban - Débannir un utilisateur (user:unban OU admin:access)
router.post('/:id/unban', checkPermissionAny([['user', 'unban'], ['admin', 'access']]), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    // Vérifier la permission de débannir (user:unban ou admin:access)
    const canUnban = await permissionService.userHasPermission(req.user.id, 'user', 'unban')
      || await permissionService.userHasPermission(req.user.id, 'admin', 'access');

    if (!canUnban) {
      return res.status(403).json({ success: false, error: 'Permissions insuffisantes' });
    }

    const user = await prisma.user.findUnique({ where: { id } });

    if (!user) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    if (user.status !== 'banned') {
      return res.status(400).json({ success: false, error: 'Cet utilisateur n\'est pas banni' });
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { status: 'active' },
      select: {
        id: true,
        username: true,
        email: true,
        status: true,
        updatedAt: true
      }
    });

    // Logger le débannissement
    await auditService.logFromRequest(
      req,
      'user:unban',
      'user',
      id,
      {
        description: 'Débannissement d\'un utilisateur',
        targetUsername: updatedUser.username
      },
      true
    );

    return res.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Erreur débannissement utilisateur:', error);
    const { id: userId } = req.params;
    await auditService.logFromRequest(req, 'user:unban', 'user', userId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

export default router;
