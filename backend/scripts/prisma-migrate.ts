import { execSync } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Charger le bon fichier .env selon NODE_ENV
const runtimeEnv = process.env.NODE_ENV || 'development';
const envFilePath = path.resolve(process.cwd(), `.env.${runtimeEnv}`);

if (fs.existsSync(envFilePath)) {
  dotenv.config({ path: envFilePath });
  console.log(`📝 Chargement de .env.${runtimeEnv}`);
} else {
  const defaultEnvPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(defaultEnvPath)) {
    dotenv.config({ path: defaultEnvPath });
    console.log('📝 Chargement de .env');
  } else {
    console.warn('⚠️  Aucun fichier .env trouvé');
  }
}

// Vérifier que DATABASE_URL est défini
if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL n\'est pas défini dans les variables d\'environnement');
  process.exit(1);
}

console.log('🚀 Exécution de prisma db push...');
try {
  execSync('npx prisma db push', { stdio: 'inherit', cwd: process.cwd() });
  console.log('✅ Migration réussie !');
} catch (error) {
  console.error('❌ Erreur lors de la migration:', error);
  process.exit(1);
}

