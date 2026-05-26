import api from './api';

export const logsService = {
  getHistory: async (name: string): Promise<{ outLog: string; errorLog: string }> => {
    const response = await api.get(`/api/logs/${name}/history`);
    return response.data.data;
  },
};

