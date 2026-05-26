import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const runtimeEnv = process.env.NODE_ENV || 'development';
const envFilePath = path.resolve(process.cwd(), `.env.${runtimeEnv}`);

if (fs.existsSync(envFilePath)) {
  dotenv.config({ path: envFilePath });
} else {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

const fallbackFrontendUrl = runtimeEnv == 'production'
  ? `http://${process.env.VPS_HOST || '51.178.53.38'}:4173`
  : 'http://localhost:5173';

export const config = {
  port: parseInt(process.env.PORT || '3000'),
  nodeEnv: runtimeEnv,
  databaseUrl: process.env.DATABASE_URL,
  logsDir: process.env.LOGS_DIR || '/home/ubuntu/discord-bots',
  frontendUrl: fallbackFrontendUrl,
  palworldConfig: path.join(__dirname, '../../palworld.config.json'),
  jwt: {
    secret: process.env.JWT_SECRET || 'votre-secret-session-très-long-et-aléatoire-changez-moi',
    cookieName: process.env.JWT_COOKIE_NAME || 'auth_token',
    defaultExpiresHours: parseInt(process.env.JWT_EXPIRES_HOURS || '12', 10),
    rememberExpiresHours: parseInt(process.env.JWT_REMEMBER_EXPIRES_HOURS || '48', 10)
  },
  vps: {
    host: process.env.VPS_HOST,
    user: process.env.VPS_USER,
    port: process.env.VPS_PORT
  }
};
