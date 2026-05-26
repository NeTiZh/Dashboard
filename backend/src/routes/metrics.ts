import { Router, Request, Response } from 'express';
import { isAuth, checkPermission } from '../middleware/auth';
import { PM2Service } from '../services/pm2Service';
import si from 'systeminformation';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { auditService } from '../services/auditService';
import { Bot, SystemInfo, GameServer } from '../types';

const router = Router();

function calculateDirSize(dirPath: string): number {
  let totalSize = 0;
  try {
    if (!fs.existsSync(dirPath)) return 0;
    const items = fs.readdirSync(dirPath);
    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      try {
        const itemStats = fs.statSync(itemPath);
        if (itemStats.isDirectory()) {
          totalSize += calculateDirSize(itemPath);
        } else {
          totalSize += itemStats.size;
        }
      } catch (e) {
        // Ignorer
      }
    }
  } catch (e) {
    // Ignorer
  }
  return totalSize;
}

function calculateBotDiskUsage(botPath: string | null): number {
  if (!botPath || !fs.existsSync(botPath)) return 0;
  try {
    return Math.round(calculateDirSize(botPath) / 1024 / 1024);
  } catch (err) {
    return 0;
  }
}

import { loadGameServersConfig, saveGameServersConfig, type GameServerConfig, isPM2Server, isDockerServer } from '../utils/gameServersConfig';
import { DockerService } from '../services/dockerService';
import { checkTcpPortWithRetries } from '../utils/tcpPing';

import { isManualStatus } from '../utils/serverStatus';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export async function getGameServerStats(serverConfig: GameServerConfig, system: SystemInfo | null): Promise<GameServer> {
  const maxRam = system?.memory?.totalMB || serverConfig.maxRam || 0;
  const diskTotal = system?.disk?.sizeMB || serverConfig.maxDisk || 0;

  // Si un statut manuel est défini, il prend TOUJOURS le dessus sur les statuts automatiques
  const manualStatus = serverConfig.status;
  if (manualStatus && isManualStatus(manualStatus)) {
    // Si le serveur a un pm2Name, on peut quand même récupérer les métriques
    let cpu = 0;
    let memory = 0;
    let pid: number | null = null;
    let restarts = 0;
    let uptime = 0;
    
    // Récupérer les métriques selon le type de manager
    if (isPM2Server(serverConfig) && PM2Service.isConnected()) {
      try {
        const processInfo = await PM2Service.describe(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
        if (processInfo && processInfo.length > 0) {
          const info = processInfo[0];
          cpu = info.monit?.cpu ?? 0;
          memory = info.monit?.memory ? Math.round(info.monit.memory / 1024 / 1024) : 0;
          pid = info.pid || null;
          restarts = info.pm2_env?.restart_time ?? 0;
          if (info.pm2_env?.pm_uptime) {
            uptime = Date.now() - info.pm2_env.pm_uptime;
          }
        }
      } catch (err) {
        // Ignorer les erreurs PM2, on utilise le statut manuel quand même
      }
    } else if (isDockerServer(serverConfig)) {
      try {
        await DockerService.initialize();
        if (!DockerService.isAvailable) {
          // Docker non disponible, utiliser les valeurs par défaut
          cpu = 0;
          memory = 0;
          pid = null;
          restarts = 0;
          uptime = 0;
        } else {
          const dockerStats = await DockerService.getStats(serverConfig);
          cpu = dockerStats.cpu;
          memory = dockerStats.memory;
          pid = dockerStats.pid;
          // Pour Docker, on ne peut pas facilement récupérer les restarts et l'uptime
          // On pourrait utiliser container.inspect() pour obtenir StartedAt
          if (dockerStats.status === 'running') {
            try {
              const container = await DockerService.getContainer(serverConfig.containerName);
              if (container) {
                const containerInfo = await container.inspect();
                if (containerInfo.State.StartedAt) {
                  uptime = Date.now() - new Date(containerInfo.State.StartedAt).getTime();
                }
                // Compter les restarts depuis le conteneur
                restarts = containerInfo.RestartCount || 0;
              }
            } catch (err) {
              // Ignorer
            }
          }
        }
      } catch (err) {
        // Ignorer les erreurs Docker, on utilise le statut manuel quand même
        cpu = 0;
        memory = 0;
        pid = null;
        restarts = 0;
        uptime = 0;
      }
    }
    
    // Calculer l'utilisation disque selon le type de manager
    let diskUsed = 0;
    const serverPath = isPM2Server(serverConfig) ? serverConfig.path : (isDockerServer(serverConfig) ? serverConfig.volumesPath : null);
    if (serverPath && fs.existsSync(serverPath)) {
      try {
        diskUsed = Math.round(calculateDirSize(serverPath) / 1024 / 1024);
      } catch (err) {
        // Ignorer
      }
    }
    
    return {
      id: serverConfig.id,
      name: serverConfig.name,
      type: serverConfig.type,
      category: serverConfig.category || 'game_server',
      ip: serverConfig.ip,
      port: serverConfig.port,
      status: manualStatus, // Le statut manuel prend toujours le dessus
      cpu,
      memory,
      maxRam,
      diskUsed,
      diskTotal,
      uptime,
      pid,
      restarts,
      autoReboot: serverConfig.autoReboot || false,
      rebootTime: serverConfig.rebootTime || null,
      maintenanceMode: serverConfig.maintenanceMode || false
    };
  }

  // Pas de statut manuel, on utilise Health Check (process + TCP ping)
  const stats: GameServer = {
    id: serverConfig.id,
    name: serverConfig.name,
    type: serverConfig.type,
    category: serverConfig.category || 'game_server',
    ip: serverConfig.ip,
    port: serverConfig.port,
    status: 'offline',
    cpu: 0,
    memory: 0,
    maxRam,
    diskUsed: 0,
    diskTotal,
    uptime: 0,
    pid: null,
    restarts: 0,
    autoReboot: serverConfig.autoReboot || false,
    rebootTime: serverConfig.rebootTime || null,
    maintenanceMode: serverConfig.maintenanceMode || false
  };

  // Récupérer les métriques selon le type de manager
  if (isPM2Server(serverConfig) && PM2Service.isConnected()) {
    try {
      const processInfo = await PM2Service.describe(serverConfig.pm2Name); // Type guard garantit que pm2Name existe
      if (processInfo && processInfo.length > 0) {
        const info = processInfo[0];
        stats.status = info.pm2_env?.status || 'offline';
        stats.cpu = info.monit ? info.monit.cpu : 0;
        stats.memory = info.monit?.memory ? Math.round(info.monit.memory / 1024 / 1024) : 0;
        stats.pid = info.pid || null;
        
        if (stats.status === 'online' || stats.status === 'launching') {
          stats.uptime = info.pm2_env?.pm_uptime ? Date.now() - info.pm2_env.pm_uptime : 0;
          stats.stoppedAt = serverConfig.stoppedAt || null;
          if (serverConfig.stoppedAt) {
            serverConfig.stoppedAt = null;
            const serversConfig = await loadGameServersConfig();
            const serverIndex = serversConfig.findIndex((s: any) => s.id === serverConfig.id);
            if (serverIndex !== -1) {
              serversConfig[serverIndex].stoppedAt = null;
              await saveGameServersConfig(serversConfig);
            }
          }
        } else {
          stats.uptime = 0;
          if (serverConfig.stoppedAt) {
            stats.stoppedAt = serverConfig.stoppedAt;
          } else {
            stats.stoppedAt = Date.now();
            const serversConfig = await loadGameServersConfig();
            const serverIndex = serversConfig.findIndex((s: any) => s.id === serverConfig.id);
            if (serverIndex !== -1) {
              serversConfig[serverIndex].stoppedAt = Date.now();
              await saveGameServersConfig(serversConfig);
            }
          }
        }
        
        stats.restarts = info.pm2_env?.restart_time || 0;
      } else {
        stats.stoppedAt = Date.now();
      }
    } catch (err) {
      stats.stoppedAt = Date.now();
    }
  } else if (isDockerServer(serverConfig)) {
    try {
      await DockerService.initialize();
      if (!DockerService.isAvailable) {
        // Docker non disponible, laisser les stats par défaut (offline)
        stats.stoppedAt = Date.now();
        return stats;
      }
      const dockerStats = await DockerService.getStats(serverConfig);
      
      // Mapper le statut Docker vers le format GameServer
      if (dockerStats.status === 'running') {
        stats.status = 'online';
        stats.cpu = dockerStats.cpu;
        stats.memory = dockerStats.memory;
        stats.pid = dockerStats.pid;
        
        // Récupérer l'uptime et les restarts depuis container.inspect()
        try {
          const container = await DockerService.getContainer(serverConfig.containerName);
          if (container) {
            const containerInfo = await container.inspect();
            if (containerInfo.State.StartedAt) {
              stats.uptime = Date.now() - new Date(containerInfo.State.StartedAt).getTime();
            }
            stats.restarts = containerInfo.RestartCount || 0;
          }
        } catch (err) {
          // Ignorer
        }
        
        stats.stoppedAt = serverConfig.stoppedAt || null;
        if (serverConfig.stoppedAt) {
          serverConfig.stoppedAt = null;
          const serversConfig = await loadGameServersConfig();
          const serverIndex = serversConfig.findIndex((s: any) => s.id === serverConfig.id);
          if (serverIndex !== -1) {
            serversConfig[serverIndex].stoppedAt = null;
            saveGameServersConfig(serversConfig);
          }
        }
      } else {
        stats.status = 'offline';
        stats.cpu = 0;
        stats.memory = 0;
        stats.uptime = 0;
        stats.pid = dockerStats.pid;
        stats.restarts = 0;
        
        if (serverConfig.stoppedAt) {
          stats.stoppedAt = serverConfig.stoppedAt;
        } else {
          stats.stoppedAt = Date.now();
          const serversConfig = await loadGameServersConfig();
          const serverIndex = serversConfig.findIndex((s: any) => s.id === serverConfig.id);
          if (serverIndex !== -1) {
            serversConfig[serverIndex].stoppedAt = Date.now();
            saveGameServersConfig(serversConfig);
          }
        }
      }
    } catch (err) {
      console.error(`Erreur récupération stats Docker pour ${serverConfig.name}:`, err);
      stats.status = 'offline';
      stats.stoppedAt = Date.now();
    }
  } else {
    stats.stoppedAt = Date.now();
  }

  // Calculer l'utilisation disque selon le type de manager
  const serverPath = isPM2Server(serverConfig) ? serverConfig.path : (isDockerServer(serverConfig) ? serverConfig.volumesPath : null);
  if (serverPath && fs.existsSync(serverPath)) {
    try {
      stats.diskUsed = Math.round(calculateDirSize(serverPath) / 1024 / 1024);
    } catch (err) {
      // Ignorer
    }
  }

  // Pour les bots : PM2 est la source de vérité, pas de TCP check (évite 45s de latence)
  const isBot = (serverConfig.category || 'game_server') === 'bot';
  if (isBot) {
    // online / launching = considéré actif immédiatement
    return stats;
  }

  // Health Check pour serveurs de jeu (TCP + uptime)
  const processRunning = stats.status === 'online' || stats.status === 'launching';
  const UPTIME_ONLINE_THRESHOLD_MS = 45000; // 45 secondes

  if (processRunning) {
    const tcpResult = await checkTcpPortWithRetries(serverConfig.ip || '127.0.0.1', serverConfig.port || 0);
    const uptimeMs = stats.uptime || 0;

    if (tcpResult.success) {
      stats.status = 'online';
    } else if (uptimeMs >= UPTIME_ONLINE_THRESHOLD_MS) {
      stats.status = 'online';
      console.log(`[HealthCheck] ${serverConfig.name}: TCP ping échoué (${tcpResult.reason || 'unknown'}) mais uptime ${Math.round(uptimeMs / 1000)}s > 45s → online`);
    } else {
      stats.status = 'starting';
      console.log(`[HealthCheck] ${serverConfig.name}: TCP ping échoué (${tcpResult.reason || 'unknown'}), uptime ${Math.round(uptimeMs / 1000)}s < 45s → starting`);
    }
  }

  return stats;
}

router.get('/', isAuth, async (req: Request, res: Response) => {
  try {
    const [cpu, mem, fsSize, load, network] = await Promise.all([
      si.cpu(),
      si.mem(),
      si.fsSize(),
      si.currentLoad(),
      si.networkStats()
    ]);

    const system: SystemInfo = {
      cpu: {
        manufacturer: cpu.manufacturer,
        brand: cpu.brand,
        cores: cpu.cores,
        physicalCores: cpu.physicalCores,
        speed: cpu.speed,
        usage: load.currentLoad || 0
      },
      memory: {
        total: Math.round(mem.total / 1024 / 1024 / 1024 * 100) / 100,
        used: Math.round(mem.used / 1024 / 1024 / 1024 * 100) / 100,
        free: Math.round(mem.free / 1024 / 1024 / 1024 * 100) / 100,
        usage: Math.round((mem.used / mem.total) * 100 * 100) / 100,
        totalMB: Math.round(mem.total / 1024 / 1024)
      },
      disk: fsSize[0] ? {
        fs: fsSize[0].fs,
        type: fsSize[0].type,
        size: Math.round(fsSize[0].size / 1024 / 1024 / 1024 * 100) / 100,
        used: Math.round(fsSize[0].used / 1024 / 1024 / 1024 * 100) / 100,
        usedMB: Math.round(fsSize[0].used / 1024 / 1024),
        available: Math.round(fsSize[0].available / 1024 / 1024 / 1024 * 100) / 100,
        usage: Math.round((fsSize[0].used / fsSize[0].size) * 100 * 100) / 100,
        sizeMB: Math.round(fsSize[0].size / 1024 / 1024)
      } : null,
      network: network[0] ? {
        iface: network[0].iface,
        rx_bytes: network[0].rx_bytes,
        tx_bytes: network[0].tx_bytes,
        rx_sec: network[0].rx_sec || 0,
        tx_sec: network[0].tx_sec || 0
      } : null
    };

    const serversConfig = await loadGameServersConfig();

    // Entités avec category=bot : utilisent getGameServerStats (format Bot-like)
    const botConfigs = serversConfig.filter((s: any) => (s.category || 'game_server') === 'bot');
    const bots: Bot[] = await Promise.all(
      botConfigs.map(async (botConfig: any) => {
        const stats = await getGameServerStats(botConfig, system);
        const pm2Name = isPM2Server(botConfig) ? botConfig.pm2Name : null;
        let diskUsed = 0;
        const botPath = isPM2Server(botConfig) ? botConfig.path : null;
        if (botPath && fs.existsSync(botPath)) {
          diskUsed = calculateBotDiskUsage(botPath);
        } else if (pm2Name && PM2Service.isConnected()) {
          try {
            const proc = await PM2Service.describe(pm2Name);
            if (proc?.[0]?.pm2_env) {
              let p = proc[0].pm2_env.pm_cwd || null;
              if (!p && proc[0].pm2_env.pm_exec_path) p = path.dirname(proc[0].pm2_env.pm_exec_path);
              diskUsed = p ? calculateBotDiskUsage(p) : 0;
            }
          } catch {
            // Ignorer
          }
        }
        const pm2LogsBase = path.join(os.homedir() || '/home/ubuntu', '.pm2', 'logs');
        return {
          id: botConfig.id,
          name: pm2Name || botConfig.name,
          status: stats.status || 'offline',
          cpu: stats.cpu ?? 0,
          memory: stats.memory ?? 0,
          uptime: stats.uptime ?? 0,
          restarts: stats.restarts,
          pid: stats.pid,
          diskUsed,
          diskTotal: system.disk ? system.disk.sizeMB : 0,
          maxRam: system.memory ? system.memory.totalMB : 0,
          outLogPath: pm2Name ? path.join(pm2LogsBase, `${pm2Name}-out.log`) : undefined,
          errorLogPath: pm2Name ? path.join(pm2LogsBase, `${pm2Name}-error.log`) : undefined
        };
      })
    );

    // Serveurs de jeu et outils (category != bot)
    const gameServerConfigs = serversConfig.filter((s: any) => (s.category || 'game_server') !== 'bot');
    const gameServers = await Promise.all(
      gameServerConfigs.map((config: any) => getGameServerStats(config, system))
    );

    res.json({ bots, gameServers, system, uptime: Math.floor(process.uptime() * 1000) });
  } catch (err: any) {
    console.error('Erreur métriques:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/metrics/disk-analysis - Analyser l'espace disque pour trouver les plus gros répertoires
router.get('/disk-analysis', isAuth, checkPermission('vps', 'view'), async (req: Request, res: Response) => {
  try {
    // Répertoires à analyser
    const directoriesToCheck = [
      '/home/ubuntu',
      '/var',
      '/usr',
      '/opt',
      '/tmp',
      '/root',
      '/home',
      '/var/log',
      '/var/lib',
      '/var/cache'
    ];

    const results: Array<{
      path: string;
      sizeBytes: number;
      sizeMB: number;
      sizeGB: number;
      exists: boolean;
      error?: string;
    }> = [];

    // Analyser chaque répertoire avec du -sb (taille en bytes)
    for (const dirPath of directoriesToCheck) {
      try {
        if (!fs.existsSync(dirPath)) {
          results.push({
            path: dirPath,
            sizeBytes: 0,
            sizeMB: 0,
            sizeGB: 0,
            exists: false
          });
          continue;
        }

        // Utiliser du pour obtenir la taille rapidement
        const { stdout } = await execAsync(`du -sb "${dirPath}" 2>/dev/null || echo "0"`);
        const sizeBytes = parseInt(stdout.trim().split('\t')[0] || '0', 10);
        
        if (isNaN(sizeBytes)) {
          // Fallback: utiliser calculateDirSize si du échoue
          const size = calculateDirSize(dirPath);
          results.push({
            path: dirPath,
            sizeBytes: size,
            sizeMB: Math.round(size / 1024 / 1024),
            sizeGB: Math.round((size / 1024 / 1024 / 1024) * 100) / 100,
            exists: true
          });
        } else {
          results.push({
            path: dirPath,
            sizeBytes,
            sizeMB: Math.round(sizeBytes / 1024 / 1024),
            sizeGB: Math.round((sizeBytes / 1024 / 1024 / 1024) * 100) / 100,
            exists: true
          });
        }
      } catch (err: any) {
        results.push({
          path: dirPath,
          sizeBytes: 0,
          sizeMB: 0,
          sizeGB: 0,
          exists: false,
          error: err.message
        });
      }
    }

    // Analyser les sous-répertoires de /home/ubuntu pour plus de détails
    const homeUbuntuSubdirs: Array<{
      path: string;
      sizeBytes: number;
      sizeMB: number;
      sizeGB: number;
      exists: boolean;
    }> = [];

    if (fs.existsSync('/home/ubuntu')) {
      try {
        const subdirs = fs.readdirSync('/home/ubuntu');
        for (const subdir of subdirs) {
          const subdirPath = path.join('/home/ubuntu', subdir);
          try {
            const stats = fs.statSync(subdirPath);
            if (stats.isDirectory()) {
              try {
                const { stdout } = await execAsync(`du -sb "${subdirPath}" 2>/dev/null || echo "0"`);
                const sizeBytes = parseInt(stdout.trim().split('\t')[0] || '0', 10);
                
                if (!isNaN(sizeBytes) && sizeBytes > 0) {
                  homeUbuntuSubdirs.push({
                    path: subdirPath,
                    sizeBytes,
                    sizeMB: Math.round(sizeBytes / 1024 / 1024),
                    sizeGB: Math.round((sizeBytes / 1024 / 1024 / 1024) * 100) / 100,
                    exists: true
                  });
                } else {
                  // Fallback
                  const size = calculateDirSize(subdirPath);
                  if (size > 0) {
                    homeUbuntuSubdirs.push({
                      path: subdirPath,
                      sizeBytes: size,
                      sizeMB: Math.round(size / 1024 / 1024),
                      sizeGB: Math.round((size / 1024 / 1024 / 1024) * 100) / 100,
                      exists: true
                    });
                  }
                }
              } catch (err) {
                // Ignorer les erreurs d'accès
              }
            }
          } catch (err) {
            // Ignorer
          }
        }
      } catch (err) {
        // Ignorer
      }
    }

    // Trier par taille décroissante
    results.sort((a, b) => b.sizeBytes - a.sizeBytes);
    homeUbuntuSubdirs.sort((a, b) => b.sizeBytes - a.sizeBytes);

    // Obtenir l'espace disque total
    const fsInfo = await si.fsSize();
    const rootFs = fsInfo[0];

    res.json({
      success: true,
      data: {
        system: {
          totalGB: rootFs ? Math.round((rootFs.size / 1024 / 1024 / 1024) * 100) / 100 : 0,
          usedGB: rootFs ? Math.round((rootFs.used / 1024 / 1024 / 1024) * 100) / 100 : 0,
          availableGB: rootFs ? Math.round((rootFs.available / 1024 / 1024 / 1024) * 100) / 100 : 0,
          usagePercent: rootFs ? Math.round((rootFs.used / rootFs.size) * 100 * 100) / 100 : 0
        },
        directories: results,
        homeUbuntuSubdirs: homeUbuntuSubdirs.slice(0, 20) // Top 20
      }
    });
  } catch (err: any) {
    console.error('Erreur analyse disque:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/metrics/disk-analysis/:path - Analyser le contenu détaillé d'un répertoire spécifique
router.get('/disk-analysis/:path(*)', isAuth, checkPermission('vps', 'analyze'), async (req: Request, res: Response) => {
  try {
    const dirPath = decodeURIComponent(req.params.path);
    
    // Sécurité : vérifier que le chemin est dans /home/ubuntu ou les répertoires autorisés
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => dirPath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    if (!fs.existsSync(dirPath)) {
      return res.json({
        success: false,
        error: 'Répertoire introuvable'
      });
    }

    const stats = fs.statSync(dirPath);
    if (!stats.isDirectory()) {
      return res.json({
        success: false,
        error: 'Le chemin spécifié n\'est pas un répertoire'
      });
    }

    // Analyser les sous-répertoires et fichiers
    const items: Array<{
      name: string;
      path: string;
      type: 'directory' | 'file';
      sizeBytes: number;
      sizeMB: number;
      sizeGB: number;
    }> = [];

    try {
      const entries = fs.readdirSync(dirPath);
      
      for (const entry of entries) {
        const itemPath = path.join(dirPath, entry);
        try {
          const itemStats = fs.statSync(itemPath);
          
          if (itemStats.isDirectory() || itemStats.isFile()) {
            let sizeBytes = 0;
            
            if (itemStats.isDirectory()) {
              try {
                const { stdout } = await execAsync(`du -sb "${itemPath}" 2>/dev/null || echo "0"`);
                sizeBytes = parseInt(stdout.trim().split('\t')[0] || '0', 10);
                if (isNaN(sizeBytes)) {
                  sizeBytes = calculateDirSize(itemPath);
                }
              } catch (err) {
                sizeBytes = itemStats.isDirectory() ? calculateDirSize(itemPath) : itemStats.size;
              }
            } else {
              sizeBytes = itemStats.size;
            }
            
            items.push({
              name: entry,
              path: itemPath,
              type: itemStats.isDirectory() ? 'directory' : 'file',
              sizeBytes,
              sizeMB: Math.round(sizeBytes / 1024 / 1024),
              sizeGB: Math.round((sizeBytes / 1024 / 1024 / 1024) * 100) / 100
            });
          }
        } catch (err) {
          // Ignorer les erreurs d'accès
        }
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: `Erreur lecture répertoire: ${err.message}` });
    }

    // Trier par taille décroissante
    items.sort((a, b) => b.sizeBytes - a.sizeBytes);

    // Calculer la taille totale du répertoire
    let totalBytes = 0;
    try {
      const { stdout } = await execAsync(`du -sb "${dirPath}" 2>/dev/null || echo "0"`);
      totalBytes = parseInt(stdout.trim().split('\t')[0] || '0', 10);
      if (isNaN(totalBytes)) {
        totalBytes = calculateDirSize(dirPath);
      }
    } catch (err) {
      totalBytes = calculateDirSize(dirPath);
    }

    res.json({
      success: true,
      data: {
        path: dirPath,
        totalSize: {
          sizeBytes: totalBytes,
          sizeMB: Math.round(totalBytes / 1024 / 1024),
          sizeGB: Math.round((totalBytes / 1024 / 1024 / 1024) * 100) / 100
        },
        items: items.slice(0, 100) // Limiter à 100 éléments pour éviter les surcharges
      }
    });
  } catch (err: any) {
    console.error('Erreur analyse répertoire:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/metrics/disk-analysis/:path - Supprimer un fichier ou dossier
router.delete('/disk-analysis/:path(*)', isAuth, checkPermission('vps', 'delete'), async (req: Request, res: Response) => {
  try {
    const itemPath = decodeURIComponent(req.params.path);
    
    // Sécurité : vérifier que le chemin est dans /home/ubuntu ou les répertoires autorisés
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => itemPath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    // Protection : empêcher la suppression de chemins critiques
    const criticalPaths = ['/home/ubuntu', '/home', '/var', '/usr', '/opt', '/root', '/'];
    if (criticalPaths.includes(itemPath)) {
      return res.status(403).json({ success: false, error: 'Impossible de supprimer ce répertoire système' });
    }

    if (!fs.existsSync(itemPath)) {
      return res.status(404).json({ success: false, error: 'Fichier ou dossier introuvable' });
    }

    const stats = fs.statSync(itemPath);
    const itemName = path.basename(itemPath);
    const itemType = stats.isDirectory() ? 'directory' : 'file';
    const itemSize = stats.isDirectory() ? null : stats.size;
    const lastModified = stats.mtime;
    
    try {
      if (stats.isDirectory()) {
        // Supprimer récursivement le dossier
        fs.rmSync(itemPath, { recursive: true, force: true });
      } else {
        // Supprimer le fichier
        fs.unlinkSync(itemPath);
      }
      
      // Logger la suppression réussie
      await auditService.logFromRequest(
        req,
        'vps:delete',
        'vps',
        itemPath,
        {
          description: `Suppression d'un ${itemType === 'directory' ? 'dossier' : 'fichier'}`,
          type: itemType,
          name: itemName,
          path: itemPath,
          size: itemSize,
          lastModified: lastModified.toISOString()
        },
        true
      );
      
      res.json({ 
        success: true, 
        message: `${stats.isDirectory() ? 'Dossier' : 'Fichier'} supprimé avec succès` 
      });
    } catch (deleteError: any) {
      console.error('Erreur suppression:', deleteError);
      
      // Logger l'échec de suppression
      await auditService.logFromRequest(
        req,
        'vps:delete',
        'vps',
        itemPath,
        {
          description: `Échec de suppression d'un ${itemType === 'directory' ? 'dossier' : 'fichier'}`,
          type: itemType,
          name: itemName,
          path: itemPath
        },
        false,
        deleteError.message
      );
      
      res.status(500).json({ 
        success: false, 
        error: `Erreur lors de la suppression: ${deleteError.message}` 
      });
    }
  } catch (err: any) {
    console.error('Erreur suppression fichier/dossier:', err);
    
    // Logger l'erreur générale
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(
        req,
        'vps:delete',
        'vps',
        null,
        null,
        false,
        err.message
      );
    }
    
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/metrics/disk-analysis/:path - Créer un fichier ou dossier
router.post('/disk-analysis/:path(*)', isAuth, checkPermission('vps', 'create'), async (req: Request, res: Response) => {
  try {
    const parentPath = decodeURIComponent(req.params.path);
    const { name, type } = req.body;
    
    if (!name || !type || (type !== 'file' && type !== 'directory')) {
      return res.status(400).json({ success: false, error: 'Nom et type (file/directory) requis' });
    }

    // Sécurité : vérifier que le chemin parent est autorisé
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => parentPath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    if (!fs.existsSync(parentPath)) {
      return res.status(404).json({ success: false, error: 'Répertoire parent introuvable' });
    }

    const stats = fs.statSync(parentPath);
    if (!stats.isDirectory()) {
      return res.status(400).json({ success: false, error: 'Le chemin parent doit être un répertoire' });
    }

    // Valider le nom (pas de caractères dangereux)
    const invalidChars = /[<>:"|?*\x00-\x1f]/;
    if (invalidChars.test(name)) {
      return res.status(400).json({ success: false, error: 'Nom invalide : caractères interdits détectés' });
    }

    const newItemPath = path.join(parentPath, name);
    
    // Vérifier que l'élément n'existe pas déjà
    if (fs.existsSync(newItemPath)) {
      return res.status(409).json({ success: false, error: `${type === 'directory' ? 'Le dossier' : 'Le fichier'} existe déjà` });
    }

    try {
      if (type === 'directory') {
        fs.mkdirSync(newItemPath, { recursive: false });
      } else {
        fs.writeFileSync(newItemPath, '', 'utf8');
      }
      
      // Logger la création réussie
      await auditService.logFromRequest(
        req,
        'vps:create',
        'vps',
        newItemPath,
        {
          description: `Création d'un ${type === 'directory' ? 'dossier' : 'fichier'}`,
          type: type,
          name: name,
          parentPath: parentPath,
          fullPath: newItemPath
        },
        true
      );
      
      res.json({ 
        success: true, 
        message: `${type === 'directory' ? 'Dossier' : 'Fichier'} créé avec succès`,
        path: newItemPath
      });
    } catch (createError: any) {
      console.error('Erreur création:', createError);
      
      // Logger l'échec de création
      await auditService.logFromRequest(
        req,
        'vps:create',
        'vps',
        newItemPath,
        {
          description: `Échec de création d'un ${type === 'directory' ? 'dossier' : 'fichier'}`,
          type: type,
          name: name,
          parentPath: parentPath
        },
        false,
        createError.message
      );
      
      res.status(500).json({ 
        success: false, 
        error: `Erreur lors de la création: ${createError.message}` 
      });
    }
  } catch (err: any) {
    console.error('Erreur création fichier/dossier:', err);
    
    // Logger l'erreur générale
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(
        req,
        'vps:create',
        'vps',
        null,
        null,
        false,
        err.message
      );
    }
    
    res.status(500).json({ success: false, error: err.message });
  }
});

// Route d'upload supprimée - fonctionnalité désactivée

// PUT /api/metrics/disk-analysis/:path/rename - Renommer un fichier ou dossier
router.put('/disk-analysis/:path(*)/rename', isAuth, checkPermission('vps', 'rename'), async (req: Request, res: Response) => {
  try {
    const itemPath = decodeURIComponent(req.params.path);
    const { newName } = req.body;
    
    if (!newName || !newName.trim()) {
      return res.status(400).json({ success: false, error: 'Nouveau nom requis' });
    }

    // Sécurité : vérifier que le chemin est autorisé
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => itemPath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    if (!fs.existsSync(itemPath)) {
      return res.status(404).json({ success: false, error: 'Fichier ou dossier introuvable' });
    }

    // Valider le nouveau nom (pas de caractères dangereux)
    const invalidChars = /[<>:"|?*\x00-\x1f]/;
    if (invalidChars.test(newName)) {
      return res.status(400).json({ success: false, error: 'Nom invalide : caractères interdits détectés' });
    }

    const parentDir = path.dirname(itemPath);
    const newPath = path.join(parentDir, newName);
    
    // Vérifier que le nouveau nom n'existe pas déjà
    if (fs.existsSync(newPath)) {
      return res.status(409).json({ success: false, error: 'Un élément avec ce nom existe déjà' });
    }

    // Récupérer les infos avant le renommage
    const stats = fs.statSync(itemPath);
    const itemType = stats.isDirectory() ? 'directory' : 'file';
    const oldName = path.basename(itemPath);
    
    try {
      fs.renameSync(itemPath, newPath);
      
      // Logger le renommage réussi
      await auditService.logFromRequest(
        req,
        'vps:rename',
        'vps',
        newPath,
        {
          description: `Renommage d'un ${itemType === 'directory' ? 'dossier' : 'fichier'}`,
          type: itemType,
          oldName: oldName,
          newName: newName,
          parentPath: parentDir,
          oldPath: itemPath,
          newPath: newPath
        },
        true
      );
      
      res.json({ 
        success: true, 
        message: 'Élément renommé avec succès',
        oldPath: itemPath,
        newPath: newPath
      });
    } catch (renameError: any) {
      console.error('Erreur renommage:', renameError);
      
      // Logger l'échec de renommage
      await auditService.logFromRequest(
        req,
        'vps:rename',
        'vps',
        itemPath,
        {
          description: `Échec de renommage d'un ${itemType === 'directory' ? 'dossier' : 'fichier'}`,
          type: itemType,
          oldName: oldName,
          newName: newName,
          oldPath: itemPath
        },
        false,
        renameError.message
      );
      
      res.status(500).json({ 
        success: false, 
        error: `Erreur lors du renommage: ${renameError.message}` 
      });
    }
  } catch (err: any) {
    console.error('Erreur renommage fichier/dossier:', err);
    
    // Logger l'erreur générale
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(
        req,
        'vps:rename',
        'vps',
        null,
        null,
        false,
        err.message
      );
    }
    
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/metrics/disk-analysis/:path/content - Lire le contenu d'un fichier
router.get('/disk-analysis/:path(*)/content', isAuth, checkPermission('vps', 'edit'), async (req: Request, res: Response) => {
  try {
    const filePath = decodeURIComponent(req.params.path);
    
    // Sécurité : vérifier que le chemin est autorisé
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => filePath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Fichier introuvable' });
    }

    const stats = fs.statSync(filePath);
    if (!stats.isFile()) {
      return res.status(400).json({ success: false, error: 'Le chemin doit pointer vers un fichier' });
    }

    // Limiter la taille des fichiers éditables (50MB max)
    if (stats.size > 50 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'Fichier trop volumineux pour être édité (max 50MB)' });
    }

    try {
      const content = fs.readFileSync(filePath, 'utf8');
      
      res.json({ 
        success: true, 
        content: content,
        size: stats.size,
        encoding: 'utf8'
      });
    } catch (readError: any) {
      console.error('Erreur lecture fichier:', readError);
      res.status(500).json({ 
        success: false, 
        error: `Erreur lors de la lecture: ${readError.message}` 
      });
    }
  } catch (err: any) {
    console.error('Erreur lecture contenu fichier:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/metrics/disk-analysis/:path/content - Éditer le contenu d'un fichier
router.put('/disk-analysis/:path(*)/content', isAuth, checkPermission('vps', 'edit'), async (req: Request, res: Response) => {
  try {
    const filePath = decodeURIComponent(req.params.path);
    const { content } = req.body;
    
    if (content === undefined) {
      return res.status(400).json({ success: false, error: 'Contenu requis' });
    }

    // Sécurité : vérifier que le chemin est autorisé
    const allowedPaths = ['/home/ubuntu', '/var', '/usr', '/opt', '/tmp', '/root', '/home'];
    const isAllowed = allowedPaths.some(allowed => filePath.startsWith(allowed));
    
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: 'Chemin non autorisé' });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Fichier introuvable' });
    }

    const stats = fs.statSync(filePath);
    if (!stats.isFile()) {
      return res.status(400).json({ success: false, error: 'Le chemin doit pointer vers un fichier' });
    }

    // Limiter la taille du contenu (50MB max)
    if (typeof content === 'string' && Buffer.byteLength(content, 'utf8') > 50 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'Contenu trop volumineux (max 50MB)' });
    }

    // Lire le contenu avant modification pour calculer le hash
    let oldContent = '';
    let oldSize = 0;
    let oldHash = '';
    
    try {
      if (fs.existsSync(filePath)) {
        oldContent = fs.readFileSync(filePath, 'utf8');
        oldSize = Buffer.byteLength(oldContent, 'utf8');
        oldHash = crypto.createHash('sha256').update(oldContent).digest('hex');
      }
    } catch (readError) {
      // Si on ne peut pas lire, on continue quand même
      console.warn('Impossible de lire le fichier avant modification:', readError);
    }
    
    try {
      fs.writeFileSync(filePath, content, 'utf8');
      
      // Calculer les nouvelles valeurs
      const newSize = Buffer.byteLength(content, 'utf8');
      const newHash = crypto.createHash('sha256').update(content).digest('hex');
      const sizeDiff = newSize - oldSize;
      const fileName = path.basename(filePath);
      
      // Logger l'édition réussie
      await auditService.logFromRequest(
        req,
        'vps:edit',
        'vps',
        filePath,
        {
          description: 'Édition d\'un fichier',
          fileName: fileName,
          path: filePath,
          sizeBefore: oldSize,
          sizeAfter: newSize,
          sizeDiff: sizeDiff,
          hashBefore: oldHash,
          hashAfter: newHash
        },
        true
      );
      
      res.json({ 
        success: true, 
        message: 'Fichier modifié avec succès',
        path: filePath
      });
    } catch (writeError: any) {
      console.error('Erreur écriture fichier:', writeError);
      
      // Logger l'échec d'édition
      await auditService.logFromRequest(
        req,
        'vps:edit',
        'vps',
        filePath,
        {
          description: 'Échec d\'édition d\'un fichier',
          fileName: path.basename(filePath),
          path: filePath
        },
        false,
        writeError.message
      );
      
      res.status(500).json({ 
        success: false, 
        error: `Erreur lors de l'écriture: ${writeError.message}` 
      });
    }
  } catch (err: any) {
    console.error('Erreur édition fichier:', err);
    
    // Logger l'erreur générale
    const user = (req as any).user;
    if (user) {
      await auditService.logFromRequest(
        req,
        'vps:edit',
        'vps',
        null,
        null,
        false,
        err.message
      );
    }
    
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
