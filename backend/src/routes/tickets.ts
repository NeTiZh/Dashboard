import { Router, Request, Response } from 'express';
import { isAuth, checkPermission } from '../middleware/auth';
import { permissionService } from '../services/permissionService';
import prisma from '../services/db';
import { auditService } from '../services/auditService';
import { isDemoSession, sessionHasPermission } from '../utils/demoSession';

const router = Router();

// POST /api/tickets - Créer un ticket
router.post('/', isAuth, checkPermission('ticket', 'create'), async (req: Request, res: Response) => {
  try {
    if (!req.user || req.user.id === 'guest') {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { title, description, category } = req.body;

    if (!title || !description) {
      return res.status(400).json({ success: false, error: 'Titre et description requis' });
    }

    if (title.length < 3) {
      return res.status(400).json({ success: false, error: 'Le titre doit contenir au moins 3 caractères' });
    }

    if (description.length < 10) {
      return res.status(400).json({ success: false, error: 'La description doit contenir au moins 10 caractères' });
    }

    // Valider la catégorie
    const validCategories = ['bug', 'question', 'autre'];
    const ticketCategory = category && validCategories.includes(category) ? category : 'autre';

    // Vérifier qu'il n'y a pas déjà un ticket actif (open ou in_progress)
    // Les tickets closed permettent la création d'un nouveau ticket
    const activeTicket = await prisma.ticket.findFirst({
      where: {
        createdBy: req.user.id,
        status: {
          in: ['open', 'in_progress']
        }
      }
    });

    if (activeTicket) {
      return res.status(400).json({
        success: false,
        error: 'Vous avez déjà un ticket actif. Le ticket doit être fermer avant d\'en créer un nouveau.'
      });
    }

    // Créer le ticket
    const ticketData: any = {
      title,
      description,
      category: ticketCategory,
      createdBy: req.user.id,
      status: 'open'
    };
    
    const ticket = await prisma.ticket.create({
      data: ticketData,
      include: {
        messages: {
          orderBy: { createdAt: 'asc' }
        },
        user: {
          select: {
            id: true,
            username: true
          }
        }
      }
    });

    // Logger la création du ticket
    await auditService.logFromRequest(
      req,
      'ticket:create',
      'ticket',
      ticket.id,
      {
        description: 'Création d\'un ticket',
        ticketId: ticket.id,
        title: ticket.title,
        category: ticket.category
      },
      true
    );

    return res.status(201).json({ success: true, ticket });
  } catch (error: any) {
    console.error('Erreur création ticket:', error);
    await auditService.logFromRequest(req, 'ticket:create', 'ticket', null, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/tickets - Lister les tickets de l'utilisateur (permission 2+)
// Retourne toujours uniquement les tickets créés par l'utilisateur connecté
router.get('/', isAuth, checkPermission('ticket', 'view_own'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    // Session démo : id non-ObjectId — liste vide ou tous les tickets si view_all
    if (isDemoSession(req.user.id)) {
      const canViewAll = await sessionHasPermission(req.user, 'ticket', 'view_all');
      if (!canViewAll) {
        return res.json({ success: true, tickets: [] });
      }
      const tickets = await prisma.ticket.findMany({
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            include: {
              author: {
                select: {
                  id: true,
                  username: true,
                  roleId: true,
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
                } as any
              }
            }
          },
          user: {
            select: {
              id: true,
              username: true
            }
          }
        },
        orderBy: { updatedAt: 'desc' }
      });
      return res.json({ success: true, tickets });
    }

    // Toujours retourner uniquement les tickets de l'utilisateur connecté
    const tickets = await prisma.ticket.findMany({
      where: { createdBy: req.user.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 1,
          include: {
            author: {
              select: {
                id: true,
                username: true,
                roleId: true,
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
              } as any
            }
          }
        },
        user: {
          select: {
            id: true,
            username: true
          }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    return res.json({ success: true, tickets });
  } catch (error: any) {
    console.error('Erreur liste tickets:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/tickets/all - Lister tous les tickets (modérateur+)
// Utilisé uniquement dans le panel Admin pour voir tous les tickets
router.get('/all', isAuth, checkPermission('ticket', 'view_all'), async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    // Retourner tous les tickets pour les modérateurs et administrateurs
    const tickets = await prisma.ticket.findMany({
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 1, // Prendre le dernier message pour l'aperçu
          include: {
            author: {
              select: {
                id: true,
                username: true,
                roleId: true,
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
              } as any
            }
          }
        },
        user: {
          select: {
            id: true,
            username: true
          }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    return res.json({ success: true, tickets });
  } catch (error: any) {
    console.error('Erreur liste tous les tickets:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id - Détails d'un ticket (permission 2+)
router.get('/:id', isAuth, async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;

    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: {
              select: {
                id: true,
                username: true,
                roleId: true,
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
              } as any
            }
          }
        },
        user: {
          select: {
            id: true,
            username: true
          }
        }
      }
    });

    if (!ticket) {
      return res.status(404).json({ success: false, error: 'Ticket non trouvé' });
    }

    const canViewAll = await sessionHasPermission(req.user, 'ticket', 'view_all');
    const canViewOwn = !isDemoSession(req.user.id) && ticket.createdBy === req.user.id;
    if (!canViewAll && !canViewOwn) {
      return res.status(403).json({ success: false, error: 'Accès refusé' });
    }

    return res.json({ success: true, ticket });
  } catch (error: any) {
    console.error('Erreur détails ticket:', error);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/messages - Ajouter un message à un ticket
router.post('/:id/messages', isAuth, checkPermission('ticket', 'reply'), async (req: Request, res: Response) => {
  try {
    if (!req.user || req.user.id === 'guest') {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const { id } = req.params;
    const { content } = req.body;

    if (!content || content.trim().length === 0) {
      return res.status(400).json({ success: false, error: 'Le message ne peut pas être vide' });
    }

    // Vérifier que le ticket existe
    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      return res.status(404).json({ success: false, error: 'Ticket non trouvé' });
    }

    // Récupérer l'utilisateur avec son rôle pour vérifier les permissions
    const currentUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: {
        role: {
          select: {
            id: true,
            name: true,
            priority: true
          }
        }
      }
    }) as any;

    // Vérifier les permissions : admin/modo peuvent répondre à tous les tickets, sinon uniquement aux siens
    const canViewAll = await permissionService.userHasPermission(req.user.id, 'ticket', 'view_all');
    if (!canViewAll && ticket.createdBy !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Accès refusé' });
    }

    // Réouverture automatique : si le créateur poste dans un ticket closed, le ticket repasse en open
    let newStatus = ticket.status;
    if (ticket.status === 'closed' && ticket.createdBy === req.user.id) {
      newStatus = 'open';
      console.log(`[TICKET] Réouverture automatique du ticket ${id} par le créateur ${req.user.username}`);
    }

    // Vérifier que le ticket n'est pas fermé (sauf si c'est le créateur qui le rouvre)
    if (ticket.status === 'closed' && ticket.createdBy !== req.user.id) {
      return res.status(400).json({ success: false, error: 'Ce ticket est fermé. Aucun message ne peut être ajouté.' });
    }

    // Créer le message
    const message = await prisma.ticketMessage.create({
      data: {
        ticketId: id,
        content: content.trim(),
        authorId: req.user.id
      }
    });

    // Mettre à jour le statut du ticket
    let updatedTicket = ticket;
    if (newStatus !== ticket.status) {
      // Réouverture automatique
      updatedTicket = await prisma.ticket.update({
        where: { id },
        data: { status: newStatus, updatedAt: new Date() }
      });
      console.log(`[TICKET] Statut mis à jour : ${ticket.status} → ${newStatus} (ticket ${id})`);
    } else if (ticket.status === 'open' && currentUser) {
      // Passage automatique en in_progress quand le staff répond pour la première fois
      const canViewAll = await permissionService.userHasPermission(req.user.id, 'ticket', 'view_all');
      if (canViewAll) {
        updatedTicket = await prisma.ticket.update({
          where: { id },
          data: { status: 'in_progress', updatedAt: new Date() }
        });
      } else {
        // Mettre à jour updatedAt
        updatedTicket = await prisma.ticket.update({
          where: { id },
          data: { updatedAt: new Date() }
        });
      }
    } else {
      // Mettre à jour updatedAt
      updatedTicket = await prisma.ticket.update({
        where: { id },
        data: { updatedAt: new Date() }
      });
    }

    // Récupérer le ticket complet avec tous les messages
    const ticketWithMessages = await prisma.ticket.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: {
              select: {
                id: true,
                username: true,
                roleId: true,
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
              } as any
            }
          }
        },
        user: {
          select: {
            id: true,
            username: true
          }
        }
      }
    });

    // Logger la réponse au ticket
    await auditService.logFromRequest(
      req,
      'ticket:reply',
      'ticket',
      id,
      {
        description: 'Réponse à un ticket',
        ticketId: id,
        messageLength: content.trim().length
      },
      true
    );

    return res.status(201).json({ success: true, ticket: ticketWithMessages, message });
  } catch (error: any) {
    console.error('Erreur ajout message:', error);
    const { id: ticketId } = req.params;
    await auditService.logFromRequest(req, 'ticket:reply', 'ticket', ticketId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// PATCH /api/tickets/:id/status - Modifier le statut d'un ticket (permission 4+)
router.patch('/:id/status', isAuth, checkPermission('ticket', 'close'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['open', 'in_progress', 'closed'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: `Statut invalide. Doit être: ${validStatuses.join(', ')}` });
    }

    const ticket = await prisma.ticket.findUnique({ where: { id } });

    if (!ticket) {
      return res.status(404).json({ success: false, error: 'Ticket non trouvé' });
    }

    // Logger avant modification pour avoir l'ancien statut
    const oldStatus = ticket.status;

    const updatedTicket = await prisma.ticket.update({
      where: { id },
      data: { status },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: {
              select: {
                id: true,
                username: true
              }
            }
          }
        }
      }
    });

    // Logger la fermeture/changement de statut
    if (status === 'closed' || oldStatus !== status) {
      await auditService.logFromRequest(
        req,
        'ticket:close',
        'ticket',
        id,
        {
          description: status === 'closed' ? 'Fermeture d\'un ticket' : 'Changement de statut d\'un ticket',
          ticketId: id,
          oldStatus,
          newStatus: status
        },
        true
      );
    }

    return res.json({ success: true, ticket: updatedTicket });
  } catch (error: any) {
    console.error('Erreur modification statut ticket:', error);
    const { id: ticketId } = req.params;
    await auditService.logFromRequest(req, 'ticket:close', 'ticket', ticketId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

// DELETE /api/tickets/:id - Supprimer un ticket (permission ticket:delete)
router.delete('/:id', isAuth, checkPermission('ticket', 'delete'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Non authentifié' });
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            username: true
          }
        },
        messages: {
          select: {
            id: true
          }
        }
      }
    });

    if (!ticket) {
      return res.status(404).json({ success: false, error: 'Ticket non trouvé' });
    }

    // Logger avant suppression pour avoir les infos du ticket
    const ticketInfo = {
      description: 'Suppression d\'un ticket',
      ticketId: id,
      title: ticket.title,
      category: ticket.category,
      status: ticket.status,
      createdBy: ticket.user.username,
      messagesCount: ticket.messages.length
    };

    // Supprimer le ticket (les messages seront supprimés en cascade grâce à onDelete: Cascade dans le schema)
    await prisma.ticket.delete({
      where: { id }
    });

    // Logger la suppression
    await auditService.logFromRequest(
      req,
      'ticket:delete',
      'ticket',
      id,
      ticketInfo,
      true
    );

    return res.json({ success: true, message: 'Ticket supprimé avec succès' });
  } catch (error: any) {
    console.error('Erreur suppression ticket:', error);
    const { id: ticketId } = req.params;
    await auditService.logFromRequest(req, 'ticket:delete', 'ticket', ticketId, null, false, error.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
});

export default router;
