import { Router, Request, Response } from 'express';
import { isAuth, checkPermission, checkPermissionAny } from '../middleware/auth';
import { palworldAPIRequest } from '../services/palworldService';
import { auditService } from '../services/auditService';

const router = Router();

router.get('/server/info', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const result = await palworldAPIRequest('/v1/api/info', 'GET');
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur server/info:', err);
    res.json({ success: false, error: err.message });
  }
});

router.get('/players', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const result = await palworldAPIRequest('/v1/api/players', 'GET');
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur players:', err);
    res.json({ success: false, error: err.message, data: { players: [], maxPlayers: 32 } });
  }
});

router.get('/metrics', isAuth, checkPermissionAny([['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const result = await palworldAPIRequest('/v1/api/metrics', 'GET');
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur metrics:', err);
    res.json({ success: false, error: err.message, data: undefined });
  }
});

router.post('/kick', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    const result = await palworldAPIRequest('/v1/api/kick', 'POST', { userid: steamId });
    
    // Logger le kick (description, pas de commande exacte)
    await auditService.logFromRequest(
      req,
      'server:palworld:kick',
      'server',
      'palworld',
      {
        description: 'Kick d\'un joueur sur le serveur Palworld',
        steamId
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur kick:', err);
    await auditService.logFromRequest(req, 'server:palworld:kick', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/ban', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    const result = await palworldAPIRequest('/v1/api/ban', 'POST', { userid: steamId });
    
    // Logger le ban
    await auditService.logFromRequest(
      req,
      'server:palworld:ban',
      'server',
      'palworld',
      {
        description: 'Bannissement d\'un joueur sur le serveur Palworld',
        steamId,
        reason: req.body.reason || null
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur ban:', err);
    await auditService.logFromRequest(req, 'server:palworld:ban', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/unban', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { steamId } = req.body;
    if (!steamId) {
      return res.json({ success: false, error: 'SteamID requis' });
    }
    const result = await palworldAPIRequest('/v1/api/unban', 'POST', { userid: steamId });
    
    // Logger le unban
    await auditService.logFromRequest(
      req,
      'server:palworld:unban',
      'server',
      'palworld',
      {
        description: 'Débannissement d\'un joueur sur le serveur Palworld',
        steamId
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur unban:', err);
    await auditService.logFromRequest(req, 'server:palworld:unban', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/announce', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { message } = req.body;
    if (!message) {
      return res.json({ success: false, error: 'Message requis' });
    }
    const result = await palworldAPIRequest('/v1/api/announce', 'POST', { message });
    
    // Logger le broadcast (longueur uniquement, pas le contenu)
    await auditService.logFromRequest(
      req,
      'server:palworld:broadcast',
      'server',
      'palworld',
      {
        description: 'Envoi d\'un message broadcast sur le serveur Palworld',
        messageLength: message.length
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur announce:', err);
    await auditService.logFromRequest(req, 'server:palworld:broadcast', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/save', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const result = await palworldAPIRequest('/v1/api/save', 'POST');
    
    // Logger la sauvegarde
    await auditService.logFromRequest(
      req,
      'server:palworld:save',
      'server',
      'palworld',
      {
        description: 'Sauvegarde du serveur Palworld'
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur save:', err);
    await auditService.logFromRequest(req, 'server:palworld:save', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/shutdown', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { seconds, message } = req.body;
    const body: any = {};
    if (seconds) body.waittime = seconds;
    if (message) body.message = message;
    const result = await palworldAPIRequest('/v1/api/shutdown', 'POST', Object.keys(body).length > 0 ? body : null);
    
    // Logger l'arrêt du serveur
    await auditService.logFromRequest(
      req,
      'server:palworld:shutdown',
      'server',
      'palworld',
      {
        description: 'Arrêt du serveur Palworld',
        delay: seconds || null
      },
      true
    );
    
    res.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Palworld API] Erreur shutdown:', err);
    await auditService.logFromRequest(req, 'server:palworld:shutdown', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

router.post('/command', isAuth, checkPermission('server', 'manage'), async (req: Request, res: Response) => {
  try {
    const { command } = req.body;
    if (!command || typeof command !== 'string') {
      return res.json({ success: false, error: 'Commande invalide' });
    }

    const cleanCommand = command.startsWith('/') ? command.substring(1) : command;
    const parts = cleanCommand.split(' ');
    const cmdName = parts[0].toLowerCase();
    const args = parts.slice(1);

    // Logger la commande (type uniquement, pas la commande exacte)
    let commandType = cmdName;
    if (cmdName === 'broadcast' || cmdName === 'announce') {
      commandType = 'broadcast';
    } else if (cmdName === 'kick' || cmdName === 'kickplayer') {
      commandType = 'kick';
    } else if (cmdName === 'ban' || cmdName === 'banplayer') {
      commandType = 'ban';
    } else if (cmdName === 'unban') {
      commandType = 'unban';
    } else if (cmdName === 'save') {
      commandType = 'save';
    } else if (cmdName === 'shutdown' || cmdName === 'stop') {
      commandType = 'shutdown';
    }

    if (cmdName === 'broadcast' || cmdName === 'announce') {
      const message = args.join(' ');
      const result = await palworldAPIRequest('/v1/api/announce', 'POST', { message });
      
      // Logger le broadcast
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'broadcast',
          messageLength: message.length
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else if (cmdName === 'kick' || cmdName === 'kickplayer') {
      const steamId = args[0];
      if (!steamId) {
        return res.json({ success: false, error: 'SteamID requis pour kick' });
      }
      const result = await palworldAPIRequest('/v1/api/kick', 'POST', { userid: steamId });
      
      // Logger le kick via commande
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'kick'
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else if (cmdName === 'ban' || cmdName === 'banplayer') {
      const steamId = args[0];
      if (!steamId) {
        return res.json({ success: false, error: 'SteamID requis pour ban' });
      }
      const result = await palworldAPIRequest('/v1/api/ban', 'POST', { userid: steamId });
      
      // Logger le ban via commande
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'ban'
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else if (cmdName === 'unban') {
      const steamId = args[0];
      if (!steamId) {
        return res.json({ success: false, error: 'SteamID requis pour unban' });
      }
      const result = await palworldAPIRequest('/v1/api/unban', 'POST', { userid: steamId });
      
      // Logger le unban via commande
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'unban'
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else if (cmdName === 'save') {
      const result = await palworldAPIRequest('/v1/api/save', 'POST');
      
      // Logger le save via commande
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'save'
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else if (cmdName === 'shutdown' || cmdName === 'stop') {
      const seconds = args[0] ? parseInt(args[0]) : 0;
      const message = args.slice(1).join(' ') || 'Le serveur va s\'arrêter';
      const body: any = {};
      if (seconds > 0) body.waittime = seconds;
      if (message) body.message = message;
      const result = await palworldAPIRequest('/v1/api/shutdown', 'POST', Object.keys(body).length > 0 ? body : null);
      
      // Logger le shutdown via commande
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: 'shutdown'
        },
        true
      );
      
      return res.json({ success: true, data: result });
    } else {
      // Logger les autres commandes
      await auditService.logFromRequest(
        req,
        'server:palworld:command',
        'server',
        'palworld',
        {
          description: 'Exécution d\'une commande console sur le serveur Palworld',
          commandType: cmdName
        },
        true
      );
      
      return res.json({ success: false, error: `Commande "${cmdName}" non reconnue` });
    }
  } catch (err: any) {
    console.error('[Palworld API] Erreur command:', err);
    await auditService.logFromRequest(req, 'server:palworld:command', 'server', 'palworld', null, false, err.message);
    res.json({ success: false, error: err.message });
  }
});

export default router;
