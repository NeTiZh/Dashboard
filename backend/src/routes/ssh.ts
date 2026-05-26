import { Router, Request, Response } from 'express';
import { isAuth, checkPermission } from '../middleware/auth';
import { sshService } from '../services/sshService';

const router = Router();

// POST /api/ssh/connect - Créer une connexion SSH
router.post('/connect', isAuth, checkPermission('vps', 'console'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { username, password, host, port } = req.body;

    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        error: 'Nom d\'utilisateur et mot de passe requis' 
      });
    }

    const result = await sshService.createSession(
      user.id.toString(),
      username,
      password,
      host,
      port
    );

    if (result.success) {
      res.json({ 
        success: true, 
        message: 'Connexion SSH établie',
        sessionId: result.sessionId
      });
    } else {
      res.status(500).json({ 
        success: false, 
        error: result.error || 'Erreur lors de la connexion SSH' 
      });
    }
  } catch (err: any) {
    console.error('Erreur connexion SSH:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/ssh/disconnect - Fermer la connexion SSH
router.post('/disconnect', isAuth, checkPermission('vps', 'console'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    await sshService.closeSession(user.id.toString());
    
    res.json({ success: true, message: 'Connexion SSH fermée' });
  } catch (err: any) {
    console.error('Erreur déconnexion SSH:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/ssh/status - Vérifier le statut de la connexion
router.get('/status', isAuth, checkPermission('vps', 'console'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const isActive = sshService.isSessionActive(user.id.toString());
    const session = sshService.getSession(user.id.toString());
    
    res.json({ 
      success: true, 
      connected: isActive,
      connectedAt: session?.connectedAt?.toISOString() || null
    });
  } catch (err: any) {
    console.error('Erreur vérification statut SSH:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
