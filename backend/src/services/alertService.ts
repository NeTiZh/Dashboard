import prisma from './db';
import { PM2Service } from './pm2Service';
import { loadGameServersConfig, isPM2Server, isDockerServer } from '../utils/gameServersConfig';
import { DockerService } from './dockerService';
import * as si from 'systeminformation';

interface SystemMetrics {
  cpu: { usage: number };
  memory: { usage: number; totalMB: number };
  disk: { usage: number; sizeMB: number } | null;
}

interface ServerStatus {
  id: string;
  name: string;
  status: string;
  cpu: number;
  memory: number;
  restarts: number;
  stoppedAt?: number | null;
}

interface BotStatus {
  name: string;
  status: string;
  cpu: number;
  memory: number;
  restarts: number;
}

export class AlertService {
  private activeAlerts = new Map<string, { alertId: string; createdAt: Date }>(); // Pour éviter les doublons
  private lastServerStatuses = new Map<string, { status: string; restarts: number; stoppedAt?: number | null }>();
  private lastBotStatuses = new Map<string, { status: string; restarts: number }>();
  public onAlertCreated: ((alertId: string) => Promise<void>) | null = null; // Callback pour notifier via Socket.IO

  /**
   * Initialiser les seuils par défaut si ils n'existent pas
   */
  async initializeDefaultThresholds() {
    const defaultThresholds = [
      // Système
      { type: 'system', metric: 'cpu', warning: 80, critical: 90, duration: 300 },
      { type: 'system', metric: 'memory', warning: 85, critical: 95, duration: 300 },
      { type: 'system', metric: 'disk', warning: 80, critical: 90, duration: 300 },
      // Serveurs
      { type: 'server', metric: 'offline_duration', warning: 0, critical: 300, duration: 0 },
      { type: 'server', metric: 'restart_count', warning: 3, critical: 5, duration: 600 },
      // Bots
      { type: 'bot', metric: 'offline_duration', warning: 0, critical: 300, duration: 0 },
      { type: 'bot', metric: 'restart_count', warning: 3, critical: 5, duration: 600 },
    ];

    for (const threshold of defaultThresholds) {
      const existing = await (prisma as any).alertThreshold.findUnique({
        where: {
          type_metric: {
            type: threshold.type,
            metric: threshold.metric
          }
        }
      });

      if (!existing) {
        await (prisma as any).alertThreshold.create({
          data: threshold
        });
      }
    }
  }

  /**
   * Vérifier les métriques système et créer des alertes si nécessaire
   */
  async checkSystemMetrics(): Promise<void> {
    try {
      const [cpu, mem, fs, load] = await Promise.all([
        si.cpu(),
        si.mem(),
        si.fsSize(),
        si.currentLoad()
      ]);

      const metrics: SystemMetrics = {
        cpu: { usage: load.currentLoad || 0 },
        memory: {
          usage: Math.round((mem.used / mem.total) * 100 * 100) / 100,
          totalMB: Math.round(mem.total / 1024 / 1024)
        },
        disk: fs[0] ? {
          usage: Math.round((fs[0].used / fs[0].size) * 100 * 100) / 100,
          sizeMB: Math.round(fs[0].size / 1024 / 1024)
        } : null
      };

      // Vérifier CPU
      await this.checkMetric('system', 'cpu', metrics.cpu.usage, 'CPU système');

      // Vérifier RAM
      await this.checkMetric('system', 'memory', metrics.memory.usage, 'RAM système');

      // Vérifier Disque
      if (metrics.disk) {
        await this.checkMetric('system', 'disk', metrics.disk.usage, 'Disque système');
      }
    } catch (error) {
      console.error('[AlertService] Erreur vérification métriques système:', error);
    }
  }

  /**
   * Vérifier un métrique spécifique et créer une alerte si nécessaire
   */
  private async checkMetric(
    type: string,
    metric: string,
    currentValue: number,
    displayName: string
  ): Promise<void> {
    const threshold = await (prisma as any).alertThreshold.findUnique({
      where: {
        type_metric: { type, metric }
      }
    });

    if (!threshold || !threshold.enabled) return;

    const alertKey = `${type}:${metric}`;
    const existingAlert = this.activeAlerts.get(alertKey);

    // Déterminer la sévérité
    let severity: 'info' | 'warning' | 'critical' | null = null;
    if (currentValue >= threshold.critical) {
      severity = 'critical';
    } else if (currentValue >= threshold.warning) {
      severity = 'warning';
    }

    if (severity) {
      // Si une alerte existe déjà et n'est pas résolue, ne pas en créer une nouvelle
      if (existingAlert) {
        const alert = await (prisma as any).alert.findUnique({
          where: { id: existingAlert.alertId }
        });
        if (alert && !alert.resolved) {
          return; // Alerte déjà active
        }
      }

      // Créer une nouvelle alerte
      const message = `${displayName} à ${currentValue.toFixed(1)}% (seuil ${severity === 'critical' ? 'critique' : 'avertissement'}: ${severity === 'critical' ? threshold.critical : threshold.warning}%)`;
      
      const alert = await (prisma as any).alert.create({
        data: {
          type,
          severity,
          message,
          targetId: null,
          targetName: null
        }
      });

      this.activeAlerts.set(alertKey, { alertId: alert.id, createdAt: new Date() });
      console.log(`[AlertService] Alerte créée: ${message}`);
      
      // Notifier via Socket.IO si le callback est défini
      if (this.onAlertCreated) {
        this.onAlertCreated(alert.id).catch(err => {
          console.error('[AlertService] Erreur notification Socket.IO:', err);
        });
      }
    } else if (existingAlert) {
      // La valeur est revenue à la normale, résoudre l'alerte automatiquement
      const alert = await (prisma as any).alert.findUnique({
        where: { id: existingAlert.alertId }
      });
      if (alert && !alert.resolved) {
        await (prisma as any).alert.update({
          where: { id: alert.id },
          data: {
            resolved: true,
            resolvedAt: new Date()
          }
        });
        this.activeAlerts.delete(alertKey);
        console.log(`[AlertService] Alerte résolue automatiquement: ${displayName}`);
      }
    }
  }

  /**
   * Vérifier les statuts des serveurs de jeu
   */
  async checkGameServers(): Promise<void> {
    try {
      const serversConfig = await loadGameServersConfig();
      
      // Vérifier les serveurs PM2
      if (PM2Service.isConnected()) {
        const processes = await PM2Service.list();

        for (const serverConfig of serversConfig) {
          // Ne traiter que les serveurs PM2
          if (!isPM2Server(serverConfig)) continue;

          const process = processes.find((p: any) => p.name === serverConfig.pm2Name);
          if (!process) continue;

          const status: ServerStatus = {
            id: serverConfig.id,
            name: serverConfig.name,
            status: process.pm2_env?.status || 'offline',
            cpu: process.monit?.cpu || 0,
            memory: process.monit?.memory ? Math.round(process.monit.memory / 1024 / 1024) : 0,
            restarts: process.pm2_env?.restart_time || 0,
            stoppedAt: serverConfig.stoppedAt || null
          };

          const lastStatus = this.lastServerStatuses.get(serverConfig.id);

          // Vérifier si le serveur est offline
          if (status.status === 'stopped' || status.status === 'errored') {
            const offlineDuration = status.stoppedAt ? Date.now() - status.stoppedAt : 0;
            await this.checkOfflineDuration('server', serverConfig.id, serverConfig.name, offlineDuration);
          } else if (status.status === 'online') {
            // Résoudre l'alerte si le serveur est de nouveau en ligne
            const alertKey = `server:offline:${serverConfig.id}`;
            const existingAlert = this.activeAlerts.get(alertKey);
            if (existingAlert) {
              const alert = await (prisma as any).alert.findUnique({
                where: { id: existingAlert.alertId }
              });
              if (alert && !alert.resolved) {
                await (prisma as any).alert.update({
                  where: { id: alert.id },
                  data: {
                    resolved: true,
                    resolvedAt: new Date()
                  }
                });
                this.activeAlerts.delete(alertKey);
              }
            }
          }

          // Vérifier les redémarrages répétés
          if (lastStatus && status.restarts > lastStatus.restarts) {
            const restartCount = status.restarts;
            await this.checkRestartCount('server', serverConfig.id, serverConfig.name, restartCount);
          }

          this.lastServerStatuses.set(serverConfig.id, {
            status: status.status,
            restarts: status.restarts,
            stoppedAt: status.stoppedAt
          });
        }
      }

      // Vérifier les serveurs Docker
      try {
        await DockerService.initialize();
        
        // Si Docker n'est pas disponible, ignorer les serveurs Docker
        if (!DockerService.isAvailable) {
          return;
        }
        
        for (const serverConfig of serversConfig) {
          // Ne traiter que les serveurs Docker
          if (!isDockerServer(serverConfig)) continue;

          const dockerStats = await DockerService.getStats(serverConfig);
          
          const status: ServerStatus = {
            id: serverConfig.id,
            name: serverConfig.name,
            status: dockerStats.status === 'running' ? 'online' : 'offline',
            cpu: dockerStats.cpu,
            memory: dockerStats.memory,
            restarts: 0, // Docker ne fournit pas facilement le nombre de redémarrages ici
            stoppedAt: dockerStats.status === 'stopped' ? (serverConfig.stoppedAt || Date.now()) : null
          };

          // Récupérer les restarts depuis container.inspect()
          if (dockerStats.status === 'running') {
            try {
              const container = await DockerService.getContainer(serverConfig.containerName);
              if (container) {
                const containerInfo = await container.inspect();
                status.restarts = containerInfo.RestartCount || 0;
              }
            } catch (err) {
              // Ignorer
            }
          }

          const lastStatus = this.lastServerStatuses.get(serverConfig.id);

          // Vérifier si le serveur est offline
          if (status.status === 'offline') {
            const offlineDuration = status.stoppedAt ? Date.now() - status.stoppedAt : 0;
            await this.checkOfflineDuration('server', serverConfig.id, serverConfig.name, offlineDuration);
          } else if (status.status === 'online') {
            // Résoudre l'alerte si le serveur est de nouveau en ligne
            const alertKey = `server:offline:${serverConfig.id}`;
            const existingAlert = this.activeAlerts.get(alertKey);
            if (existingAlert) {
              const alert = await (prisma as any).alert.findUnique({
                where: { id: existingAlert.alertId }
              });
              if (alert && !alert.resolved) {
                await (prisma as any).alert.update({
                  where: { id: alert.id },
                  data: {
                    resolved: true,
                    resolvedAt: new Date()
                  }
                });
                this.activeAlerts.delete(alertKey);
              }
            }
          }

          // Vérifier les redémarrages répétés
          if (lastStatus && status.restarts > lastStatus.restarts) {
            const restartCount = status.restarts;
            await this.checkRestartCount('server', serverConfig.id, serverConfig.name, restartCount);
          }

          this.lastServerStatuses.set(serverConfig.id, {
            status: status.status,
            restarts: status.restarts,
            stoppedAt: status.stoppedAt
          });
        }
      } catch (dockerError) {
        // Ignorer les erreurs Docker (peut ne pas être disponible)
        console.warn('[AlertService] Docker non disponible pour vérification des serveurs:', dockerError);
      }
    } catch (error) {
      console.error('[AlertService] Erreur vérification serveurs:', error);
    }
  }

  /**
   * Vérifier les statuts des bots
   */
  async checkBots(): Promise<void> {
    try {
      if (!PM2Service.isConnected()) return;

      const processes = await PM2Service.list();
      const bots = processes.filter((p: any) => p.name === 'holden_v2' || p.name === 'holden_casino');

      for (const botProcess of bots) {
        // Vérifier que le nom existe
        if (!botProcess.name || typeof botProcess.name !== 'string') {
          continue;
        }

        const botName = botProcess.name;
        const status: BotStatus = {
          name: botName,
          status: botProcess.pm2_env?.status || 'stopped',
          cpu: botProcess.monit?.cpu || 0,
          memory: botProcess.monit?.memory ? Math.round(botProcess.monit.memory / 1024 / 1024) : 0,
          restarts: botProcess.pm2_env?.restart_time || 0
        };

        const lastStatus = this.lastBotStatuses.get(botName);

        // Vérifier si le bot est offline
        if (status.status === 'stopped' || status.status === 'errored') {
          // Pour les bots, on considère qu'ils sont offline depuis le dernier check
          const alertKey = `bot:offline:${botName}`;
          await this.checkOfflineDuration('bot', botName, botName, 0);
        } else if (status.status === 'online') {
          // Résoudre l'alerte si le bot est de nouveau en ligne
          const alertKey = `bot:offline:${botName}`;
          const existingAlert = this.activeAlerts.get(alertKey);
          if (existingAlert) {
            const alert = await (prisma as any).alert.findUnique({
              where: { id: existingAlert.alertId }
            });
            if (alert && !alert.resolved) {
              await (prisma as any).alert.update({
                where: { id: alert.id },
                data: {
                  resolved: true,
                  resolvedAt: new Date()
                }
              });
              this.activeAlerts.delete(alertKey);
            }
          }
        }

        // Vérifier les redémarrages répétés
        if (lastStatus && status.restarts > lastStatus.restarts) {
          await this.checkRestartCount('bot', botName, botName, status.restarts);
        }

        this.lastBotStatuses.set(botName, {
          status: status.status,
          restarts: status.restarts
        });
      }
    } catch (error) {
      console.error('[AlertService] Erreur vérification bots:', error);
    }
  }

  /**
   * Vérifier la durée d'offline
   */
  private async checkOfflineDuration(
    type: 'server' | 'bot',
    targetId: string,
    targetName: string,
    offlineDuration: number
  ): Promise<void> {
    const threshold = await (prisma as any).alertThreshold.findUnique({
      where: {
        type_metric: {
          type,
          metric: 'offline_duration'
        }
      }
    });

    if (!threshold || !threshold.enabled) return;

    const alertKey = `${type}:offline:${targetId}`;
    const existingAlert = this.activeAlerts.get(alertKey);

    if (offlineDuration >= threshold.critical * 1000) { // threshold.critical est en secondes
      if (existingAlert) {
        const alert = await (prisma as any).alert.findUnique({
          where: { id: existingAlert.alertId }
        });
        if (alert && !alert.resolved) {
          return; // Alerte déjà active
        }
      }

      const minutes = Math.floor(offlineDuration / 60000);
      const alert = await (prisma as any).alert.create({
        data: {
          type,
          severity: 'critical',
          message: `${targetName} est hors ligne depuis ${minutes} minute${minutes > 1 ? 's' : ''}`,
          targetId,
          targetName
        }
      });

      this.activeAlerts.set(alertKey, { alertId: alert.id, createdAt: new Date() });
      console.log(`[AlertService] Alerte créée: ${targetName} offline`);
      
      // Notifier via Socket.IO si le callback est défini
      if (this.onAlertCreated) {
        this.onAlertCreated(alert.id).catch(err => {
          console.error('[AlertService] Erreur notification Socket.IO:', err);
        });
      }
    }
  }

  /**
   * Vérifier le nombre de redémarrages
   */
  private async checkRestartCount(
    type: 'server' | 'bot',
    targetId: string,
    targetName: string,
    restartCount: number
  ): Promise<void> {
    const threshold = await (prisma as any).alertThreshold.findUnique({
      where: {
        type_metric: {
          type,
          metric: 'restart_count'
        }
      }
    });

    if (!threshold || !threshold.enabled) return;

    const alertKey = `${type}:restart:${targetId}`;
    const existingAlert = this.activeAlerts.get(alertKey);

    let severity: 'warning' | 'critical' | null = null;
    if (restartCount >= threshold.critical) {
      severity = 'critical';
    } else if (restartCount >= threshold.warning) {
      severity = 'warning';
    }

    if (severity) {
      if (existingAlert) {
        const alert = await (prisma as any).alert.findUnique({
          where: { id: existingAlert.alertId }
        });
        if (alert && !alert.resolved) {
          // Mettre à jour l'alerte existante
          await (prisma as any).alert.update({
            where: { id: alert.id },
            data: {
              severity,
              message: `${targetName} a redémarré ${restartCount} fois`
            }
          });
          return;
        }
      }

      const alert = await (prisma as any).alert.create({
        data: {
          type,
          severity,
          message: `${targetName} a redémarré ${restartCount} fois`,
          targetId,
          targetName
        }
      });

      this.activeAlerts.set(alertKey, { alertId: alert.id, createdAt: new Date() });
      console.log(`[AlertService] Alerte créée: ${targetName} redémarrages`);
      
      // Notifier via Socket.IO si le callback est défini
      if (this.onAlertCreated) {
        this.onAlertCreated(alert.id).catch(err => {
          console.error('[AlertService] Erreur notification Socket.IO:', err);
        });
      }
    }
  }

  /**
   * Exécuter toutes les vérifications
   */
  async runChecks(): Promise<void> {
    await this.checkSystemMetrics();
    await this.checkGameServers();
    await this.checkBots();
  }
}

export const alertService = new AlertService();

