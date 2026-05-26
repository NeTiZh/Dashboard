/**
 * Script de migration : seed des serveurs depuis l'ancienne config statique
 * Exécuter : npx ts-node prisma/seed-game-servers.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const LEGACY_SERVERS = [
  {
    serverId: 'server-sbox',
    name: 'S&box Dev Server',
    type: 'sbox',
    manager: 'pm2',
    ip: '51.178.53.38',
    port: 27015,
    pm2Name: 'sbox',
    logPath: '/home/ubuntu/.pm2/logs/sbox-out.log',
    path: '/home/ubuntu/game-servers/sbox',
    startCommand: 'pm2 restart sbox',
    autoReboot: false,
    rebootTime: null
  },
  {
    serverId: 'server-palworld',
    name: 'Palworld Server',
    type: 'palworld',
    manager: 'docker',
    ip: '51.178.53.38',
    port: 8211,
    containerName: 'palworld-server',
    image: 'thijsvanloef/palworld-server-docker:latest',
    volumesPath: '/var/lib/holden/volumes/palworld',
    autoReboot: false,
    rebootTime: null,
    env: JSON.stringify({ PUID: '1000', PGID: '1000', PORT: '8211', PLAYERS: '32', MULTITHREADING: 'true' })
  },
  {
    serverId: 'server-hytale',
    name: 'Hytale Alpha',
    type: 'hytale',
    manager: 'pm2',
    ip: '51.178.53.38',
    port: 5520,
    pm2Name: 'hytale-server',
    logPath: '/home/ubuntu/.pm2/logs/hytale-server-out.log',
    path: '/home/ubuntu/game-servers/hytale',
    startCommand: 'pm2 restart hytale-server',
    autoReboot: true,
    rebootTime: '06:00'
  },
  {
    serverId: 'server-teamspeak',
    name: 'Holden TeamSpeak',
    type: 'teamspeak',
    manager: 'docker',
    ip: '51.178.53.38',
    port: 9987,
    containerName: 'ts6-server',
    image: 'teamspeak:latest',
    volumesPath: '/var/lib/holden/volumes/teamspeak',
    autoReboot: false,
    rebootTime: null,
    env: JSON.stringify({ TS3SERVER_LICENSE: 'accept' })
  }
];

async function main() {
  console.log('🌱 Seed des serveurs de jeu...');
  for (const s of LEGACY_SERVERS) {
    await prisma.gameServer.upsert({
      where: { serverId: s.serverId },
      update: s as any,
      create: s as any
    });
    console.log(`  ✓ ${s.name}`);
  }
  console.log('✅ Seed terminé');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
