/**
 * Charge et sauvegarde la configuration des serveurs depuis MongoDB
 */
import { PrismaClient } from '@prisma/client';
import type { GameServerConfig, PM2ServerConfig, DockerServerConfig } from '../types/gameServer';
import { isPM2Server, isDockerServer } from '../types/gameServer';

const prisma = new PrismaClient();

export type { GameServerConfig, PM2ServerConfig, DockerServerConfig };
export { isPM2Server, isDockerServer };

function prismaToConfig(row: any): GameServerConfig {
  const base = {
    id: row.serverId,
    name: row.name,
    type: row.type,
    category: row.category || 'game_server',
    ip: row.ip,
    port: row.port,
    autoReboot: row.autoReboot,
    rebootTime: row.rebootTime,
    stoppedAt: row.stoppedAt,
    status: row.status,
    maintenanceMode: !!row.maintenanceMode,
    maxRam: row.maxRam,
    maxDisk: row.maxDisk
  };

  if (row.manager === 'pm2') {
    return {
      ...base,
      manager: 'pm2',
      pm2Name: row.pm2Name || '',
      logPath: row.logPath || null,
      path: row.path || null,
      startCommand: row.startCommand || '',
      pidFile: row.pidFile
    } as PM2ServerConfig;
  }

  return {
    ...base,
    manager: 'docker',
    containerName: row.containerName || '',
    image: row.image || '',
    volumesPath: row.volumesPath || '',
    env: row.env ? (typeof row.env === 'string' ? JSON.parse(row.env) : row.env) : undefined
  } as DockerServerConfig;
}

export async function loadGameServersConfig(): Promise<GameServerConfig[]> {
  try {
    const rows = await prisma.gameServer.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map(prismaToConfig);
  } catch (err) {
    console.error('Erreur chargement config serveurs:', err);
    return [];
  }
}

export async function saveGameServersConfig(servers: GameServerConfig[]): Promise<boolean> {
  try {
    for (const server of servers) {
      await upsertGameServer(server);
    }
    return true;
  } catch (err) {
    console.error('Erreur sauvegarde config serveurs:', err);
    return false;
  }
}

export async function upsertGameServer(server: GameServerConfig): Promise<void> {
  const data: any = {
    name: server.name,
    type: server.type,
    category: server.category || 'game_server',
    manager: server.manager,
    ip: server.ip,
    port: server.port,
    autoReboot: server.autoReboot,
    rebootTime: server.rebootTime || null,
    stoppedAt: server.stoppedAt ?? null,
    status: server.status || null,
    maintenanceMode: server.maintenanceMode ?? false,
    maxRam: server.maxRam ?? null,
    maxDisk: server.maxDisk ?? null
  };

  if (isPM2Server(server)) {
    data.pm2Name = server.pm2Name;
    data.logPath = server.logPath ?? null;
    data.path = server.path ?? null;
    data.startCommand = server.startCommand;
    data.pidFile = server.pidFile || null;
    data.containerName = null;
    data.image = null;
    data.volumesPath = null;
    data.env = null;
  } else if (isDockerServer(server)) {
    data.containerName = server.containerName;
    data.image = server.image;
    data.volumesPath = server.volumesPath;
    data.env = server.env ? JSON.stringify(server.env) : null;
    data.pm2Name = null;
    data.logPath = null;
    data.path = null;
    data.startCommand = null;
    data.pidFile = null;
  }

  await prisma.gameServer.upsert({
    where: { serverId: server.id },
    update: data,
    create: { serverId: server.id, ...data }
  });
}

export async function updateGameServerConfig(serverId: string, updates: Partial<GameServerConfig>): Promise<boolean> {
  try {
    const existing = await prisma.gameServer.findUnique({ where: { serverId: serverId } });
    if (!existing) return false;

    const data: any = {};
    if (updates.autoReboot !== undefined) data.autoReboot = updates.autoReboot;
    if (updates.rebootTime !== undefined) data.rebootTime = updates.rebootTime || null;
    if (updates.stoppedAt !== undefined) data.stoppedAt = updates.stoppedAt ?? null;
    if (updates.status !== undefined) data.status = updates.status || null;
    if (updates.maintenanceMode !== undefined) data.maintenanceMode = updates.maintenanceMode;

    await prisma.gameServer.update({ where: { serverId: serverId }, data });
    return true;
  } catch (err) {
    console.error('Erreur mise à jour config serveur:', err);
    return false;
  }
}
