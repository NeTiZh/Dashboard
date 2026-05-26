import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { config } from '../config';
import { getTokenFromRequest } from '../middleware/auth';
import prisma from '../services/db';
import { auditService } from '../services/auditService';
import { getClientIp } from '../utils/getClientIp';

const router = Router();

const normalizeRememberMe = (value: any): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'on';
  }
  return false;
};

const getExpirationHours = (rememberMe: boolean) =>
  rememberMe ? config.jwt.rememberExpiresHours : config.jwt.defaultExpiresHours;

const issueToken = (userId: string, rememberMe: boolean) => {
  const expiresInHours = getExpirationHours(rememberMe);
  const expiresInSeconds = expiresInHours * 60 * 60;
  const token = jwt.sign({ userId }, config.jwt.secret, { expiresIn: expiresInSeconds });
  return { token, maxAgeMs: expiresInSeconds * 1000 };
};

const DEMO_ROLE_NAMES = ['demo', 'guest'];

const findDemoRole = async () => {
  const role = await prisma.role.findFirst({
    where: { name: { in: DEMO_ROLE_NAMES } },
    select: {
      id: true,
      name: true,
      displayName: true,
      color: true,
      icon: true,
      priority: true,
      permissions: {
        select: {
          resource: true,
          action: true,
          targetId: true
        }
      }
    },
    orderBy: { priority: 'desc' }
  });

  return role;
};

const setAuthCookie = (res: Response, token: string, maxAgeMs: number, req?: Request) => {
  const isProduction = config.nodeEnv === 'production';
  const origin = req?.headers.origin || '';
  const isLocalhost = origin.includes('localhost') || origin.includes('127.0.0.1');
  
  // Détecter si on est en HTTPS ou HTTP
  // Vérifier le header X-Forwarded-Proto (si derrière un proxy) ou le protocole de la requête
  const protocol = req?.headers['x-forwarded-proto'] || (req?.secure ? 'https' : 'http');
  const isHttps = protocol === 'https' || origin.startsWith('https://');
  
  // En HTTP, on doit utiliser secure: false et sameSite: 'lax'
  // En HTTPS, on peut utiliser secure: true et sameSite: 'none' (pour cross-origin)
  // En développement local, toujours utiliser 'lax' et 'secure: false'
  const useSecure = isHttps && !isLocalhost;
  const sameSiteValue = (isHttps && !isLocalhost) ? 'none' : 'lax';
  
  res.cookie(config.jwt.cookieName, token, {
    httpOnly: true,
    secure: useSecure,
    sameSite: sameSiteValue as 'lax' | 'none',
    maxAge: maxAgeMs,
    path: '/'
  });
};

// Route: Créer un compte
router.post('/register', async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body;

    // Validation
    if (!username || !email || !password) {
      return res.status(400).json({ success: false, error: 'Tous les champs sont requis' });
    }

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

    // Vérifier si l'utilisateur a déjà une demande en attente
    const existingPending = await prisma.user.findFirst({
      where: {
        OR: [
          { username },
          { email }
        ],
        status: 'pending'
      }
    });

    if (existingPending) {
      return res.status(400).json({ success: false, error: 'Une demande de compte est déjà en attente avec ce username ou email' });
    }

    // Vérifier si le compte existe déjà (actif ou rejeté)
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { username },
          { email }
        ]
      }
    });

    if (existingUser && existingUser.status !== 'pending') {
      return res.status(400).json({ success: false, error: 'Ce username ou email est déjà utilisé' });
    }

    // Hash du mot de passe
    const hashedPassword = bcrypt.hashSync(password, 10);

    // Créer l'utilisateur avec status "pending"
    const user = await prisma.user.create({
      data: {
        username,
        email,
        password: hashedPassword,
        status: 'pending'
      }
    });

    // Logger l'inscription (pas d'utilisateur connecté, donc on log avec userId null ou on skip)
    // L'inscription n'est pas loggée car l'utilisateur n'est pas encore authentifié

    return res.json({
      success: true,
      message: 'Compte créé avec succès. En attente de validation par un administrateur.',
      userId: user.id
    });
  } catch (error: any) {
    console.error('Erreur création compte:', error);
    return res.status(500).json({ success: false, error: 'Erreur lors de la création du compte' });
  }
});

// Route: Se connecter
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { usernameOrEmail, password, rememberMe } = req.body;

    if (!usernameOrEmail || !password) {
      return res.status(400).json({ success: false, error: 'Username/Email et mot de passe requis' });
    }

    // Chercher l'utilisateur par username ou email avec son rôle et ses permissions
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: usernameOrEmail },
          { email: usernameOrEmail }
        ]
      },
      include: {
        role: {
          select: {
            id: true,
            name: true,
            displayName: true,
            color: true,
            icon: true,
            priority: true,
            permissions: {
              select: {
                resource: true,
                action: true,
                targetId: true
              }
            }
          }
        }
      }
    });

    if (!user) {
      return res.status(401).json({ success: false, error: 'Identifiants incorrects ou compte non validé' });
    }

    // Vérifier le statut du compte
    if (user.status === 'banned') {
      return res.status(403).json({ success: false, error: 'Votre compte a été banni. Contactez un administrateur pour plus d\'informations.' });
    }

    if (user.status !== 'active') {
      return res.status(401).json({ success: false, error: 'Votre compte n\'est pas encore validé. Veuillez attendre la validation par un administrateur.' });
    }

    // Vérifier le mot de passe
    const passwordValid = bcrypt.compareSync(password, user.password);
    
    if (!passwordValid) {
      // Logger la tentative de connexion échouée
      await auditService.logAction({
        userId: user.id,
        action: 'auth:login_failed',
        resource: 'auth',
        targetId: null,
        details: {
          description: 'Tentative de connexion échouée',
          username: user.username,
          reason: 'Mot de passe incorrect'
        },
        ip: getClientIp(req),
        userAgent: req.headers['user-agent'] || null,
        success: false,
        error: 'Mot de passe incorrect'
      });
      
      return res.status(401).json({ success: false, error: 'Identifiants incorrects' });
    }

    const remember = normalizeRememberMe(rememberMe);
    const { token, maxAgeMs } = issueToken(user.id, remember);
    setAuthCookie(res, token, maxAgeMs, req);

      const roleData = user.role ? {
        id: user.role.id,
        name: user.role.name || '',
        displayName: user.role.displayName || '',
        color: user.role.color || '#6366F1',
        icon: user.role.icon,
        priority: user.role.priority || 0,
        permissions: Array.isArray(user.role.permissions) ? user.role.permissions.map((p: { resource: string; action: string; targetId: string | null }) => ({
          resource: p.resource,
          action: p.action,
          targetId: p.targetId
        })) : []
      } : null;

      return res.json({
        success: true,
        rememberMe: remember,
        expiresInMs: maxAgeMs,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          roleId: user.roleId,
          role: roleData,
          avatar: user.avatar,
          createdAt: user.createdAt
        }
      });
  } catch (error: any) {
    console.error('Erreur login:', error);
    return res.status(500).json({ success: false, error: 'Erreur lors de la connexion' });
  }
});

// Route: Connexion invité
router.post('/guest', async (req: Request, res: Response) => {
  const demoRole = await findDemoRole();
  if (!demoRole) {
    return res.status(500).json({ success: false, error: 'Rôle Démo introuvable' });
  }

  const remember = false;
  // Créer un token temporaire pour la session démo (userId: 'guest')
  const { token, maxAgeMs } = issueToken('guest', remember);
  setAuthCookie(res, token, maxAgeMs, req);

      return res.json({
        success: true,
        message: 'Connexion démo réussie',
        user: {
          id: 'guest',
          username: 'Démo',
          roleId: demoRole.id,
          role: {
            id: demoRole.id,
            name: demoRole.name,
            displayName: demoRole.displayName,
            color: demoRole.color || '#6366F1',
            icon: demoRole.icon,
            priority: demoRole.priority || 0,
            permissions: Array.isArray(demoRole.permissions) ? demoRole.permissions.map((p: { resource: string; action: string; targetId: string | null }) => ({
              resource: p.resource,
              action: p.action,
              targetId: p.targetId
            })) : []
          }
        }
      });
});

// Route: Déconnexion
router.post('/logout', async (req: Request, res: Response) => {
  const isProduction = config.nodeEnv === 'production';
  const origin = req.headers.origin || '';
  const isLocalhost = origin.includes('localhost') || origin.includes('127.0.0.1');
  
  // Détecter si on est en HTTPS ou HTTP
  const protocol = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
  const isHttps = protocol === 'https' || origin.startsWith('https://');
  
  const useSecure = isHttps && !isLocalhost;
  const sameSiteValue = (isHttps && !isLocalhost) ? 'none' : 'lax';
  
  // Logger la déconnexion si l'utilisateur est authentifié
  const token = getTokenFromRequest(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;
      const userId = decoded.userId as string;
      if (userId && userId !== 'guest') {
        await auditService.logAction({
          userId,
          action: 'auth:logout',
          resource: 'auth',
          targetId: null,
          details: {
            description: 'Déconnexion utilisateur'
          },
          ip: getClientIp(req),
          userAgent: req.headers['user-agent'] || null,
          success: true
        });
      }
    } catch (err) {
      // Ignorer les erreurs de token
    }
  }
  
  res.clearCookie(config.jwt.cookieName, {
    httpOnly: true,
    secure: useSecure,
    sameSite: sameSiteValue as 'lax' | 'none',
    path: '/'
  });
  res.json({ success: true, message: 'Déconnexion réussie' });
});

// Route: Vérifier l'authentification
router.get('/check', async (req: Request, res: Response) => {
  try {
    const token = getTokenFromRequest(req);
    if (!token) {
      return res.json({ authenticated: false });
    }

    try {
      const decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;
      const userId = decoded.userId as string;

      // Si c'est un invité
      if (userId === 'guest') {
        const demoRole = await findDemoRole();
        if (!demoRole) {
          return res.json({ authenticated: false });
        }

        return res.json({
          authenticated: true,
          user: {
            id: 'guest',
            username: 'Démo',
            roleId: demoRole.id,
            role: {
              id: demoRole.id,
              name: demoRole.name,
              displayName: demoRole.displayName,
              color: demoRole.color || '#6366F1',
              icon: demoRole.icon,
              priority: demoRole.priority || 0,
              permissions: Array.isArray(demoRole.permissions) ? demoRole.permissions.map((p: { resource: string; action: string; targetId: string | null }) => ({
                resource: p.resource,
                action: p.action,
                targetId: p.targetId
              })) : []
            }
          },
          expiresAt: decoded.exp ? decoded.exp * 1000 : null
        });
      }

      // Charger l'utilisateur depuis la DB avec son rôle et ses permissions
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          roleId: true,
          status: true,
          avatar: true,
          createdAt: true,
          role: {
            select: {
              id: true,
              name: true,
              displayName: true,
              color: true,
              icon: true,
              priority: true,
              permissions: {
                select: {
                  resource: true,
                  action: true,
                  targetId: true
                }
              }
            }
          }
        }
      });

      if (!user || user.status !== 'active') {
        return res.json({ authenticated: false });
      }

      const roleData = user.role ? {
        id: user.role.id,
        name: user.role.name || '',
        displayName: user.role.displayName || '',
        color: user.role.color || '#6366F1',
        icon: user.role.icon,
        priority: user.role.priority || 0,
        permissions: Array.isArray(user.role.permissions) ? user.role.permissions.map((p: { resource: string; action: string; targetId: string | null }) => ({
          resource: p.resource,
          action: p.action,
          targetId: p.targetId
        })) : []
      } : null;

      return res.json({
        authenticated: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          roleId: user.roleId,
          role: roleData,
          avatar: user.avatar,
          createdAt: user.createdAt
        },
        expiresAt: decoded.exp ? decoded.exp * 1000 : null
      });
    } catch (err) {
      return res.json({ authenticated: false });
    }
  } catch (error) {
    console.error('Erreur check auth:', error);
    return res.json({ authenticated: false });
  }
});

export default router;
