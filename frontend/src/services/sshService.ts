import api from './api';

export const sshService = {
  connect: async (username: string, password: string, host?: string, port?: number) => {
    const response = await api.post('/api/ssh/connect', { username, password, host, port });
    return response.data;
  },
  disconnect: async () => {
    const response = await api.post('/api/ssh/disconnect');
    return response.data;
  },
  getStatus: async () => {
    const response = await api.get('/api/ssh/status');
    return response.data;
  },
};
