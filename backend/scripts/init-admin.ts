import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import prisma from '../src/services/db';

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
  }
}

async function initAdmin() {
  try {
    console.log('🔧 Initialisation du compte administrateur...');

    // Vérifier si le compte existe déjà
    const existingAdmin = await prisma.user.findUnique({
      where: { username: 'netiz' }
    });

    if (existingAdmin) {
      console.log('⚠️  Le compte admin "netiz" existe déjà');
      return;
    }

    // Créer le compte admin
    const hashedPassword = bcrypt.hashSync('AdminNetiz2025!', 10);
    
    const admin = await prisma.user.create({
      data: {
        username: 'netiz',
        email: 'admin@dashboard.local',
        password: hashedPassword,
        permission: 5,
        status: 'active'
      }
    });

    console.log('✅ Compte administrateur créé avec succès !');
    console.log('   Username: netiz');
    console.log('   Password: AdminNetiz2025!');
    console.log('   ⚠️  IMPORTANT: Changez le mot de passe après la première connexion !');
  } catch (error) {
    console.error('❌ Erreur lors de la création du compte admin:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

initAdmin();

