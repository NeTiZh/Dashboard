import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import multer, { FileFilterCallback } from 'multer';
import { isAuth, checkPermission } from '../middleware/auth';
import prisma from '../services/db';
import { auditService } from '../services/auditService';

const router = Router();
const DEMO_ROLE_NAMES = ['demo', 'guest'];

// Configuration multer pour stocker en mémoire (on va encoder en base64)
const upload = multer({
  storage: multer.memoryStorage(), // Stocker en mémoire au lieu du disque
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB max
  },
  fileFilter: (_req, file, cb: FileFilterCallback) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype) {
      cb(null, true);
    } else {
      cb(new Error('Seules les images (jpeg, jpg, png, gif, webp) sont autorisées'));
    }
  }
});

// Route: Changer le mot de passe
router.post('/change-password', isAuth, checkPermission('profile', 'change_password'), async (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = (req as any).user;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Tous les champs sont requis' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'Le nouveau mot de passe doit contenir au moins 6 caractères' });
    }

    // Si c'est un invité, on ne peut pas changer le mot de passe
    if (user.id === 'guest') {
      return res.status(403).json({ success: false, error: 'Les invités ne peuvent pas changer de mot de passe' });
    }

    // Charger l'utilisateur depuis la DB
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id }
    });

    if (!dbUser) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    // Vérifier le mot de passe actuel
    if (!bcrypt.compareSync(currentPassword, dbUser.password)) {
      return res.status(401).json({ success: false, error: 'Mot de passe actuel incorrect' });
    }

    // Vérifier que le nouveau mot de passe est différent de l'ancien
    if (bcrypt.compareSync(newPassword, dbUser.password)) {
      return res.status(400).json({ success: false, error: 'Le nouveau mot de passe doit être différent de l\'ancien mot de passe' });
    }

    // Hash du nouveau mot de passe
    const hashedPassword = bcrypt.hashSync(newPassword, 10);

    // Mettre à jour le mot de passe
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword }
    });

    // Logger le changement de mot de passe (description générique, pas de détails)
    await auditService.logFromRequest(
      req,
      'profile:change_password',
      'profile',
      user.id,
      {
        description: 'Changement de mot de passe',
        targetUsername: dbUser.username
      },
      true
    );

    return res.json({
      success: true,
      message: 'Mot de passe modifié avec succès'
    });
  } catch (error: any) {
    console.error('Erreur changement mot de passe:', error);
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(req, 'profile:change_password', 'profile', user.id, null, false, error.message);
    }
    return res.status(500).json({ success: false, error: 'Erreur lors du changement de mot de passe' });
  }
});

// Route: Obtenir les infos du profil
router.get('/me', isAuth, checkPermission('profile', 'view'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;

    if (user.id === 'guest') {
      const demoRole = await prisma.role.findFirst({
        where: { name: { in: DEMO_ROLE_NAMES } },
        select: {
          id: true,
          name: true,
          displayName: true,
          color: true,
          icon: true,
          priority: true
        },
        orderBy: { priority: 'desc' }
      });

      if (!demoRole) {
        return res.status(500).json({ success: false, error: 'Rôle Démo introuvable' });
      }

      return res.json({
        success: true,
        user: {
          id: 'guest',
          username: 'Démo',
          email: null,
          roleId: demoRole.id,
          role: {
            id: demoRole.id,
            name: demoRole.name,
            displayName: demoRole.displayName,
            color: demoRole.color,
            icon: demoRole.icon,
            priority: demoRole.priority
          }
        }
      });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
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
      }
    }) as any;

    if (!dbUser) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    // Retourner seulement les champs nécessaires
    const userData = {
      id: dbUser.id,
      username: dbUser.username,
      email: dbUser.email,
      roleId: dbUser.roleId,
      alertNotificationsEnabled: dbUser.alertNotificationsEnabled !== undefined ? dbUser.alertNotificationsEnabled : true,
      role: dbUser.role ? {
        id: dbUser.role.id,
        name: dbUser.role.name,
        displayName: dbUser.role.displayName,
        color: dbUser.role.color,
        icon: dbUser.role.icon,
        priority: dbUser.role.priority
      } : null,
      avatar: dbUser.avatar || null,
      createdAt: dbUser.createdAt
    };

    return res.json({
      success: true,
      user: userData
    });
  } catch (error: any) {
    console.error('Erreur récupération profil:', error);
    return res.status(500).json({ success: false, error: 'Erreur lors de la récupération du profil' });
  }
});

// Route: Changer le pseudo
router.post('/change-username', isAuth, checkPermission('profile', 'edit'), async (req: Request, res: Response) => {
  try {
    const { newUsername } = req.body;
    const user = (req as any).user;

    if (!newUsername) {
      return res.status(400).json({ success: false, error: 'Le nouveau pseudo est requis' });
    }

    const trimmedUsername = newUsername.trim();

    if (trimmedUsername.length < 3) {
      return res.status(400).json({ success: false, error: 'Le pseudo doit contenir au moins 3 caractères' });
    }

    // Si c'est un invité, on ne peut pas changer le pseudo
    if (user.id === 'guest') {
      return res.status(403).json({ success: false, error: 'Les invités ne peuvent pas changer de pseudo' });
    }

    // Charger l'utilisateur depuis la DB
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id }
    });

    if (!dbUser) {
      return res.status(404).json({ success: false, error: 'Utilisateur non trouvé' });
    }

    // Vérifier si le nouveau pseudo est identique à l'ancien
    if (trimmedUsername === dbUser.username) {
      return res.status(400).json({ success: false, error: 'Le nouveau pseudo doit être différent de l\'ancien' });
    }

    // Vérifier si le pseudo est déjà utilisé
    const existingUser = await prisma.user.findFirst({
      where: {
        username: trimmedUsername,
        id: { not: user.id }
      }
    });

    if (existingUser) {
      return res.status(409).json({ success: false, error: 'Ce pseudo est déjà utilisé' });
    }

    // Logger avant modification pour avoir l'ancien username
    const oldUsername = dbUser.username;

    // Mettre à jour le pseudo
    await prisma.user.update({
      where: { id: user.id },
      data: { username: trimmedUsername }
    });

    // Logger le changement de username
    await auditService.logFromRequest(
      req,
      'profile:change_username',
      'profile',
      user.id,
      {
        description: 'Changement de username',
        oldUsername,
        newUsername: trimmedUsername
      },
      true
    );

    return res.json({
      success: true,
      message: 'Pseudo modifié avec succès',
      user: {
        id: dbUser.id,
        username: trimmedUsername,
        email: dbUser.email,
        roleId: dbUser.roleId
      }
    });
  } catch (error: any) {
    console.error('Erreur changement pseudo:', error);
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(req, 'profile:change_username', 'profile', user.id, null, false, error.message);
    }
    return res.status(500).json({ success: false, error: 'Erreur lors du changement de pseudo' });
  }
});

// Route: Upload de la photo de profil
router.post('/upload-avatar', isAuth, checkPermission('profile', 'edit'), upload.single('avatar'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;

    if (user.id === 'guest') {
      return res.status(403).json({ success: false, error: 'Les invités ne peuvent pas uploader de photo' });
    }

    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ success: false, error: 'Aucun fichier fourni' });
    }

    // Vérifier la taille (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'Le fichier est trop volumineux (max 5MB)' });
    }

    // Encoder l'image en base64
    const base64Image = file.buffer.toString('base64');
    const mimeType = file.mimetype;
    
    // Créer un data URI (format: data:image/png;base64,...)
    const avatarDataUri = `data:${mimeType};base64,${base64Image}`;

    // Mettre à jour l'avatar dans la base de données (stockage direct en base64)
    await prisma.user.update({
      where: { id: user.id },
      data: { avatar: avatarDataUri } as any
    });

    // Logger l'upload d'avatar
    await auditService.logFromRequest(
      req,
      'profile:upload_avatar',
      'profile',
      user.id,
      {
        description: 'Upload d\'une photo de profil'
      },
      true
    );

    return res.json({
      success: true,
      message: 'Photo de profil mise à jour avec succès',
      avatar: avatarDataUri
    });
  } catch (error: any) {
    console.error('Erreur upload avatar:', error);
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(req, 'profile:upload_avatar', 'profile', user.id, null, false, error.message);
    }
    if (error.message && error.message.includes('Seules les images')) {
      return res.status(400).json({ success: false, error: error.message });
    }
    return res.status(500).json({ success: false, error: 'Erreur lors de l\'upload de la photo' });
  }
});

// Route: Supprimer la photo de profil
router.delete('/avatar', isAuth, checkPermission('profile', 'edit'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;

    if (user.id === 'guest') {
      return res.status(403).json({ success: false, error: 'Les invités ne peuvent pas supprimer de photo' });
    }

    // Supprimer l'avatar de la base de données (mettre à null)
    await prisma.user.update({
      where: { id: user.id },
      data: { avatar: null } as any
    });

    // Logger la suppression d'avatar
    await auditService.logFromRequest(
      req,
      'profile:delete_avatar',
      'profile',
      user.id,
      {
        description: 'Suppression de la photo de profil'
      },
      true
    );

    return res.json({
      success: true,
      message: 'Photo de profil supprimée avec succès'
    });
  } catch (error: any) {
    console.error('Erreur suppression avatar:', error);
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(req, 'profile:delete_avatar', 'profile', user.id, null, false, error.message);
    }
    return res.status(500).json({ success: false, error: 'Erreur lors de la suppression de la photo' });
  }
});

// Route: Mettre à jour les préférences de notifications
router.put('/notifications', isAuth, async (req: Request, res: Response) => {
  try {
    const { alertNotificationsEnabled } = req.body;
    const user = (req as any).user;

    if (user.id === 'guest') {
      return res.status(403).json({ success: false, error: 'Les invités ne peuvent pas modifier leurs préférences' });
    }

    const updatedUser = await (prisma as any).user.update({
      where: { id: user.id },
      data: {
        alertNotificationsEnabled: alertNotificationsEnabled !== undefined ? alertNotificationsEnabled : true
      },
      select: {
        id: true,
        username: true,
        email: true,
        alertNotificationsEnabled: true
      }
    });

    await auditService.logFromRequest(
      req,
      'profile:update_notifications',
      'profile',
      user.id,
      {
        description: 'Mise à jour des préférences de notifications',
        alertNotificationsEnabled: updatedUser.alertNotificationsEnabled
      },
      true
    );

    return res.json({ success: true, user: updatedUser });
  } catch (error: any) {
    console.error('Erreur mise à jour notifications:', error);
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(req, 'profile:update_notifications', 'profile', user.id, null, false, error.message);
    }
    return res.status(500).json({ success: false, error: 'Erreur lors de la mise à jour' });
  }
});

export default router;

