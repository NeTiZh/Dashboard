import prisma from '../services/db';
import { permissionService } from '../services/permissionService';

export const DEMO_SESSION_USER_ID = 'guest';

export function isDemoSession(userId: string): boolean {
  return userId === DEMO_SESSION_USER_ID;
}

export function isMutatingHttpMethod(method: string): boolean {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase());
}

type SessionUser = { id: string; roleId: string | null };

/**
 * Résout le rôle effectif (utilisateur DB ou session démo via roleId).
 */
export async function resolveActorRole(user: SessionUser) {
  if (!user.roleId) {
    return null;
  }

  return prisma.role.findUnique({
    where: { id: user.roleId },
    include: { permissions: true }
  });
}

/**
 * Utilisateur + rôle pour les routes qui filtrent par priorité.
 */
export async function getRequestUserWithRole(user: SessionUser) {
  if (isDemoSession(user.id)) {
    const role = await resolveActorRole(user);
    if (!role) {
      return null;
    }
    return { id: user.id, roleId: user.roleId, role };
  }

  return prisma.user.findUnique({
    where: { id: user.id },
    include: { role: { include: { permissions: true } } }
  });
}

export async function sessionHasPermission(
  user: SessionUser,
  resource: string,
  action: string,
  targetId?: string
): Promise<boolean> {
  if (isDemoSession(user.id)) {
    if (!user.roleId) {
      return false;
    }
    return permissionService.hasPermission(user.roleId, resource, action, targetId);
  }

  return permissionService.userHasPermission(user.id, resource, action, targetId);
}
