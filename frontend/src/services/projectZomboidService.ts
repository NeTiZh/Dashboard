import api from './api';

// Types pour Project Zomboid
export interface ProjectZomboidPlayer {
  name?: string;
  username?: string;
  steamId?: string;
  online?: boolean;
  playTime?: number;
}

export interface ProjectZomboidServerInfo {
  servername?: string;
  name?: string;
  description?: string;
  version?: string;
  maxPlayers?: number;
}

export interface ProjectZomboidServerMetrics {
  currentplayernum: number;
  maxplayernum: number;
  uptime: number;
  days: number;
  status?: 'online' | 'offline';
}

export const projectZomboidService = {
  // Récupérer les infos serveur
  getServerInfo: async (): Promise<ProjectZomboidServerInfo> => {
    const response = await api.get('/api/project-zomboid/server/info');
    return response.data.data || {};
  },
  
  // Récupérer la liste des joueurs
  getPlayers: async (): Promise<{ players: ProjectZomboidPlayer[]; maxPlayers: number }> => {
    const response = await api.get('/api/project-zomboid/players');
    return response.data.data || { players: [], maxPlayers: 32 };
  },
  
  // Récupérer les métriques
  getMetrics: async (): Promise<ProjectZomboidServerMetrics> => {
    const response = await api.get('/api/project-zomboid/metrics');
    return response.data.data || { currentplayernum: 0, maxplayernum: 32, uptime: 0, days: 0 };
  },
  
  // Envoyer une commande console
  command: async (command: string) => {
    const response = await api.post('/api/project-zomboid/command', { command });
    return response.data;
  },
  
  // Kick un joueur
  kick: async (steamId: string) => {
    const response = await api.post('/api/project-zomboid/kick', { steamId });
    return response.data;
  },
  
  // Bannir un joueur
  ban: async (steamId: string) => {
    const response = await api.post('/api/project-zomboid/ban', { steamId });
    return response.data;
  },
  
  // Débannir un joueur
  unban: async (steamId: string) => {
    const response = await api.post('/api/project-zomboid/unban', { steamId });
    return response.data;
  },
  
  // Sauvegarder le serveur
  save: async () => {
    const response = await api.post('/api/project-zomboid/save');
    return response.data;
  },
  
  // Envoyer un message broadcast
  broadcast: async (message: string) => {
    const response = await api.post('/api/project-zomboid/broadcast', { message });
    return response.data;
  },
  
  // Arrêter le serveur
  shutdown: async (seconds: number, message: string) => {
    const response = await api.post('/api/project-zomboid/shutdown', { seconds, message });
    return response.data;
  },
};

