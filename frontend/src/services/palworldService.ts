import api from './api';
import { PalworldPlayer, PalworldServerInfo, PalworldServerMetrics } from '../types';

export const palworldService = {
  getServerInfo: async (): Promise<PalworldServerInfo> => {
    const response = await api.get('/api/palworld/server/info');
    return response.data.data;
  },
  getPlayers: async (): Promise<{ players: PalworldPlayer[]; maxPlayers: number }> => {
    const response = await api.get('/api/palworld/players');
    return response.data.data || { players: [], maxPlayers: 32 };
  },
  getMetrics: async (): Promise<PalworldServerMetrics> => {
    const response = await api.get('/api/palworld/metrics');
    return response.data.data;
  },
  kick: async (steamId: string) => {
    const response = await api.post('/api/palworld/kick', { steamId });
    return response.data;
  },
  ban: async (steamId: string) => {
    const response = await api.post('/api/palworld/ban', { steamId });
    return response.data;
  },
  unban: async (steamId: string) => {
    const response = await api.post('/api/palworld/unban', { steamId });
    return response.data;
  },
  announce: async (message: string) => {
    const response = await api.post('/api/palworld/announce', { message });
    return response.data;
  },
  save: async () => {
    const response = await api.post('/api/palworld/save');
    return response.data;
  },
  shutdown: async (seconds: number, message: string) => {
    const response = await api.post('/api/palworld/shutdown', { seconds, message });
    return response.data;
  },
  command: async (command: string) => {
    const response = await api.post('/api/palworld/command', { command });
    return response.data;
  },
};
