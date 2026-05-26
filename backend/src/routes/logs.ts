import { Router, Request, Response } from 'express';
import { isAuth, checkPermissionAny } from '../middleware/auth';
import { PM2Service } from '../services/pm2Service';
import { config } from '../config';
import path from 'path';
import fs from 'fs';

const router = Router();

// Permission: bots -> bot:view_logs ou bot:manage | serveurs -> server:manage ou server:view_details
router.get('/:name/history', isAuth, checkPermissionAny([['bot', 'view_logs'], ['bot', 'manage'], ['server', 'manage'], ['server', 'view_details']]), async (req: Request, res: Response) => {
  try {
    const { name } = req.params;

    if (name !== 'holden_v2' && name !== 'holden_casino' && name !== 'palworld' && name !== 'project-zomboid') {
      return res.status(404).json({ success: false, error: 'Nom non autorisé' });
    }

    let processInfo: any[] = [];
    if (PM2Service.isConnected()) {
      try {
        processInfo = await PM2Service.describe(name);
      } catch (err) {
        console.warn('PM2 non disponible pour logs');
      }
    }
    let outLogPath = name === 'palworld'
      ? '/home/ubuntu/.pm2/logs/palworld-out.log'
      : name === 'project-zomboid'
      ? '/home/ubuntu/.pm2/logs/project-zomboid-out.log'
      : path.join(config.logsDir, `${name}-out.log`);
    let errorLogPath = name === 'palworld'
      ? '/home/ubuntu/.pm2/logs/palworld-error.log'
      : name === 'project-zomboid'
      ? '/home/ubuntu/.pm2/logs/project-zomboid-error.log'
      : path.join(config.logsDir, `${name}-error.log`);

    if (processInfo && processInfo.length > 0) {
      const info = processInfo[0];
      if (info.pm2_env) {
        if (info.pm2_env.pm_out_log_path) {
          outLogPath = info.pm2_env.pm_out_log_path;
        }
        if (info.pm2_env.pm_err_log_path) {
          errorLogPath = info.pm2_env.pm_err_log_path;
        }
      }
    }

    let outLog = '';
    let errorLog = '';

    try {
      if (fs.existsSync(outLogPath)) {
        const stats = fs.statSync(outLogPath);
        if (stats.size > 5 * 1024 * 1024) {
          const content = fs.readFileSync(outLogPath, 'utf8');
          const lines = content.split('\n');
          outLog = lines.slice(-1000).join('\n');
        } else {
          outLog = fs.readFileSync(outLogPath, 'utf8');
        }
      }
    } catch (err) {
      console.error('Erreur lecture stdout:', err);
    }

    try {
      if (fs.existsSync(errorLogPath)) {
        const stats = fs.statSync(errorLogPath);
        if (stats.size > 5 * 1024 * 1024) {
          const content = fs.readFileSync(errorLogPath, 'utf8');
          const lines = content.split('\n');
          errorLog = lines.slice(-1000).join('\n');
        } else {
          errorLog = fs.readFileSync(errorLogPath, 'utf8');
        }
      }
    } catch (err) {
      console.error('Erreur lecture stderr:', err);
    }

    res.json({
      success: true,
      data: {
        outLog,
        errorLog
      }
    });
  } catch (err: any) {
    console.error('Erreur logs history:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
