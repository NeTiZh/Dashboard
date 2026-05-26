import prisma from './db';
import { Request } from 'express';
import { getClientIp } from '../utils/getClientIp';

export interface AuditLogData {
  userId: string;
  action: string;
  resource: string;
  targetId?: string | null;
  details?: Record<string, any> | null;
  ip?: string | null;
  userAgent?: string | null;
  success?: boolean;
  error?: string | null;
}

/**
 * Masque un email pour la sécurité
 */
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const maskedLocal = local.substring(0, 3) + '***';
  const maskedDomain = domain.substring(0, 2) + '***';
  return `${maskedLocal}@${maskedDomain}`;
}

/**
 * Nettoie les détails pour ne pas logger de données sensibles
 */
function sanitizeDetails(details: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!details) return null;

  const sanitized: Record<string, any> = {};

  for (const [key, value] of Object.entries(details)) {
    // Ne pas logger les mots de passe
    if (key.toLowerCase().includes('password') || key.toLowerCase().includes('pwd')) {
      continue;
    }

    // Masquer les emails
    if (key.toLowerCase().includes('email') && typeof value === 'string' && value.includes('@')) {
      sanitized[key] = maskEmail(value);
      continue;
    }

    // Ne pas logger les tokens, secrets, clés API
    if (key.toLowerCase().includes('token') || 
        key.toLowerCase().includes('secret') || 
        key.toLowerCase().includes('apikey') ||
        key.toLowerCase().includes('key')) {
      continue;
    }

    // Pour les commandes, ne logger que le type, pas la commande exacte
    if (key === 'command' && typeof value === 'string') {
      // Déterminer le type de commande
      const commandType = value.split(' ')[0].toLowerCase();
      sanitized['commandType'] = commandType;
      sanitized['description'] = `Exécution d'une commande ${commandType}`;
      continue;
    }

    // Pour les broadcasts, logger uniquement la longueur
    if (key === 'message' && typeof value === 'string') {
      sanitized['messageLength'] = value.length;
      sanitized['description'] = 'Envoi d\'un message broadcast';
      continue;
    }

    // Copier les autres valeurs
    sanitized[key] = value;
  }

  return sanitized;
}

export class AuditService {
  /**
   * Logger une action dans l'audit log
   */
  async logAction(data: AuditLogData): Promise<void> {
    try {
      // Sanitizer les détails pour éviter les données sensibles
      const sanitizedDetails = sanitizeDetails(data.details);

      await (prisma as any).auditLog.create({
        data: {
          userId: data.userId,
          action: data.action,
          resource: data.resource,
          targetId: data.targetId || null,
          details: sanitizedDetails ? JSON.stringify(sanitizedDetails) : null,
          ip: data.ip || null,
          userAgent: data.userAgent || null,
          success: data.success !== false,
          error: data.error || null
        }
      });
    } catch (error) {
      // Ne pas faire échouer l'action principale si le log échoue
      console.error('[AUDIT] Erreur lors de l\'enregistrement du log:', error);
    }
  }

  /**
   * Logger une action depuis une requête Express
   */
  async logFromRequest(
    req: Request,
    action: string,
    resource: string,
    targetId?: string | null,
    details?: Record<string, any> | null,
    success: boolean = true,
    error?: string | null
  ): Promise<void> {
    if (!req.user || req.user.id === 'guest') {
      return; // Ne pas logger les actions des invités
    }

    const ip = getClientIp(req);
    const userAgent = req.headers['user-agent'] || null;

    await this.logAction({
      userId: req.user.id,
      action,
      resource,
      targetId,
      details,
      ip: typeof ip === 'string' ? ip : null,
      userAgent,
      success,
      error
    });
  }

  /**
   * Récupérer les logs avec filtres
   */
  async getLogs(filters: {
    userId?: string;
    action?: string;
    resource?: string;
    startDate?: Date;
    endDate?: Date;
    search?: string;
    limit?: number;
    offset?: number;
  }) {
    const where: any = {};

    if (filters.userId) {
      where.userId = filters.userId;
    }

    if (filters.action) {
      where.action = filters.action;
    }

    if (filters.resource) {
      where.resource = filters.resource;
    }

    // Recherche textuelle (action, resource, targetId, details)
    // Pour MongoDB avec Prisma, on utilise contains (case-sensitive) ou $queryRaw pour case-insensitive
    if (filters.search) {
      const searchTerm = filters.search;
      where.OR = [
        { action: { contains: searchTerm } },
        { resource: { contains: searchTerm } },
        { targetId: { contains: searchTerm } },
        { details: { contains: searchTerm } }
      ];
    }

    if (filters.startDate || filters.endDate) {
      where.createdAt = {};
      if (filters.startDate) {
        where.createdAt.gte = filters.startDate;
      }
      if (filters.endDate) {
        where.createdAt.lte = filters.endDate;
      }
    }

    const [logs, total] = await Promise.all([
      (prisma as any).auditLog.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              username: true,
              email: true,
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
          }
        },
        orderBy: { createdAt: 'desc' },
        take: filters.limit || 50,
        skip: filters.offset || 0
      }),
      (prisma as any).auditLog.count({ where })
    ]);

    return {
      logs: logs.map((log: any) => ({
        ...log,
        details: log.details ? JSON.parse(log.details) : null
      })),
      total
    };
  }
}

export const auditService = new AuditService();

