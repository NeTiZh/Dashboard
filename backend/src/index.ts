import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config';
import { PM2Service } from './services/pm2Service';
import { setupLogsSocket } from './socket/logsHandler';

// Routes
import authRoutes from './routes/auth';
import profileRoutes from './routes/profile';
import usersRoutes from './routes/users';
import ticketsRoutes from './routes/tickets';
import palworldRoutes from './routes/palworld';
import projectZomboidRoutes from './routes/projectZomboid';
import metricsRoutes from './routes/metrics';
import logsRoutes from './routes/logs';
import gameServersRoutes from './routes/gameServers';
import statsRoutes from './routes/stats';
import rolesRoutes from './routes/roles';
import auditRoutes from './routes/audit';
import alertsRoutes from './routes/alerts';
import sshRoutes from './routes/ssh';

const app: Express = express();
const server = http.createServer(app);
// Autoriser les origines : frontend configuré + variantes locales utiles en dev
const originCandidates = [
  config.frontendUrl,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://${config.vps.host}:4173`,
  `http://${config.vps.host}:${config.port}`
].filter(Boolean);
const allowedOrigins = Array.from(new Set(originCandidates));
const io = new SocketIOServer(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true
  }
});
app.set('io', io);

// Configuration pour faire confiance aux proxies (nécessaire pour récupérer l'IP réelle)
// En production, l'app est généralement derrière un reverse proxy (Nginx, etc.)
app.set('trust proxy', true);

// Middleware
app.use(cors({
  origin: allowedOrigins,
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/palworld', palworldRoutes);
app.use('/api/project-zomboid', projectZomboidRoutes);
app.use('/api/metrics', metricsRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/game-servers', gameServersRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/alerts', alertsRoutes);
app.use('/api/ssh', sshRoutes);

// Health check
app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Socket.IO
setupLogsSocket(io);
import { setupAlertsSocket } from './socket/alertsHandler';
setupAlertsSocket(io);
import { setupSSHSocket } from './socket/sshHandler';
setupSSHSocket(io);

// Initialisation du système d'alertes
import { alertService } from './services/alertService';
import cron from 'node-cron';

// Initialiser les seuils par défaut au démarrage
alertService.initializeDefaultThresholds().then(() => {
  console.log('✅ Seuils d\'alerte initialisés');
}).catch(err => {
  console.error('❌ Erreur initialisation seuils d\'alerte:', err);
});

// Vérifier les alertes toutes les 30 secondes
cron.schedule('*/30 * * * * *', async () => {
  try {
    await alertService.runChecks();
  } catch (error) {
    console.error('[Cron] Erreur vérification alertes:', error);
  }
});

console.log('✅ Système d\'alertes démarré (vérification toutes les 30 secondes)');

// Worker de collecte des métriques (CPU/RAM) toutes les 5 min
import { startMetricsCollector } from './workers/metricsCollector';
startMetricsCollector();

// Initialisation PM2 (optionnel en développement)
PM2Service.connect().catch(err => {
  if (config.nodeEnv === 'production') {
    console.error('❌ Erreur connexion PM2 (requis en production):', err);
    process.exit(1);
  } else {
    console.warn('⚠️ PM2 non disponible - continuation sans PM2');
  }
});
// Démarrage serveur
const PORT = config.port;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Serveur démarré sur http://0.0.0.0:${PORT}`);
  console.log(`📡 Frontend URL: ${config.frontendUrl}`);
  console.log(`🌍 Mode: ${config.nodeEnv}`);
});

// Gestion propre de l'arrêt
/*process.on('SIGINT', () => {
  console.log('\n🛑 Arrêt du serveur...');
  PM2Service.disconnect();
  server.close(() => {
    console.log('✅ Serveur arrêté proprement');
    process.exit(0);
  });
});*/
