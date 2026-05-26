import { Router, Request, Response } from 'express';
import { isAuth, checkPermission } from '../middleware/auth';
import prisma from '../services/db';
import { auditService } from '../services/auditService';
import { isDemoSession } from '../utils/demoSession';

const router = Router();

// GET /api/alerts - Lister les alertes
router.get('/', isAuth, checkPermission('alert', 'view'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { resolved, type, severity, limit, offset } = req.query;

    const where: any = {};
    
    if (resolved !== undefined) {
      where.resolved = resolved === 'true' || (typeof resolved === 'boolean' && resolved === true);
    }
    
    if (type && typeof type === 'string') {
      where.type = type;
    }
    
    if (severity && typeof severity === 'string') {
      where.severity = severity;
    }

    const limitNum = limit && typeof limit === 'string' ? parseInt(limit) : 50;
    const offsetNum = offset && typeof offset === 'string' ? parseInt(offset) : 0;

    const [alerts, total] = await Promise.all([
      (prisma as any).alert.findMany({
        where,
        include: {
          resolvedByUser: {
            select: {
              id: true,
              username: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: limitNum,
        skip: offsetNum
      }),
      (prisma as any).alert.count({ where })
    ]);

    const alertIds = alerts.map((a: any) => a.id);
    let readAlertIds = new Set<string>();
    let readCount = 0;

    if (!isDemoSession(req.user.id) && alertIds.length > 0) {
      const readAlerts = await (prisma as any).alertRead.findMany({
        where: {
          alertId: { in: alertIds },
          userId: req.user.id
        }
      });
      readCount = readAlerts.length;
      readAlertIds = new Set(readAlerts.map((r: any) => r.alertId));
    }

    const alertsWithReadStatus = alerts.map((alert: any) => ({
      ...alert,
      read: readAlertIds.has(alert.id)
    }));

    return res.json({
      success: true,
      alerts: alertsWithReadStatus,
      total,
      unread: isDemoSession(req.user.id) ? total : total - readCount
    });
  } catch (error: any) {
    console.error('Erreur liste alertes:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/alerts/stats - Statistiques des alertes
router.get('/stats', isAuth, checkPermission('alert', 'view'), async (req: Request, res: Response) => {
  try {
    const [total, unresolved, critical, warning, info] = await Promise.all([
      (prisma as any).alert.count(),
      (prisma as any).alert.count({ where: { resolved: false } }),
      (prisma as any).alert.count({ where: { resolved: false, severity: 'critical' } }),
      (prisma as any).alert.count({ where: { resolved: false, severity: 'warning' } }),
      (prisma as any).alert.count({ where: { resolved: false, severity: 'info' } })
    ]);

    return res.json({
      success: true,
      stats: {
        total,
        unresolved,
        critical,
        warning,
        info
      }
    });
  } catch (error: any) {
    console.error('Erreur stats alertes:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/alerts/unread-count - Nombre d'alertes non lues
router.get('/unread-count', isAuth, checkPermission('alert', 'view'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const totalUnresolved = await (prisma as any).alert.count({
      where: { resolved: false }
    });

    let readAlerts = 0;
    if (!isDemoSession(req.user.id)) {
      readAlerts = await (prisma as any).alertRead.count({
        where: {
          userId: req.user.id,
          alert: {
            resolved: false
          }
        }
      });
    }

    const unreadCount = totalUnresolved - readAlerts;

    return res.json({
      success: true,
      count: Math.max(0, unreadCount)
    });
  } catch (error: any) {
    console.error('Erreur count alertes non lues:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/alerts/:id/read - Marquer une alerte comme lue
router.post('/:id/read', isAuth, checkPermission('alert', 'view'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    const alert = await (prisma as any).alert.findUnique({
      where: { id }
    });

    if (!alert) {
      return res.status(404).json({ success: false, error: 'Alerte non trouvée' });
    }

    if (isDemoSession(req.user.id)) {
      return res.json({ success: true });
    }

    // Créer ou mettre à jour AlertRead
    await (prisma as any).alertRead.upsert({
      where: {
        alertId_userId: {
          alertId: id,
          userId: req.user.id
        }
      },
      create: {
        alertId: id,
        userId: req.user.id
      },
      update: {
        readAt: new Date()
      }
    });

    return res.json({ success: true });
  } catch (error: any) {
    console.error('Erreur marquer alerte comme lue:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/alerts/:id/resolve - Résoudre une alerte
router.post('/:id/resolve', isAuth, checkPermission('alert', 'resolve'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    const alert = await (prisma as any).alert.findUnique({
      where: { id }
    });

    if (!alert) {
      return res.status(404).json({ success: false, error: 'Alerte non trouvée' });
    }

    if (alert.resolved) {
      return res.json({ success: true, message: 'Alerte déjà résolue' });
    }

    const updatedAlert = await (prisma as any).alert.update({
      where: { id },
      data: {
        resolved: true,
        resolvedAt: new Date(),
        resolvedBy: req.user.id
      },
      include: {
        resolvedByUser: {
          select: {
            id: true,
            username: true
          }
        }
      }
    });

    // Logger la résolution
    await auditService.logFromRequest(
      req,
      'alert:resolve',
      'alert',
      id,
      {
        description: 'Résolution d\'une alerte',
        alertId: id,
        alertType: alert.type,
        alertSeverity: alert.severity,
        alertMessage: alert.message
      },
      true
    );

    return res.json({ success: true, alert: updatedAlert });
  } catch (error: any) {
    console.error('Erreur résolution alerte:', error);
    const { id: alertId } = req.params;
    await auditService.logFromRequest(req, 'alert:resolve', 'alert', alertId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/alerts/thresholds - Récupérer les seuils d'alerte
router.get('/thresholds', isAuth, checkPermission('alert', 'configure'), async (req: Request, res: Response) => {
  try {
    const thresholds = await (prisma as any).alertThreshold.findMany({
      orderBy: [
        { type: 'asc' },
        { metric: 'asc' }
      ]
    });

    return res.json({ success: true, thresholds });
  } catch (error: any) {
    console.error('Erreur récupération seuils:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// PUT /api/alerts/thresholds/:id - Mettre à jour un seuil
router.put('/thresholds/:id', isAuth, checkPermission('alert', 'configure'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { warning, critical, duration, enabled } = req.body;

    const threshold = await (prisma as any).alertThreshold.findUnique({
      where: { id }
    });

    if (!threshold) {
      return res.status(404).json({ success: false, error: 'Seuil non trouvé' });
    }

    const updatedThreshold = await (prisma as any).alertThreshold.update({
      where: { id },
      data: {
        warning: warning !== undefined ? (typeof warning === 'string' ? parseFloat(warning) : Number(warning)) : threshold.warning,
        critical: critical !== undefined ? (typeof critical === 'string' ? parseFloat(critical) : Number(critical)) : threshold.critical,
        duration: duration !== undefined ? (typeof duration === 'string' ? parseInt(duration) : Number(duration)) : threshold.duration,
        enabled: enabled !== undefined ? enabled : threshold.enabled
      }
    });

    // Logger la modification
    await auditService.logFromRequest(
      req,
      'alert:configure',
      'alert_threshold',
      id,
      {
        description: 'Modification d\'un seuil d\'alerte',
        thresholdId: id,
        type: threshold.type,
        metric: threshold.metric,
        oldValues: {
          warning: threshold.warning,
          critical: threshold.critical,
          duration: threshold.duration,
          enabled: threshold.enabled
        },
        newValues: {
          warning: updatedThreshold.warning,
          critical: updatedThreshold.critical,
          duration: updatedThreshold.duration,
          enabled: updatedThreshold.enabled
        }
      },
      true
    );

    return res.json({ success: true, threshold: updatedThreshold });
  } catch (error: any) {
    console.error('Erreur mise à jour seuil:', error);
    const { id: thresholdId } = req.params;
    await auditService.logFromRequest(req, 'alert:configure', 'alert_threshold', thresholdId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// DELETE /api/alerts/:id - Supprimer une alerte
router.delete('/:id', isAuth, checkPermission('alert', 'delete'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    const alert = await (prisma as any).alert.findUnique({
      where: { id }
    });

    if (!alert) {
      return res.status(404).json({ success: false, error: 'Alerte non trouvée' });
    }

    // Supprimer l'alerte (les AlertRead seront supprimés automatiquement grâce à onDelete: Cascade)
    await (prisma as any).alert.delete({
      where: { id }
    });

    // Logger la suppression
    await auditService.logFromRequest(
      req,
      'alert:delete',
      'alert',
      id,
      {
        description: 'Suppression d\'une alerte',
        alertId: id,
        alertType: alert.type,
        alertSeverity: alert.severity,
        alertMessage: alert.message,
        wasResolved: alert.resolved
      },
      true
    );

    return res.json({ success: true, message: 'Alerte supprimée avec succès' });
  } catch (error: any) {
    console.error('Erreur suppression alerte:', error);
    const { id: alertId } = req.params;
    await auditService.logFromRequest(req, 'alert:delete', 'alert', alertId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

export default router;

