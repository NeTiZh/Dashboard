import { Router, Request, Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { isAuth, checkPermission, checkPermissionAny } from '../middleware/auth';

function emitEntityStatusUpdate(req: Request, entityId: string, entityType: 'bot' | 'server', action: string) {
  try {
    const io = req.app.get('io') as SocketIOServer | undefined;
    if (io) {
      const newStatus = action === 'stop' ? 'offline' : 'launching';
      io.emit('entity-status-update', { entityId, entityType, status: newStatus, action });
    }
  } catch {
    // Ignorer si socket non disponible
  }
}
import { PM2Service } from '../services/pm2Service';
import { DockerService } from '../services/dockerService';
import { loadGameServersConfig, saveGameServersConfig, upsertGameServer, updateGameServerConfig, type GameServerConfig, isPM2Server, isDockerServer } from '../utils/gameServersConfig';
import cron from 'node-cron';
import { auditService } from '../services/auditService';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const execFileAsync = promisify(execFile);

const router = Router();
const activeCronJobs = new Map<string, cron.ScheduledTask>();

function removeCronJob(serverId: string) {
  if (activeCronJobs.has(serverId)) {
    const job = activeCronJobs.get(serverId);
    job?.stop();
    activeCronJobs.delete(serverId);
  }
}

function createCronJob(serverId: string, serverConfig: GameServerConfig) {
  removeCronJob(serverId);

  if (!serverConfig.autoReboot || !serverConfig.rebootTime) {
    return;
  }

  const [hour, minute] = serverConfig.rebootTime.split(':').map(Number);
  if (isNaN(hour) || isNaN(minute)) {
    return;
  }

  const cronExpression = `${minute} ${hour} * * *`;
  const serverName = serverConfig.name; // Extraire le nom pour éviter les problèmes de type
  const job = cron.schedule(cronExpression, async () => {
    console.log(`[CRON] Reboot automatique de ${serverName}`);
    try {
      if (isPM2Server(serverConfig)) {
        if (PM2Service.isConnected()) {
          await PM2Service.restart(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
          console.log(`[CRON] Serveur PM2 ${serverName} redémarré`);
        } else {
          console.warn(`[CRON] PM2 non connecté, impossible de redémarrer ${serverName}`);
        }
      } else if (isDockerServer(serverConfig)) {
        await DockerService.initialize();
        if (!DockerService.isAvailable) {
          console.warn(`[CRON] Docker non disponible, impossible de redémarrer ${serverName}`);
          return;
        }
        await DockerService.restartServer(serverConfig);
        console.log(`[CRON] Serveur Docker ${serverName} redémarré`);
      } else {
        console.warn(`[CRON] Type de serveur non supporté pour reboot automatique: ${serverName}`);
      }
    } catch (err: any) {
      console.error(`[CRON] Erreur reboot automatique ${serverName}:`, err);
    }
  }, {
    scheduled: true,
    timezone: "Europe/Paris"
  });

  activeCronJobs.set(serverId, job);
}

// POST /api/game-servers (Admin) - Créer un serveur ou un bot
router.post('/', isAuth, checkPermission('server', 'admin_manage'), async (req: Request, res: Response) => {
  try {
    const body = req.body;
    const manager = body.manager === 'docker' ? 'docker' : 'pm2';
    const category = body.category || 'game_server';
    const serverId = body.serverId || (category === 'bot' ? `bot-${body.type}-${Date.now()}` : `server-${body.type}-${Date.now()}`);

    const config: GameServerConfig = manager === 'pm2'
      ? {
          id: serverId,
          name: body.name,
          type: body.type,
          category,
          ip: body.ip,
          port: parseInt(body.port, 10),
          manager: 'pm2',
          autoReboot: !!body.autoReboot,
          rebootTime: body.autoReboot && body.rebootTime ? body.rebootTime : null,
          maintenanceMode: !!body.maintenanceMode,
          pm2Name: body.pm2Name,
          logPath: body.logPath || null,
          path: body.path || null,
          startCommand: body.startCommand || `pm2 restart ${body.pm2Name}`,
          pidFile: body.pidFile || undefined
        }
      : {
          id: serverId,
          name: body.name,
          type: body.type,
          ip: body.ip,
          port: parseInt(body.port, 10),
          manager: 'docker',
          autoReboot: !!body.autoReboot,
          rebootTime: body.autoReboot && body.rebootTime ? body.rebootTime : null,
          maintenanceMode: !!body.maintenanceMode,
          containerName: body.containerName,
          image: body.image,
          volumesPath: body.volumesPath,
          env: typeof body.env === 'object' ? body.env : (body.env ? JSON.parse(body.env) : undefined)
        };

    await upsertGameServer(config);
    if (config.autoReboot && config.rebootTime) createCronJob(serverId, config);

    await auditService.logFromRequest(req, 'server:admin_create', 'server', serverId, { serverName: config.name }, true);
    res.json({ success: true, data: { server: config }, message: 'Serveur créé' });
  } catch (err: any) {
    console.error('[Game Servers] Erreur création:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/game-servers/:id (Admin) - Modifier un serveur
router.put('/:id', isAuth, checkPermission('server', 'admin_manage'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const body = req.body;
    const existing = await prisma.gameServer.findUnique({ where: { serverId: id } });
    if (!existing) return res.status(404).json({ success: false, error: 'Serveur non trouvé' });

    const manager = body.manager === 'docker' ? 'docker' : 'pm2';
    const currentMaintenance = 'maintenanceMode' in existing ? !!existing.maintenanceMode : false;
    const config: GameServerConfig = manager === 'pm2'
      ? {
          id,
          name: body.name,
          type: body.type,
          category: body.category ?? existing.category ?? 'game_server',
          ip: body.ip,
          port: parseInt(body.port, 10),
          manager: 'pm2',
          autoReboot: !!body.autoReboot,
          rebootTime: body.autoReboot && body.rebootTime ? body.rebootTime : null,
          stoppedAt: existing.stoppedAt,
          maintenanceMode: body.maintenanceMode !== undefined ? !!body.maintenanceMode : currentMaintenance,
          pm2Name: body.pm2Name,
          logPath: body.logPath ?? null,
          path: body.path ?? null,
          startCommand: body.startCommand || `pm2 restart ${body.pm2Name}`,
          pidFile: body.pidFile || undefined
        }
      : {
          id,
          name: body.name,
          type: body.type,
          category: body.category ?? existing.category ?? 'game_server',
          ip: body.ip,
          port: parseInt(body.port, 10),
          manager: 'docker',
          autoReboot: !!body.autoReboot,
          rebootTime: body.autoReboot && body.rebootTime ? body.rebootTime : null,
          stoppedAt: existing.stoppedAt,
          maintenanceMode: body.maintenanceMode !== undefined ? !!body.maintenanceMode : currentMaintenance,
          containerName: body.containerName,
          image: body.image,
          volumesPath: body.volumesPath,
          env: typeof body.env === 'object' ? body.env : (body.env ? JSON.parse(body.env) : undefined)
        };

    await upsertGameServer(config);
    removeCronJob(id);
    if (config.autoReboot && config.rebootTime) createCronJob(id, config);

    await auditService.logFromRequest(req, 'server:admin_update', 'server', id, { serverName: config.name }, true);
    res.json({ success: true, data: { server: config }, message: 'Serveur modifié' });
  } catch (err: any) {
    console.error('[Game Servers] Erreur modification:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/game-servers/:id (Admin) - Supprimer un serveur
router.delete('/:id', isAuth, checkPermission('server', 'admin_manage'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await prisma.gameServer.findUnique({ where: { serverId: id } });
    if (!existing) return res.status(404).json({ success: false, error: 'Serveur non trouvé' });

    removeCronJob(id);
    await prisma.gameServer.delete({ where: { serverId: id } });

    await auditService.logFromRequest(req, 'server:admin_delete', 'server', id, { serverName: existing.name }, true);
    res.json({ success: true, message: 'Serveur supprimé' });
  } catch (err: any) {
    console.error('[Game Servers] Erreur suppression:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/game-servers/maintenance/:id - Toggle mode maintenance (évite conflit avec /:id/:action)
router.post('/maintenance/:id', isAuth, checkPermissionAny([['server', 'maintenance'], ['server', 'admin_manage']]), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { enabled } = req.body;
    let existing = await prisma.gameServer.findUnique({ where: { serverId: id } });
    if (!existing && /^[a-f0-9]{24}$/i.test(id)) {
      existing = await prisma.gameServer.findFirst({ where: { id } });
    }
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Serveur non trouvé' });
    }
    const serverId = existing.serverId;

    await updateGameServerConfig(serverId, { maintenanceMode: !!enabled });
    await auditService.logFromRequest(req, 'server:maintenance_toggle', 'server', serverId, {
      serverName: existing.name,
      maintenanceMode: !!enabled
    }, true);
    res.json({ success: true, maintenanceMode: !!enabled, message: enabled ? 'Mode maintenance activé' : 'Mode maintenance désactivé' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/game-servers - Récupérer la liste des serveurs (view_details ou manage)
router.get('/', isAuth, checkPermissionAny([['server', 'view_details'], ['server', 'admin_view']]), async (req: Request, res: Response) => {
  try {
    const serversConfig = await loadGameServersConfig();
    res.json({
      success: true,
      data: { servers: serversConfig }
    });
  } catch (err: any) {
    console.error('[Game Servers] Erreur récupération serveurs:', err);
    res.json({ success: false, error: err.message });
  }
});

const LOGS_TAIL_LINES = 250;

/** Supprime tous les codes couleur ANSI (ex: [32m, [39m, [0m) */
function stripAnsiCodes(text: string): string {
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\[\d+m/g, '');
}

/** Fusionne out et err par timestamp puis retourne les N dernières lignes */
function mergeLogLines(outLines: string[], errLines: string[]): string {
  const entries: { line: string; ts: number }[] = [];
  let idx = 0;
  const tsRegex = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?)/;

  outLines.forEach((l) => {
    const m = l.match(tsRegex);
    entries.push({ line: l, ts: m ? new Date(m[1]).getTime() : idx++ });
  });
  errLines.forEach((l) => {
    const m = l.match(tsRegex);
    entries.push({ line: l, ts: m ? new Date(m[1]).getTime() : idx++ });
  });

  entries.sort((a, b) => a.ts - b.ts);
  return entries.slice(-LOGS_TAIL_LINES).map((e) => e.line).join('\n');
}

// GET /api/game-servers/:id/logs - 250 dernières lignes (tail + fusion out/err + strip ANSI) - logs:view ou server:manage
router.get('/:id/logs', isAuth, checkPermissionAny([['logs', 'view'], ['server', 'manage']]), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const serversConfig = await loadGameServersConfig();
    const serverConfig = serversConfig.find((s) => s.id === id);

    if (!serverConfig) {
      return res.status(404).json({ success: false, error: 'Serveur non trouvé' });
    }

    let logs = '';

    if (isPM2Server(serverConfig)) {
      const fs = await import('fs');
      const pm2Name = serverConfig.pm2Name;
      if (!pm2Name) {
        return res.status(400).json({ success: false, error: 'pm2Name non configuré pour cette entité' });
      }
      let logPath: string;
      let errPath: string;
      try {
        const processInfo = await PM2Service.describe(pm2Name);
        if (!processInfo?.[0]?.pm2_env?.pm_out_log_path) {
          return res.status(404).json({
            success: false,
            error: `Processus PM2 "${pm2Name}" non trouvé ou non démarré. Démarrez-le pour accéder aux logs.`
          });
        }
        logPath = processInfo[0].pm2_env.pm_out_log_path;
        errPath = processInfo[0].pm2_env.pm_err_log_path || logPath.replace(/-out\.log$/, '-error.log');
      } catch (err: any) {
        return res.status(404).json({
          success: false,
          error: `Erreur PM2 pour "${pm2Name}": ${err?.message || 'Processus non trouvé'}`
        });
      }

      const runTail = async (p: string): Promise<string[]> => {
        if (!p || !fs.existsSync(p)) return [];
        try {
          const { stdout } = await execFileAsync('tail', ['-n', String(LOGS_TAIL_LINES), p], { timeout: 5000 });
          return (stdout || '').split('\n').filter((l) => l.trim());
        } catch {
          return [];
        }
      };

      const outLines = await runTail(logPath);
      const errLines = errPath !== logPath ? await runTail(errPath) : [];
      const merged = mergeLogLines(outLines, errLines);
      logs = stripAnsiCodes(merged || '');
      if (!logs && !outLines.length && !errLines.length) {
        logs = `Fichier de logs non trouvé: ${logPath}`;
      }
    } else if (isDockerServer(serverConfig)) {
      await DockerService.initialize();
      if (!DockerService.isAvailable) {
        return res.status(503).json({ success: false, error: 'Docker non disponible' });
      }
      logs = stripAnsiCodes(await DockerService.getLogs(serverConfig, { tail: LOGS_TAIL_LINES }));
    } else {
      return res.status(400).json({ success: false, error: 'Type de serveur non supporté pour les logs' });
    }

    res.json({ success: true, data: { logs } });
  } catch (err: any) {
    console.error('[Game Servers] Erreur récupération logs:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/game-servers/:id/metrics/history - Historique CPU/RAM des 24h (dashboard:view_metrics ou server:manage)
router.get('/:id/metrics/history', isAuth, checkPermissionAny([['dashboard', 'view_metrics'], ['server', 'manage']]), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const serversConfig = await loadGameServersConfig();
    const exists = serversConfig.some((s) => s.id === id);
    if (!exists) {
      return res.status(404).json({ success: false, error: 'Serveur non trouvé' });
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await (prisma as any).serverMetrics.findMany({
      where: { serverId: id, timestamp: { gte: since } },
      orderBy: { timestamp: 'asc' }
    });

    const data = rows.map((r: { timestamp: Date; cpuUsage: number; ramUsage: number }) => ({
      timestamp: r.timestamp.getTime(),
      cpuUsage: r.cpuUsage,
      ramUsage: r.ramUsage
    }));

    res.json({ success: true, data });
  } catch (err: any) {
    console.error('[Game Servers] Erreur historique métriques:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/:id/auto-reboot', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'configure']]), async (req: Request, res: Response) => {
  const { id } = req.params;
  const { enabled, time } = req.body;

  const serversConfig = await loadGameServersConfig();
  const serverIndex = serversConfig.findIndex((s: any) => s.id === id);

  if (serverIndex === -1) {
    return res.json({ success: false, error: 'Serveur non trouvé' });
  }

  const serverConfig = serversConfig[serverIndex];

  if (enabled) {
    if (!time || !/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(time)) {
      return res.json({ success: false, error: 'Format d\'heure invalide (HH:MM requis)' });
    }
    serverConfig.autoReboot = true;
    serverConfig.rebootTime = time;
  } else {
    serverConfig.autoReboot = false;
    serverConfig.rebootTime = null;
  }

  if (!(await saveGameServersConfig(serversConfig))) {
    return res.json({ success: false, error: 'Erreur lors de la sauvegarde' });
  }

  if (enabled) {
    createCronJob(id, serverConfig);
  } else {
    removeCronJob(id);
  }

  // Logger la configuration
  await auditService.logFromRequest(
    req,
    'server:configure',
    'server',
    id,
    {
      description: 'Configuration d\'un serveur de jeu',
      serverId: id,
      serverName: serverConfig.name,
      config: {
        autoReboot: enabled,
        rebootTime: enabled ? time : null
      }
    },
    true
  );

  res.json({
    success: true,
    message: enabled ? `Reboot automatique activé à ${time}` : 'Reboot automatique désactivé'
  });
});

// POST /api/game-servers/:id/cleanup - Nettoyer les logs d'un serveur
router.post('/:id/cleanup', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  const { id } = req.params;

  const serversConfig = await loadGameServersConfig();
  const serverConfig = serversConfig.find((s) => s.id === id);

  if (!serverConfig) {
    return res.json({ success: false, error: 'Serveur non trouvé' });
  }

  try {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    
    let cleanupCommand = '';
    let description = '';

    // Déterminer la commande selon le type de serveur
    if (isPM2Server(serverConfig)) {
      // PM2 : Flush les logs du process
      cleanupCommand = `pm2 flush ${serverConfig.pm2Name}`;
      description = `Nettoyage des logs PM2 (${serverConfig.pm2Name})`;
      console.log(`🧹 [Cleanup PM2] Exécution: ${cleanupCommand}`);
    } else if (isDockerServer(serverConfig)) {
      // Docker : Récupérer l'ID du conteneur et vider son log JSON
      const containerName = serverConfig.containerName;
      cleanupCommand = `docker inspect --format='{{.LogPath}}' ${containerName} | xargs -I {} sh -c 'echo "" > {}'`;
      description = `Nettoyage des logs Docker (${containerName})`;
      console.log(`🧹 [Cleanup Docker] Exécution: ${cleanupCommand}`);
    } else {
      return res.json({ success: false, error: 'Type de serveur non supporté pour le nettoyage' });
    }

    // Exécuter la commande
    const { stdout, stderr } = await execAsync(cleanupCommand);
    
    if (stderr && !stderr.includes('Warning')) {
      console.warn(`⚠️ [Cleanup] Avertissement:`, stderr);
    }
    
    console.log(`✅ [Cleanup] Succès pour ${serverConfig.name}`);
    if (stdout) console.log(`📤 [Cleanup] Output:`, stdout.trim());
    
    // Logger l'action de nettoyage
    await auditService.logFromRequest(
      req,
      'server:cleanup',
      'server',
      id,
      {
        description,
        serverId: id,
        serverName: serverConfig.name,
        serverType: serverConfig.type,
        command: cleanupCommand
      },
      true
    );

    res.json({ 
      success: true, 
      message: `Logs nettoyés avec succès sur ${serverConfig.name}` 
    });
  } catch (err: any) {
    console.error(`❌ [Cleanup] Erreur nettoyage ${serverConfig.name}:`, err);
    res.json({ success: false, error: err.message || 'Erreur lors du nettoyage' });
  }
});

router.post('/:id/:action', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'start'], ['server', 'stop'], ['server', 'restart']]), async (req: Request, res: Response) => {
  const { id, action } = req.params;

  const serversConfig = await loadGameServersConfig();
  const serverConfig = serversConfig.find((s) => s.id === id);

  if (!serverConfig) {
    return res.json({ success: false, error: 'Serveur non trouvé' });
  }

  const { permissionService } = await import('../services/permissionService');

  // En mode maintenance, seuls les utilisateurs avec server:maintenance peuvent start/stop/restart
  if (serverConfig.maintenanceMode) {
    const hasMaintenance = await permissionService.userHasPermission(req.user!.id, 'server', 'maintenance');
    if (!hasMaintenance) {
      return res.status(403).json({ success: false, error: 'Serveur en maintenance. Permission server:maintenance requise.' });
    }
  }

  // Valider l'action
  if (!['start', 'stop', 'restart'].includes(action)) {
    return res.json({ success: false, error: 'Action non valide' });
  }

  // Vérifier la permission spécifique à l'action
  const hasActionPerm = await permissionService.userHasPermission(req.user!.id, 'server', action as 'start' | 'stop' | 'restart')
    || await permissionService.userHasPermission(req.user!.id, 'server', 'manage');
  if (!hasActionPerm) {
    return res.status(403).json({ success: false, error: `Permission server:${action} requise` });
  }

  try {
    // Gérer les serveurs PM2
    if (isPM2Server(serverConfig)) {
      if (!PM2Service.isConnected()) {
        return res.status(503).json({ success: false, error: 'PM2 non disponible en développement local' });
      }

      if (action === 'start') {
        if ((serverConfig.category || 'game_server') === 'bot') {
          await PM2Service.flush(serverConfig.pm2Name);
        }
        await PM2Service.start(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
        (serverConfig as any).stoppedAt = null;
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger le démarrage
        await auditService.logFromRequest(
          req,
          'server:start',
          'server',
          id,
          {
            description: 'Démarrage d\'un serveur de jeu (PM2)',
            serverId: id,
            serverName: serverConfig.name
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} démarré avec succès` });
      } else if (action === 'stop') {
        await PM2Service.stop(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
        if ((serverConfig.category || 'game_server') === 'bot') {
          await PM2Service.flush(serverConfig.pm2Name);
        }
        (serverConfig as any).stoppedAt = Date.now();
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger l'arrêt
        await auditService.logFromRequest(
          req,
          'server:stop',
          'server',
          id,
          {
            description: 'Arrêt d\'un serveur de jeu (PM2)',
            serverId: id,
            serverName: serverConfig.name
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} arrêté avec succès` });
      } else if (action === 'restart') {
        if ((serverConfig.category || 'game_server') === 'bot') {
          await PM2Service.flush(serverConfig.pm2Name);
        }
        await PM2Service.restart(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
        (serverConfig as any).stoppedAt = null;
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger le redémarrage
        await auditService.logFromRequest(
          req,
          'server:restart',
          'server',
          id,
          {
            description: 'Redémarrage d\'un serveur de jeu (PM2)',
            serverId: id,
            serverName: serverConfig.name
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} redémarré avec succès` });
      }
    }
    // Gérer les serveurs Docker
    else if (isDockerServer(serverConfig)) {
      // Vérifier si Docker est disponible avant d'essayer de l'utiliser
      if (!DockerService.isAvailable) {
        // Essayer d'initialiser une dernière fois
        await DockerService.initialize();
        
        // Si toujours pas disponible, retourner une erreur 400
        if (!DockerService.isAvailable) {
          return res.status(400).json({ success: false, error: "Docker n'est pas prêt sur le VPS" });
        }
      }

      if (action === 'start') {
        await DockerService.startServer(serverConfig);
        (serverConfig as any).stoppedAt = null;
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger le démarrage
        await auditService.logFromRequest(
          req,
          'server:start',
          'server',
          id,
          {
            description: 'Démarrage d\'un serveur de jeu (Docker)',
            serverId: id,
            serverName: serverConfig.name,
            containerName: serverConfig.containerName
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} démarré avec succès` });
      } else if (action === 'stop') {
        await DockerService.stopServer(serverConfig);
        (serverConfig as any).stoppedAt = Date.now();
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger l'arrêt
        await auditService.logFromRequest(
          req,
          'server:stop',
          'server',
          id,
          {
            description: 'Arrêt d\'un serveur de jeu (Docker)',
            serverId: id,
            serverName: serverConfig.name,
            containerName: serverConfig.containerName
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} arrêté avec succès` });
      } else if (action === 'restart') {
        await DockerService.restartServer(serverConfig);
        (serverConfig as any).stoppedAt = null;
        const serverIndex = serversConfig.findIndex((s: any) => s.id === id);
        if (serverIndex !== -1) {
          serversConfig[serverIndex] = serverConfig;
          await saveGameServersConfig(serversConfig);
        }
        
        // Logger le redémarrage
        await auditService.logFromRequest(
          req,
          'server:restart',
          'server',
          id,
          {
            description: 'Redémarrage d\'un serveur de jeu (Docker)',
            serverId: id,
            serverName: serverConfig.name,
            containerName: serverConfig.containerName
          },
          true
        );
        
        emitEntityStatusUpdate(req, id, (serverConfig.category || 'game_server') === 'bot' ? 'bot' : 'server', action);
        res.json({ success: true, message: `${serverConfig.name} redémarré avec succès` });
      }
    } else {
      return res.json({ success: false, error: 'Type de serveur non supporté' });
    }
  } catch (err: any) {
    console.error(`Erreur ${action} serveur:`, err);
    await auditService.logFromRequest(req, `server:${action}`, 'server', id, null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// Initialiser les tâches cron au démarrage
async function initializeCronJobs() {
  const serversConfig = await loadGameServersConfig();
  serversConfig.forEach((server) => {
    if (server.autoReboot && server.rebootTime) {
      createCronJob(server.id, server);
    }
  });
  console.log(`${activeCronJobs.size} tâche(s) cron initialisée(s) pour les serveurs de jeu`);
}

// Initialiser après un délai pour laisser PM2 se connecter
setTimeout(() => {
  initializeCronJobs();
}, 2000);

export default router;

