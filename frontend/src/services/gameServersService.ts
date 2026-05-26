import api from './api';

export interface GameServerConfig {
  id: string;
  name: string;
  type: string;
  ip: string;
  port: number;
  pm2Name: string | null;
  path: string | null;
  startCommand: string | null;
  logPath: string | null;
  pidFile: string | null;
  autoReboot: boolean;
  rebootTime: string | null;
}

export const gameServersService = {
  // Récupérer la liste des serveurs
  getServers: async (): Promise<GameServerConfig[]> => {
    const response = await api.get('/api/game-servers');
    return response.data.data?.servers || [];
  },
};

