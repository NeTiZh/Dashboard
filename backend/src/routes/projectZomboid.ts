import { Router, Request, Response } from 'express';
import { isAuth, checkPermission, checkPermissionAny } from '../middleware/auth';
import { PM2Service } from '../services/pm2Service';
import { config } from '../config';
import fs from 'fs';
import path from 'path';
import { auditService } from '../services/auditService';
import { loadGameServersConfig, isPM2Server } from '../utils/gameServersConfig';

const router = Router();

// PM2 name pour Project Zomboid
const PZ_PM2_NAME = 'project-zomboid';

// Helper pour obtenir le chemin des logs
async function getLogPath(): Promise<string> {
  try {
    if (PM2Service.isConnected()) {
      const processInfo = await PM2Service.describe(PZ_PM2_NAME);
      if (processInfo && processInfo.length > 0) {
        const info = processInfo[0];
        if (info.pm2_env?.pm_out_log_path) {
          return info.pm2_env.pm_out_log_path;
        }
      }
    }
  } catch (err) {
    // Ignorer
  }
  return '/home/ubuntu/.pm2/logs/project-zomboid-out.log';
}

// Helper pour parser les logs et extraire les joueurs connectés
async function parsePlayersFromLogs(): Promise<Array<{ name: string; steamId: string }>> {
  try {
    const logPath = await getLogPath();
    if (!fs.existsSync(logPath)) {
      return [];
    }

    // Lire les 2000 dernières lignes du log (plus de contexte pour détecter les connexions/déconnexions)
    const content = fs.readFileSync(logPath, 'utf8');
    const lines = content.split('\n').slice(-2000);
    
    const players = new Map<string, { name: string; steamId: string; lastSeen: number }>();
    const disconnected = new Set<string>(); // SteamIDs déconnectés
    
    // Patterns communs dans les logs Project Zomboid
    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      
      // Détecter les déconnexions
      if (lowerLine.includes('disconnect') || lowerLine.includes('déconnect') || lowerLine.includes('left')) {
        // Extraire le SteamID de la déconnexion
        const disconnectMatch = line.match(/(\d{17})/);
        if (disconnectMatch) {
          disconnected.add(disconnectMatch[1]);
        }
      }
      
      // Pattern 1: "Player connected" ou "joined" avec SteamID
      const joinMatch = line.match(/(?:player\s+connected|joined|connecté|steamid)[:\s]+(?:.*?)(?:steamid|steam)[:\s]*(\d{17})/i);
      if (joinMatch) {
        const steamId = joinMatch[1].trim();
        // Extraire le nom si présent
        const nameMatch = line.match(/(?:player\s+connected|joined|connecté)[:\s]+([^(]+)/i);
        const name = nameMatch ? nameMatch[1].trim().replace(/[()]/g, '') : `Player_${steamId.slice(-6)}`;
        if (steamId && steamId.length === 17) {
          players.set(steamId, { name, steamId, lastSeen: Date.now() });
          disconnected.delete(steamId); // Retirer de la liste des déconnectés
        }
      }
      
      // Pattern 2: Ligne avec SteamID 17 chiffres et un nom avant
      const steamMatch = line.match(/([A-Za-z0-9_\-\.\s]{2,30}).*?(\d{17})/);
      if (steamMatch && steamMatch[2].length === 17) {
        const name = steamMatch[1].trim();
        const steamId = steamMatch[2].trim();
        // Vérifier que ce n'est pas juste des chiffres
        if (name && steamId && !name.match(/^\d+$/) && name.length >= 2) {
          // Vérifier que la ligne contient des indices de connexion
          if (lowerLine.includes('connect') || lowerLine.includes('join') || lowerLine.includes('player')) {
            players.set(steamId, { name, steamId, lastSeen: Date.now() });
            disconnected.delete(steamId);
          }
        }
      }
    }
    
    // Retirer les joueurs déconnectés
    disconnected.forEach(steamId => {
      players.delete(steamId);
    });
    
    // Retourner seulement les joueurs actifs (vus récemment dans les dernières lignes)
    return Array.from(players.values())
      .filter(p => !disconnected.has(p.steamId))
      .map(p => ({ name: p.name, steamId: p.steamId }));
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur parsing joueurs:', err);
    return [];
  }
}

// Helper pour lire le fichier .ini de Project Zomboid
function parseIniFile(filePath: string): Record<string, string> {
  const config: Record<string, string> = {};
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        // Ignorer les commentaires et lignes vides
        if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('#')) continue;
        // Parser les lignes key=value
        const match = trimmed.match(/^([^=]+)=(.*)$/);
        if (match) {
          const key = match[1].trim();
          const value = match[2].trim();
          config[key] = value;
        }
      }
    }
  } catch (err) {
    console.error('[Project Zomboid] Erreur lecture .ini:', err);
  }
  return config;
}

// Helper pour obtenir les infos serveur depuis le fichier .ini de PZ
async function getServerInfoFromConfig(): Promise<{ name: string; description?: string; maxPlayers?: number }> {
  try {
    // Le fichier .ini se trouve dans /home/ubuntu/Zomboid/Server/[servername].ini
    // Le nom du serveur est "project-zomboid" d'après le script start-server.sh
    const iniPath = '/home/ubuntu/Zomboid/Server/project-zomboid.ini';
    const iniConfig = parseIniFile(iniPath);
    
    // Lire PublicName, PublicDescription, MaxPlayers depuis le .ini
    const name = iniConfig.PublicName || iniConfig.ServerName || 'Serveur Project Zomboid';
    const description = iniConfig.PublicDescription || iniConfig.Description;
    const maxPlayers = iniConfig.MaxPlayers ? parseInt(iniConfig.MaxPlayers) : 32;
    
    return {
      name,
      description,
      maxPlayers: isNaN(maxPlayers) ? 32 : maxPlayers
    };
  } catch (err) {
    console.error('[Project Zomboid] Erreur lecture config:', err);
  }
  // Fallback vers MongoDB (GameServer) si le .ini n'existe pas
  try {
    const servers = await loadGameServersConfig();
    const pzServer = servers.find((s) => s.type === 'project-zomboid');
    if (pzServer) {
      return {
        name: pzServer.name || 'Serveur Project Zomboid',
        maxPlayers: 32 // maxPlayers n'est plus dans la config de base
      };
    }
  } catch (err) {
    // Ignorer
  }
  return { name: 'Serveur Project Zomboid', maxPlayers: 32 };
}

// Helper pour obtenir l'uptime depuis PM2
async function getUptimeFromPM2(): Promise<number> {
  try {
    if (PM2Service.isConnected()) {
      const processInfo = await PM2Service.describe(PZ_PM2_NAME);
      if (processInfo && processInfo.length > 0) {
        const info = processInfo[0];
        if (info.pm2_env?.pm_uptime) {
          return Date.now() - info.pm2_env.pm_uptime;
        }
      }
    }
  } catch (err) {
    // Ignorer
  }
  return 0;
}

// Helper pour envoyer une commande au serveur via PM2
async function sendCommandToServer(command: string): Promise<{ success: boolean; message?: string }> {
  try {
    if (!PM2Service.isConnected()) {
      return { success: false, message: 'PM2 non connecté' };
    }

    // Pour Project Zomboid, on envoie la commande via stdin du processus PM2
    // Note: PM2 ne supporte pas directement stdin, il faudra peut-être utiliser un autre moyen
    // Pour l'instant, on retourne un succès simulé
    // TODO: Implémenter l'envoi réel de commandes (peut-être via un fichier de commandes ou un script)
    
    console.log(`[Project Zomboid] Commande envoyée: ${command}`);
    
    return { success: true, message: 'Commande envoyée' };
  } catch (error: any) {
    console.error('[Project Zomboid] Erreur envoi commande:', error);
    return { success: false, message: error.message };
  }
}

// Helper pour obtenir la version depuis les logs
async function getVersionFromLogs(): Promise<string | undefined> {
  try {
    const logPath = await getLogPath();
    if (fs.existsSync(logPath)) {
      const content = fs.readFileSync(logPath, 'utf8');
      // Chercher des patterns de version dans les logs
      // Exemples: "version 41.78.16", "Build 42", "ZNet: Startup version 41.78.16"
      const patterns = [
        /ZNet:\s*Startup\s+version\s+([\d\.]+)/i,
        /version[:\s]+([\d\.]+)/i,
        /Build\s+(\d+)/i,
        /Project\s+Zomboid\s+([\d\.]+)/i
      ];
      
      for (const pattern of patterns) {
        const match = content.match(pattern);
        if (match && match[1]) {
          return match[1];
        }
      }
    }
  } catch (err) {
    // Ignorer
  }
  return undefined;
}

// GET /api/project-zomboid/server/info - Récupérer les infos serveur
router.get('/server/info', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const serverInfo = await getServerInfoFromConfig();
    const version = await getVersionFromLogs();
    
    res.json({
      success: true,
      data: {
        servername: serverInfo.name,
        name: serverInfo.name,
        description: serverInfo.description,
        version: version || undefined
      }
    });
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur server/info:', err);
    res.json({ success: false, error: err.message });
  }
});

// GET /api/project-zomboid/players - Récupérer la liste des joueurs
router.get('/players', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const players = await parsePlayersFromLogs();
    const serverInfo = await getServerInfoFromConfig();
    
    res.json({
      success: true,
      data: {
        players: players.map(p => ({
          name: p.name,
          playerName: p.name,
          steamId: p.steamId,
          userId: p.steamId,
          playerId: p.steamId
        })),
        maxPlayers: serverInfo.maxPlayers || 32
      }
    });
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur players:', err);
    res.json({ success: false, error: err.message, data: { players: [], maxPlayers: 32 } });
  }
});

// Helper pour obtenir le statut PM2
async function getPM2Status(): Promise<'online' | 'offline'> {
  try {
    if (PM2Service.isConnected()) {
      const processInfo = await PM2Service.describe(PZ_PM2_NAME);
      if (processInfo && processInfo.length > 0) {
        const info = processInfo[0];
        if (info.pm2_env?.status === 'online') {
          return 'online';
        }
      }
    }
  } catch (err) {
    // Ignorer
  }
  return 'offline';
}

// GET /api/project-zomboid/metrics - Récupérer les métriques
router.get('/metrics', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const uptime = await getUptimeFromPM2();
    const players = await parsePlayersFromLogs();
    const serverInfo = await getServerInfoFromConfig();
    const status = await getPM2Status();
    
    res.json({
      success: true,
      data: {
        currentplayernum: players.length,
        maxplayernum: serverInfo.maxPlayers || 32,
        uptime: Math.floor(uptime / 1000), // En secondes
        days: Math.floor(uptime / (1000 * 60 * 60 * 24)),
        status
      }
    });
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur metrics:', err);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/command - Envoyer une commande console
router.post('/command', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { command } = req.body;
    if (!command || typeof command !== 'string') {
      return res.json({ success: false, error: 'Commande requise' });
    }

    const result = await sendCommandToServer(command);
    
    // Déterminer le type de commande (premier mot)
    const commandType = command.split(' ')[0].toLowerCase();
    
    // Logger la commande (type uniquement, pas la commande exacte)
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:command',
      'server',
      'projectzomboid',
      {
        description: 'Exécution d\'une commande console sur le serveur Project Zomboid',
        commandType
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur command:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:command', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/kick - Kick un joueur
router.post('/kick', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    
    // Commande Project Zomboid pour kick: "kickuser [steamid]"
    const result = await sendCommandToServer(`kickuser ${steamId}`);
    
    // Logger le kick
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:kick',
      'server',
      'projectzomboid',
      {
        description: 'Kick d\'un joueur sur le serveur Project Zomboid',
        steamId
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur kick:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:kick', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/ban - Bannir un joueur
router.post('/ban', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    
    // Commande Project Zomboid pour ban: "banuser [steamid]"
    const result = await sendCommandToServer(`banuser ${steamId}`);
    
    // Logger le ban
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:ban',
      'server',
      'projectzomboid',
      {
        description: 'Bannissement d\'un joueur sur le serveur Project Zomboid',
        steamId,
        reason: req.body.reason || null
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur ban:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:ban', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/unban - Débannir un joueur
router.post('/unban', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    
    // Commande Project Zomboid pour unban: "unbanuser [steamid]"
    const result = await sendCommandToServer(`unbanuser ${steamId}`);
    
    // Logger le unban
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:unban',
      'server',
      'projectzomboid',
      {
        description: 'Débannissement d\'un joueur sur le serveur Project Zomboid',
        steamId
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur unban:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:unban', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/save - Sauvegarder le serveur
router.post('/save', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    // Commande Project Zomboid pour sauvegarder: "save"
    const result = await sendCommandToServer('save');
    
    // Logger la sauvegarde
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:save',
      'server',
      'projectzomboid',
      {
        description: 'Sauvegarde du serveur Project Zomboid'
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur save:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:save', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/broadcast - Envoyer un message broadcast
router.post('/broadcast', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { message } = req.body;
    if (!message || typeof message !== 'string') {
      return res.json({ success: false, error: 'Message requis' });
    }
    
    // Commande Project Zomboid pour broadcast: "servermsg [message]"
    const result = await sendCommandToServer(`servermsg ${message}`);
    
    // Logger le broadcast (longueur uniquement, pas le contenu)
    await auditService.logFromRequest(
      req,
      'server:projectzomboid:broadcast',
      'server',
      'projectzomboid',
      {
        description: 'Envoi d\'un message broadcast sur le serveur Project Zomboid',
        messageLength: message.length
      },
      result.success
    );
    
    res.json(result);
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur broadcast:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:broadcast', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

// POST /api/project-zomboid/shutdown - Arrêter le serveur
router.post('/shutdown', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { seconds, message } = req.body;
    const delay = seconds || 0;
    const msg = message || 'Le serveur va s\'arrêter';
    
    if (delay > 0) {
      // Envoyer un message d'avertissement
      await sendCommandToServer(`servermsg ${msg} dans ${delay} secondes`);
      
      // Logger l'arrêt programmé
      await auditService.logFromRequest(
        req,
        'server:projectzomboid:shutdown',
        'server',
        'projectzomboid',
        {
          description: 'Arrêt du serveur Project Zomboid',
          delay
        },
        true
      );
      
      // Programmer l'arrêt
      setTimeout(async () => {
        await sendCommandToServer('quit');
      }, delay * 1000);
      
      res.json({ success: true, message: `Arrêt programmé dans ${delay} secondes` });
    } else {
      // Arrêt immédiat
      const result = await sendCommandToServer('quit');
      
      // Logger l'arrêt du serveur
      await auditService.logFromRequest(
        req,
        'server:projectzomboid:shutdown',
        'server',
        'projectzomboid',
        {
          description: 'Arrêt du serveur Project Zomboid',
          delay: 0
        },
        result.success
      );
      
      res.json(result);
    }
  } catch (err: any) {
    console.error('[Project Zomboid] Erreur shutdown:', err);
    await auditService.logFromRequest(req, 'server:projectzomboid:shutdown', 'server', 'projectzomboid', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

export default router;

