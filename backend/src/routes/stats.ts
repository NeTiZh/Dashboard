import { Router, Request, Response } from 'express';
import { isAuth, checkPermission, checkPermissionAny } from '../middleware/auth';
import prisma from '../services/db';
import { getClientIp } from '../utils/getClientIp';

const router = Router();

// Type assertion pour accéder au modèle Visit (le client Prisma devrait le reconnaître après régénération)
const visitModel = (prisma as any).visit;

// Middleware d'authentification pour toutes les routes
router.use(isAuth);

// Route: Enregistrer une visite (appelée depuis le frontend) - accessible à tous les utilisateurs authentifiés
router.post('/track', async (req: Request, res: Response) => {
  try {
    const { path } = req.body;
    
    if (!path || typeof path !== 'string') {
      return res.json({ success: false, error: 'Path requis' });
    }

    // Récupérer l'utilisateur depuis la requête (déjà authentifié par isAuth)
    const userId = req.user?.id === 'guest' ? null : req.user?.id || null;
    
    const ip = getClientIp(req) || 'unknown';
    const userAgent = req.headers['user-agent'] || null;

    // Enregistrer la visite de manière asynchrone
    visitModel.create({
      data: {
        userId: userId || undefined,
        ip: typeof ip === 'string' ? ip : 'unknown',
        userAgent,
        path
      }
    }).catch((err: any) => {
      console.error('Erreur tracking visite API:', err);
    });

    res.json({ success: true });
  } catch (error: any) {
    // Ne pas retourner d'erreur pour ne pas bloquer le frontend
    res.json({ success: false });
  }
});

// Toutes les autres routes nécessitent admin:access OU monitoring:view (pour les modérateurs avec "Voir le monitoring")
router.use(checkPermissionAny([['admin', 'access'], ['monitoring', 'view']]));

// Route: Obtenir les statistiques générales
router.get('/', async (req: Request, res: Response) => {
  try {
    const now = new Date();
    // Utiliser UTC pour éviter les problèmes de fuseau horaire
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const weekAgo = new Date(today);
    weekAgo.setUTCDate(weekAgo.getUTCDate() - 7);
    const monthAgo = new Date(today);
    monthAgo.setUTCMonth(monthAgo.getUTCMonth() - 1);

    // Statistiques des visites
    const [
      totalVisits,
      todayVisits,
      weekVisits,
      monthVisits,
      uniqueVisitorsToday,
      uniqueVisitorsWeek,
      uniqueVisitorsMonth,
      totalUniqueVisitors,
      visitsByDay,
      visitsByPath,
      userRegistrationsToday,
      userRegistrationsWeek,
      userRegistrationsMonth,
      totalUsers,
      activeUsers,
      pendingUsers
    ] = await Promise.all([
      // Total des visites
      visitModel.count(),
      
      // Visites aujourd'hui
      visitModel.count({
        where: { createdAt: { gte: today } }
      }),
      
      // Visites cette semaine
      visitModel.count({
        where: { createdAt: { gte: weekAgo } }
      }),
      
      // Visites ce mois
      visitModel.count({
        where: { createdAt: { gte: monthAgo } }
      }),
      
      // Visiteurs uniques aujourd'hui (utilisateurs authentifiés + IPs uniques pour les non-authentifiés)
      (async () => {
        const [uniqueUsers, uniqueIPs] = await Promise.all([
          // Utilisateurs authentifiés uniques
          visitModel.groupBy({
            by: ['userId'],
            where: { 
              createdAt: { gte: today },
              userId: { not: null }
            },
            _count: true
          }),
          // IPs uniques pour les visites sans utilisateur
          visitModel.groupBy({
            by: ['ip'],
            where: { 
              createdAt: { gte: today },
              userId: null
            },
            _count: true
          })
        ]);
        return uniqueUsers.length + uniqueIPs.length;
      })(),
      
      // Visiteurs uniques cette semaine
      (async () => {
        const [uniqueUsers, uniqueIPs] = await Promise.all([
          visitModel.groupBy({
            by: ['userId'],
            where: { 
              createdAt: { gte: weekAgo },
              userId: { not: null }
            },
            _count: true
          }),
          visitModel.groupBy({
            by: ['ip'],
            where: { 
              createdAt: { gte: weekAgo },
              userId: null
            },
            _count: true
          })
        ]);
        return uniqueUsers.length + uniqueIPs.length;
      })(),
      
      // Visiteurs uniques ce mois
      (async () => {
        const [uniqueUsers, uniqueIPs] = await Promise.all([
          visitModel.groupBy({
            by: ['userId'],
            where: { 
              createdAt: { gte: monthAgo },
              userId: { not: null }
            },
            _count: true
          }),
          visitModel.groupBy({
            by: ['ip'],
            where: { 
              createdAt: { gte: monthAgo },
              userId: null
            },
            _count: true
          })
        ]);
        return uniqueUsers.length + uniqueIPs.length;
      })(),
      
      // Total visiteurs uniques
      (async () => {
        const [uniqueUsers, uniqueIPs] = await Promise.all([
          visitModel.groupBy({
            by: ['userId'],
            where: { userId: { not: null } },
            _count: true
          }),
          visitModel.groupBy({
            by: ['ip'],
            where: { userId: null },
            _count: true
          })
        ]);
        return uniqueUsers.length + uniqueIPs.length;
      })(),
      
      // Visites par jour (7 derniers jours)
      (async () => {
        const days = [];
        // Les 7 derniers jours incluant aujourd'hui (du jour -6 à aujourd'hui)
        for (let i = 6; i >= 0; i--) {
          // Créer une nouvelle date à partir de today pour éviter les mutations
          const date = new Date(Date.UTC(
            today.getUTCFullYear(),
            today.getUTCMonth(),
            today.getUTCDate() - i,
            0, 0, 0, 0
          ));
          const nextDate = new Date(Date.UTC(
            date.getUTCFullYear(),
            date.getUTCMonth(),
            date.getUTCDate() + 1,
            0, 0, 0, 0
          ));
          
          const count = await visitModel.count({
            where: {
              createdAt: {
                gte: date,
                lt: nextDate
              }
            }
          });
          
          days.push({
            date: date.toISOString().split('T')[0],
            count
          });
        }
        return days;
      })(),
      
      // Visites par chemin (top 10)
      visitModel.groupBy({
        by: ['path'],
        _count: true
      }).then((result: any[]) => result
        .map((r: any) => ({
          path: r.path,
          count: r._count
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10)
      ),
      
      // Comptes créés aujourd'hui
      prisma.user.count({
        where: { createdAt: { gte: today } }
      }),
      
      // Comptes créés cette semaine
      prisma.user.count({
        where: { createdAt: { gte: weekAgo } }
      }),
      
      // Comptes créés ce mois
      prisma.user.count({
        where: { createdAt: { gte: monthAgo } }
      }),
      
      // Total utilisateurs
      prisma.user.count(),
      
      // Utilisateurs actifs
      prisma.user.count({
        where: { status: 'active' }
      }),
      
      // Utilisateurs en attente
      prisma.user.count({
        where: { status: 'pending' }
      })
    ]);

    // Visiteurs uniques par utilisateur (top 10)
    const topUsers = await visitModel.groupBy({
      by: ['userId'],
      where: { userId: { not: null } },
      _count: true,
      orderBy: { _count: { userId: 'desc' } },
      take: 10
    }) as any[];

    const topUsersWithDetails = await Promise.all(
      topUsers.map(async (item: any) => {
        if (!item.userId) return null;
        const user = await prisma.user.findUnique({
          where: { id: item.userId },
          select: { id: true, username: true, email: true }
        });
        return user ? {
          user,
          visits: item._count
        } : null;
      })
    );

    // Trier à nouveau après récupération des détails pour garantir l'ordre
    const sortedTopUsers = topUsersWithDetails
      .filter(Boolean)
      .sort((a: any, b: any) => b.visits - a.visits);

    res.json({
      success: true,
      stats: {
        visits: {
          total: totalVisits,
          today: todayVisits,
          week: weekVisits,
          month: monthVisits,
          byDay: visitsByDay,
          byPath: visitsByPath
        },
        visitors: {
          uniqueToday: uniqueVisitorsToday,
          uniqueWeek: uniqueVisitorsWeek,
          uniqueMonth: uniqueVisitorsMonth,
          totalUnique: totalUniqueVisitors,
          topUsers: sortedTopUsers
        },
        users: {
          total: totalUsers,
          active: activeUsers,
          pending: pendingUsers,
          registrationsToday: userRegistrationsToday,
          registrationsWeek: userRegistrationsWeek,
          registrationsMonth: userRegistrationsMonth
        }
      }
    });
  } catch (error: any) {
    console.error('Erreur stats:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;

