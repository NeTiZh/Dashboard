/**
 * Types pour la configuration des serveurs de jeu (MongoDB)
 */

export interface BaseServerConfig {
  id: string;
  name: string;
  type: string;
  category?: string; // bot | game_server | tool
  ip: string;
  port: number;
  autoReboot: boolean;
  rebootTime?: string | null;
  stoppedAt?: number | null;
  status?: string;
  maintenanceMode?: boolean;
  maxRam?: number;
  maxDisk?: number;
}

export interface PM2ServerConfig extends BaseServerConfig {
  manager: 'pm2';
  pm2Name: string;
  logPath?: string | null; // Optionnel: déduit de ~/.pm2/logs/{pm2Name}-out.log
  path?: string | null; // Optionnel pour bots
  startCommand: string;
  pidFile?: string;
}

export interface DockerServerConfig extends BaseServerConfig {
  manager: 'docker';
  containerName: string;
  image: string;
  volumesPath: string;
  env?: Record<string, string>;
}

export type GameServerConfig = PM2ServerConfig | DockerServerConfig;

export function isPM2Server(server: GameServerConfig): server is PM2ServerConfig {
  return server.manager === 'pm2';
}

export function isDockerServer(server: GameServerConfig): server is DockerServerConfig {
  return server.manager === 'docker';
}
