import { Router, Request, Response } from 'express';
import { isAuth, checkPermission } from '../middleware/auth';
import { auditService } from '../services/auditService';

const router = Router();

// Toutes les routes nécessitent authentification et permission audit:view
// Le middleware checkPermission vérifie d'abord *:* puis audit:view
router.use(isAuth);
router.use(checkPermission('audit', 'view'));

// GET /api/audit - Récupérer les logs avec filtres
router.get('/', async (req: Request, res: Response) => {
  try {
    const {
      userId,
      action,
      resource,
      search,
      startDate,
      endDate,
      limit,
      offset
    } = req.query;

    const limitNum = limit && typeof limit === 'string' ? parseInt(limit) : 50;
    const offsetNum = offset && typeof offset === 'string' ? parseInt(offset) : 0;

    const filters: any = {
      limit: Math.min(limitNum, 100), // Max 100 par page
      offset: offsetNum
    };

    if (userId && typeof userId === 'string') filters.userId = userId;
    if (action && typeof action === 'string') filters.action = action;
    if (resource && typeof resource === 'string') filters.resource = resource;
    if (search && typeof search === 'string') filters.search = search;
    if (startDate && typeof startDate === 'string') filters.startDate = new Date(startDate);
    if (endDate && typeof endDate === 'string') filters.endDate = new Date(endDate);

    const result = await auditService.getLogs(filters);

    return res.json({
      success: true,
      logs: result.logs,
      total: result.total,
      limit: filters.limit,
      offset: filters.offset
    });
  } catch (error: any) {
    console.error('Erreur récupération logs audit:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/audit/stats - Statistiques des logs
router.get('/stats', async (req: Request, res: Response) => {
  try {
    // TODO: Implémenter les statistiques (actions les plus fréquentes, etc.)
    return res.json({ success: true, stats: {} });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

export default router;

