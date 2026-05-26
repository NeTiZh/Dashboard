import { Request, Response, NextFunction } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { config } from '../config';
import prisma from '../services/db';
import { DEMO_SESSION_USER_ID, isMutatingHttpMethod } from '../utils/demoSession';

const DEMO_ROLE_NAMES = ['demo', 'guest'];

const isReadOnlyAction = (action: string): boolean => {
  return action.startsWith('view') || action === 'access';
};

const getDemoRoleId = async (): Promise<string | null> => {
  const role = await prisma.role.findFirst({
    where: { name: { in: DEMO_ROLE_NAMES } },
    select: { id: true },
    orderBy: { priority: 'desc' }
  });
  return role?.id || null;
};

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        username?: string;
        email?: string;
        roleId: string | null;
        status?: string;
        createdAt?: Date;
      };
    }
  }
}

const parseCookie = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(';');
  for (const cookie of cookies) {
    const separatorIndex = cookie.indexOf('=');
    if (separatorIndex === -1) continue;
    const key = cookie.slice(0, separatorIndex).trim();
    if (key === name) {
      return decodeURIComponent(cookie.slice(separatorIndex + 1).trim());
    }
  }
  return null;
};

export const getTokenFromRequest = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return parseCookie(req.headers.cookie, config.jwt.cookieName);
};

// Middleware: Vérifier l'authentification
export const isAuth = async (req: Request, res: Response, next: NextFunction) => {
  // Routes publiques qui n'ont pas besoin d'auth
  // Vérifier à la fois le chemin complet (originalUrl) et le chemin relatif (path)
  const publicRouteNames = ['/check', '/guest', '/register', '/login'];
  const fullPath = req.originalUrl || req.path;
  const isPublicRoute = publicRouteNames.some(routeName => {
    // Vérifier si le path ou originalUrl contient le nom de la route publique
    // req.path sera juste "/register" quand monté avec app.use('/api/auth', authRoutes)
    // req.originalUrl sera "/api/auth/register"
    return req.path === routeName || 
           req.path.endsWith(routeName) ||
           fullPath.includes('/api/auth' + routeName) ||
           fullPath.endsWith(routeName);
  });
  
  // Si c'est une route publique, on laisse passer sans vérifier le token
  if (isPublicRoute) {
    return next();
  }
  
  const token = getTokenFromRequest(req);
  
  // Pour les routes non publiques, un token est requis
  if (!token) {
    return res.status(401).json({ error: 'Non authentifié' });
  }

  try {
    const decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;
    const userId = decoded.userId as string;

    // Si c'est un invité
    if (userId === DEMO_SESSION_USER_ID) {
      const demoRoleId = await getDemoRoleId();
      if (!demoRoleId) {
        return res.status(401).json({ error: 'Rôle Démo introuvable' });
      }
      req.user = { id: DEMO_SESSION_USER_ID, roleId: demoRoleId };
      return next();
    }

    // Charger l'utilisateur depuis la DB avec son rôle
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { 
        id: true, 
        username: true, 
        email: true, 
        roleId: true, 
        status: true, 
        createdAt: true,
        role: {
          select: {
            id: true,
            name: true,
            displayName: true,
            priority: true
          }
        }
      }
    });

    if (!user || user.status !== 'active') {
      // Clear cookie if user is not found or not active
      const isProduction = config.nodeEnv === 'production';
      const origin = req.headers.origin || '';
      const isLocalhost = origin.includes('localhost') || origin.includes('127.0.0.1');
      
      // Détecter si on est en HTTPS ou HTTP
      const protocol = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
      const isHttps = protocol === 'https' || origin.startsWith('https://');
      
      const useSecure = isHttps && !isLocalhost;
      const sameSiteValue = (isHttps && !isLocalhost) ? 'none' : 'lax';
      
      res.clearCookie(config.jwt.cookieName, {
        httpOnly: true,
        secure: useSecure,
        sameSite: sameSiteValue as 'lax' | 'none',
        path: '/',
      });
      return res.status(401).json({ error: 'Compte non valide ou non actif' });
    }

    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      roleId: user.roleId,
      status: user.status,
      createdAt: user.createdAt
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Token invalide' });
  }
};

// Middleware: Vérifier les permissions (basé sur les rôles et permissions granulaires)
export const checkPermission = (resource: string, action: string, targetId?: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié' });
    }

    // Session Démo : lecture seule forcée, même si un rôle est mal configuré
    if (req.user.id === DEMO_SESSION_USER_ID && !isReadOnlyAction(action)) {
      return res.status(403).json({ error: 'Mode Démo: action en lecture seule uniquement' });
    }

    if (!req.user.roleId) {
      // Si pas de rôle, refuser l'accès (les utilisateurs doivent avoir un rôle)
      return res.status(403).json({ error: 'Aucun rôle assigné. Accès refusé.' });
    }

    const { permissionService } = await import('../services/permissionService');
    const hasPermission = await permissionService.hasPermission(
      req.user.roleId,
      resource,
      action,
      targetId
    );

    if (!hasPermission) {
      return res.status(403).json({ error: 'Permissions insuffisantes' });
    }

    return next();
  };
};

/** Vérifie si l'utilisateur a au moins une des permissions (resource, action) */
export const checkPermissionAny = (perms: Array<[string, string]>) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié' });
    }

    // Session démo : aucune écriture (admin:access ne doit pas autoriser POST/PUT/PATCH/DELETE)
    if (req.user.id === DEMO_SESSION_USER_ID && isMutatingHttpMethod(req.method)) {
      return res.status(403).json({ error: 'Mode Démo: action en lecture seule uniquement' });
    }

    if (!req.user.roleId) {
      return res.status(403).json({ error: 'Aucun rôle assigné. Accès refusé.' });
    }
    const { permissionService } = await import('../services/permissionService');
    for (const [resource, action] of perms) {
      if (req.user.id === DEMO_SESSION_USER_ID && !isReadOnlyAction(action)) {
        continue;
      }
      const ok = await permissionService.hasPermission(req.user.roleId, resource, action);
      if (ok) return next();
    }
    return res.status(403).json({ error: 'Permissions insuffisantes' });
  };
};

