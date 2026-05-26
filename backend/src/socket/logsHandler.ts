import { Server as SocketIOServer, Socket } from 'socket.io';
import pm2 from 'pm2';
import { PM2Service } from '../services/pm2Service';
import { DockerService } from '../services/dockerService';
import { loadGameServersConfig, isDockerServer, isPM2Server } from '../utils/gameServersConfig';
import type { GameServerConfig } from '../utils/gameServersConfig';
import { formatLogLine } from '../utils/logFormat';
import { permissionService } from '../services/permissionService';
import fs from 'fs';
import readline from 'readline';

/** Abonnés PM2: socketId -> { pm2Name, socket, emitEvent } */
const activePM2Subscribers = new Map<string, { pm2Name: string; socket: Socket; emitEvent: string }>();
const activeDockerStreams = new Map<string, () => void>();

/** Bus PM2 partagé - un seul handler dispatch vers les abonnés */
let pm2Bus: { on: (e: string, fn: (p: any) => void) => void } | null = null;
let pm2BusReady: Promise<void> | null = null;

function ensurePM2Bus(): Promise<void> {
  if (pm2BusReady) return pm2BusReady;
  pm2BusReady = (async () => {
    await PM2Service.connect();
    return new Promise<void>((resolve, reject) => {
      pm2.launchBus((err: Error | null, bus: any) => {
        if (err) return reject(err);
        pm2Bus = bus;
        bus.on('log:out', (packet: any) => {
          const name = packet?.process?.name;
          const data = packet?.data ?? (typeof packet === 'string' ? packet : '');
          if (!name || !data) return;
          for (const sub of activePM2Subscribers.values()) {
            if (sub.pm2Name === name) {
              const formatted = formatLogLine(data, { preserveAnsi: true });
              if (formatted) sub.socket.emit(sub.emitEvent, { type: 'out', line: formatted, timestamp: new Date().toISOString() });
            }
          }
        });
        bus.on('log:err', (packet: any) => {
          const name = packet?.process?.name;
          const data = packet?.data ?? (typeof packet === 'string' ? packet : '');
          if (!name || !data) return;
          for (const sub of activePM2Subscribers.values()) {
            if (sub.pm2Name === name) {
              const formatted = formatLogLine(data, { preserveAnsi: true });
              if (formatted) sub.socket.emit(sub.emitEvent, { type: 'error', line: formatted, timestamp: new Date().toISOString() });
            }
          }
        });
        resolve();
      });
    });
  })();
  return pm2BusReady;
}

/**
 * Récupère les chemins des logs PM2 uniquement via l'API PM2.
 * Pas de chemin construit à la main - description[0].pm2_env.pm_out_log_path est la source fiable.
 */

/**
 * Démarre le streaming des logs pour une entité (PM2 ou Docker).
 * Retourne une fonction de nettoyage.
 */
export async function getLiveLogs(
  entity: GameServerConfig,
  socket: Socket,
  emitEvent: string,
  onSubscribed: (data: object) => void
): Promise<() => void> {
  const emitLine = (type: 'out' | 'error', line: string) => {
    const formatted = formatLogLine(line, { preserveAnsi: true });
    if (formatted) {
      socket.emit(emitEvent, {
        type,
        line: formatted,
        timestamp: new Date().toISOString()
      });
    }
  };

  if (isPM2Server(entity)) {
    const pm2Name = entity.pm2Name;
    if (!pm2Name) {
      socket.emit(`${emitEvent.replace('-line', '-error')}`, { message: 'pm2Name non configuré' });
      return () => {};
    }

    let outPath: string;
    let errorPath: string;
    try {
      const processInfo = await PM2Service.describe(pm2Name);
      if (!processInfo?.[0]?.pm2_env?.pm_out_log_path) {
        socket.emit(emitEvent.replace('-line', '-error'), {
          message: `Processus PM2 "${pm2Name}" non trouvé ou non démarré. Démarrez-le pour accéder aux logs.`
        });
        return () => {};
      }
      outPath = processInfo[0].pm2_env.pm_out_log_path;
      errorPath = processInfo[0].pm2_env.pm_err_log_path || outPath.replace(/-out\.log$/, '-error.log');
    } catch (err: any) {
      socket.emit(emitEvent.replace('-line', '-error'), {
        message: `Erreur PM2 pour "${pm2Name}": ${err?.message || 'Processus non trouvé'}`
      });
      return () => {};
    }

    // Envoi de l'historique initial (dernières 200 lignes) depuis les fichiers
    const sendInitialTail = async (path: string, type: 'out' | 'error') => {
      if (!fs.existsSync(path)) return;
      const lines: string[] = [];
      const rl = readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
      for await (const line of rl) lines.push(line);
      const lastLines = lines.slice(-200);
      for (const line of lastLines) {
        const formatted = formatLogLine(line, { preserveAnsi: true });
        if (formatted) socket.emit(emitEvent, { type, line: formatted, timestamp: new Date().toISOString() });
      }
    };
    await sendInitialTail(outPath, 'out');
    if (errorPath !== outPath) await sendInitialTail(errorPath, 'error');

    // Abonnement au bus PM2 pour les logs en temps réel (comme pm2 logs)
    try {
      await ensurePM2Bus();
      activePM2Subscribers.set(socket.id, { pm2Name, socket, emitEvent });
      onSubscribed({ name: entity.name, outPath, errorPath });
      return () => {
        activePM2Subscribers.delete(socket.id);
      };
    } catch (err: any) {
      socket.emit(emitEvent.replace('-line', '-error'), {
        message: `Impossible de connecter le bus PM2: ${err?.message || 'Erreur inconnue'}`
      });
      return () => {};
    }
  }

  if (isDockerServer(entity)) {
    await DockerService.initialize();
    if (!DockerService.isAvailable) {
      socket.emit(emitEvent.replace('-line', '-error'), { message: "Docker n'est pas disponible sur le VPS" });
      return () => {};
    }

    const cleanup = await DockerService.getLogsStream(entity, (line, isError) => {
      const formatted = formatLogLine(line, { preserveAnsi: true });
      if (formatted) {
        socket.emit(emitEvent, {
          type: isError ? 'error' : 'out',
          line: formatted,
          timestamp: new Date().toISOString()
        });
      }
    });

    onSubscribed({
      entityId: entity.id,
      containerName: entity.containerName,
      message: `Connecté aux logs de ${entity.name}`
    });
    return cleanup;
  }

  socket.emit(emitEvent.replace('-line', '-error'), { message: 'Type d\'entité non supporté pour les logs' });
  return () => {};
}

function cleanupPM2Subscriber(socketId: string) {
  activePM2Subscribers.delete(socketId);
}

function cleanupDockerStream(socketId: string) {
  const cleanup = activeDockerStreams.get(socketId);
  if (cleanup) {
    try {
      cleanup();
    } catch (e) {
      // Ignorer
    }
    activeDockerStreams.delete(socketId);
  }
}

export function setupLogsSocket(io: SocketIOServer) {
  io.on('connection', (socket: Socket) => {
    console.log('Client connecté pour logs:', socket.id);

    /**
     * Abonnement unifié aux logs d'une entité par entityId.
     * Payload: { entityId: string, userId?: string }
     * Pour les permissions, userId doit être fourni (frontend envoie l'utilisateur connecté).
     */
    socket.on('subscribe-entity-logs', async (data: { entityId: string; userId?: string }) => {
      const entityId = data?.entityId;
      const userId = data?.userId;

      if (!entityId) {
        socket.emit('entity-log-error', { message: 'entityId requis' });
        return;
      }

      try {
        const servers = await loadGameServersConfig();
        const entity = servers.find((s) => s.id === entityId);

        if (!entity) {
          socket.emit('entity-log-error', { message: `Entité ${entityId} non trouvée` });
          return;
        }

        // Vérification des permissions si userId fourni
        if (userId) {
          const canView = await permissionService.userCanViewEntityLogs(userId, entityId);
          if (!canView) {
            socket.emit('entity-log-error', { message: 'Permission insuffisante pour voir les logs' });
            return;
          }
        }

        cleanupPM2Subscriber(socket.id);
        cleanupDockerStream(socket.id);

        const emitEvent = 'entity-log-line';
        const cleanup = await getLiveLogs(entity, socket, emitEvent, (subData) => {
          socket.emit('entity-logs-subscribed', { entityId, ...subData });
        });

        activeDockerStreams.set(socket.id, cleanup);
      } catch (err: any) {
        console.error('Erreur subscription entity logs:', err);
        socket.emit('entity-log-error', { message: err.message });
      }
    });

    socket.on('unsubscribe-entity-logs', () => {
      cleanupPM2Subscriber(socket.id);
      cleanupDockerStream(socket.id);
    });

    // Handlers legacy pour compatibilité (Palworld, Project Zomboid, bots par nom)
    const handleLegacySubscribe = async (entityId: string, prefix: string, fallbackPm2Name?: string) => {
      const servers = await loadGameServersConfig();
      const entity = servers.find((s) => s.id === entityId);
      if (entity) {
        cleanupPM2Subscriber(socket.id);
        cleanupDockerStream(socket.id);
        const emitEvent = prefix ? `${prefix}log-line` : 'entity-log-line';
        const cleanup = await getLiveLogs(entity, socket, emitEvent, (subData) => {
          socket.emit(prefix ? `${prefix}logs-subscribed` : 'entity-logs-subscribed', { entityId, ...subData });
        });
        activeDockerStreams.set(socket.id, cleanup);
      } else if (fallbackPm2Name) {
        try {
          const processInfo = await PM2Service.describe(fallbackPm2Name);
          const outPath = processInfo?.[0]?.pm2_env?.pm_out_log_path;
          const errorPath = processInfo?.[0]?.pm2_env?.pm_err_log_path;
          if (!outPath) {
            socket.emit(`${prefix}log-error`, {
              message: `Processus PM2 "${fallbackPm2Name}" non trouvé ou non démarré. Démarrez-le pour accéder aux logs.`
            });
            return;
          }
          await startLegacyLogTail(socket, fallbackPm2Name, outPath, errorPath || outPath.replace(/-out\.log$/, '-error.log'), `${fallbackPm2Name}-`);
        } catch (err: any) {
          socket.emit(`${prefix}log-error`, { message: err.message });
        }
      }
    };

    socket.on('subscribe-logs', async (botName: string) => {
      const servers = await loadGameServersConfig();
      const entity = servers.find((s) => isPM2Server(s) && (s as any).pm2Name === botName);
      if (entity) {
        await handleLegacySubscribe(entity.id, '', undefined);
      } else {
        socket.emit('log-error', { message: 'Bot non trouvé' });
      }
    });

    socket.on('subscribe-palworld-logs', async () => {
      const servers = await loadGameServersConfig();
      const entity = servers.find((s) => (s as any).pm2Name === 'palworld' || (s as any).type === 'palworld');
      if (entity) {
        await handleLegacySubscribe(entity.id, 'palworld-', undefined);
      } else {
        await handleLegacySubscribe('', 'palworld-', 'palworld');
      }
    });

    socket.on('subscribe-project-zomboid-logs', async () => {
      const servers = await loadGameServersConfig();
      const entity = servers.find((s) => (s as any).pm2Name === 'project-zomboid' || (s as any).type === 'project-zomboid');
      if (entity) {
        await handleLegacySubscribe(entity.id, 'project-zomboid-', undefined);
      } else {
        await handleLegacySubscribe('', 'project-zomboid-', 'project-zomboid');
      }
    });

    socket.on('subscribe-docker-logs', async (data: { serverId: string; userId?: string }) => {
      const { serverId, userId } = data || {};
      if (!serverId) {
        socket.emit('docker-log-error', { message: 'serverId requis' });
        return;
      }
      try {
        const servers = await loadGameServersConfig();
        const server = servers.find((s) => s.id === serverId);
        if (!server) {
          socket.emit('docker-log-error', { message: `Serveur ${serverId} non trouvé` });
          return;
        }
        if (!isDockerServer(server)) {
          socket.emit('docker-log-error', { message: `Le serveur ${serverId} n'est pas un serveur Docker` });
          return;
        }
        if (userId) {
          const canView = await permissionService.userCanViewEntityLogs(userId, serverId);
          if (!canView) {
            socket.emit('docker-log-error', { message: 'Permission insuffisante' });
            return;
          }
        }
        cleanupDockerStream(socket.id);
        await DockerService.initialize();
        if (!DockerService.isAvailable) {
          socket.emit('docker-log-error', { message: "Docker n'est pas disponible" });
          return;
        }
        const cleanup = await DockerService.getLogsStream(server, (line, isError) => {
          const formatted = formatLogLine(line, { preserveAnsi: true });
          if (formatted) {
            socket.emit('docker-log-line', {
              serverId: server.id,
              type: isError ? 'error' : 'out',
              line: formatted,
              timestamp: new Date().toISOString()
            });
          }
        });
        activeDockerStreams.set(socket.id, cleanup);
        socket.emit('docker-logs-subscribed', {
          serverId: server.id,
          containerName: server.containerName,
          message: `Connecté aux logs de ${server.name}`
        });
      } catch (err: any) {
        socket.emit('docker-log-error', { message: err.message });
      }
    });

    socket.on('unsubscribe-logs', () => { cleanupPM2Subscriber(socket.id); cleanupDockerStream(socket.id); });
    socket.on('unsubscribe-palworld-logs', () => { cleanupPM2Subscriber(socket.id); cleanupDockerStream(socket.id); });
    socket.on('unsubscribe-project-zomboid-logs', () => { cleanupPM2Subscriber(socket.id); cleanupDockerStream(socket.id); });
    socket.on('unsubscribe-docker-logs', () => cleanupDockerStream(socket.id));

    socket.on('docker-command', async (data: { serverId: string; command: string }) => {
      const { serverId, command } = data || {};
      if (!command?.trim()) {
        socket.emit('docker-command-error', { message: 'Commande vide' });
        return;
      }
      try {
        const servers = await loadGameServersConfig();
        const server = servers.find((s) => s.id === serverId);
        if (!server || !isDockerServer(server)) {
          socket.emit('docker-command-error', { message: 'Serveur Docker non trouvé' });
          return;
        }
        await DockerService.initialize();
        if (!DockerService.isAvailable) {
          socket.emit('docker-command-error', { message: "Docker n'est pas disponible" });
          return;
        }
        const result = await DockerService.sendCommand(server, command);
        socket.emit('docker-command-result', {
          serverId: server.id,
          command,
          result,
          timestamp: new Date().toISOString()
        });
      } catch (err: any) {
        socket.emit('docker-command-error', { message: err.message });
      }
    });

    socket.on('disconnect', () => {
      cleanupPM2Subscriber(socket.id);
      cleanupDockerStream(socket.id);
    });
  });
}

async function startLegacyLogTail(
  socket: Socket,
  name: string,
  outLogPath: string,
  errorLogPath: string,
  prefix: string
) {
  cleanupPM2Subscriber(socket.id);
  const emitEvent = `${prefix}log-line`;

  const sendLine = (type: 'out' | 'error', line: string) => {
    const formatted = formatLogLine(line, { preserveAnsi: true });
    if (formatted) socket.emit(emitEvent, { type, line: formatted, timestamp: new Date().toISOString() });
  };

  const sendInitialTail = async (path: string, type: 'out' | 'error') => {
    if (!fs.existsSync(path)) return;
    const lines: string[] = [];
    const rl = readline.createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
    for await (const line of rl) lines.push(line);
    for (const line of lines.slice(-200)) sendLine(type, line);
  };
  await sendInitialTail(outLogPath, 'out');
  await sendInitialTail(errorLogPath, 'error');

  try {
    await ensurePM2Bus();
    activePM2Subscribers.set(socket.id, { pm2Name: name, socket, emitEvent });
    socket.emit(`${prefix}logs-subscribed`, { name, outPath: outLogPath, errorPath: errorLogPath });
  } catch (err: any) {
    socket.emit(`${prefix}log-error`, { message: err?.message || 'Erreur bus PM2' });
  }
}
