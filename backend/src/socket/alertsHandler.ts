import { Server as SocketIOServer, Socket } from 'socket.io';
import prisma from '../services/db';
import { alertService } from '../services/alertService';

// Map pour stocker les sockets connectés avec leur userId
const connectedUsers = new Map<string, Set<string>>(); // userId -> Set<socketId>

let ioInstance: SocketIOServer | null = null;

export function setupAlertsSocket(io: SocketIOServer) {
  ioInstance = io;
  
  io.on('connection', (socket: Socket) => {
    // Récupérer l'userId depuis le handshake (passé depuis le frontend)
    const userId = (socket.handshake.query.userId as string) || null;

    if (!userId || userId === 'guest') {
      return; // Les invités ne reçoivent pas de notifications
    }

    // Ajouter le socket à la liste des utilisateurs connectés
    if (!connectedUsers.has(userId)) {
      connectedUsers.set(userId, new Set());
    }
    connectedUsers.get(userId)!.add(socket.id);

    console.log(`[AlertsSocket] Utilisateur ${userId} connecté (socket: ${socket.id})`);

    // Quand l'utilisateur se déconnecte
    socket.on('disconnect', () => {
      const userSockets = connectedUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          connectedUsers.delete(userId);
        }
      }
      console.log(`[AlertsSocket] Utilisateur ${userId} déconnecté (socket: ${socket.id})`);
    });
  });

  // Écouter les nouvelles alertes créées
  // Cette fonction sera appelée depuis alertService quand une nouvelle alerte est créée
  alertService.onAlertCreated = async (alertId: string) => {
    if (!ioInstance) return;
    try {
      const alert = await (prisma as any).alert.findUnique({
        where: { id: alertId },
        include: {
          resolvedByUser: {
            select: {
              id: true,
              username: true
            }
          }
        }
      });

      if (!alert) return;

      // Récupérer tous les utilisateurs qui ont la permission alert:view et les notifications activées
      const users = await (prisma as any).user.findMany({
        where: {
          alertNotificationsEnabled: true,
          role: {
            permissions: {
              some: {
                resource: 'alert',
                action: 'view'
              }
            }
          }
        },
        select: {
          id: true
        }
      });

      // Envoyer la notification à tous les utilisateurs éligibles connectés
      for (const user of users) {
        const userSockets = connectedUsers.get(user.id);
        if (userSockets && userSockets.size > 0) {
          for (const socketId of userSockets) {
            ioInstance.to(socketId).emit('alert:new', {
              alert: {
                id: alert.id,
                type: alert.type,
                severity: alert.severity,
                message: alert.message,
                targetId: alert.targetId,
                targetName: alert.targetName,
                resolved: alert.resolved,
                createdAt: alert.createdAt
              }
            });
          }
        }
      }

      console.log(`[AlertsSocket] Notification envoyée pour alerte ${alertId}`);
    } catch (error) {
      console.error('[AlertsSocket] Erreur envoi notification:', error);
    }
  };
}

// Fonction pour envoyer une notification à un utilisateur spécifique
export async function notifyUser(userId: string, alert: any, io: SocketIOServer) {
  const userSockets = connectedUsers.get(userId);
  if (userSockets && userSockets.size > 0) {
    for (const socketId of userSockets) {
      io.to(socketId).emit('alert:new', { alert });
    }
  }
}

// Fonction pour envoyer une notification à tous les utilisateurs éligibles
export async function notifyAllUsers(alert: any, io: SocketIOServer) {
  try {
    const users = await (prisma as any).user.findMany({
      where: {
        alertNotificationsEnabled: true,
        role: {
          permissions: {
            some: {
              resource: 'alert',
              action: 'view'
            }
          }
        }
      },
      select: {
        id: true
      }
    });

    for (const user of users) {
      await notifyUser(user.id, alert, io);
    }
  } catch (error) {
    console.error('[AlertsSocket] Erreur notification tous utilisateurs:', error);
  }
}

