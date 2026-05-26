import api from './api';
import { Bot, GameServer, SystemInfo } from '../types';

export interface MetricsResponse {
  bots: Bot[];
  gameServers: GameServer[];
  system: SystemInfo;
  uptime: number;
}

export interface DiskAnalysisResponse {
  system: {
    totalGB: number;
    usedGB: number;
    availableGB: number;
    usagePercent: number;
  };
  directories: Array<{
    path: string;
    sizeBytes: number;
    sizeMB: number;
    sizeGB: number;
    exists: boolean;
    error?: string;
  }>;
  homeUbuntuSubdirs: Array<{
    path: string;
    sizeBytes: number;
    sizeMB: number;
    sizeGB: number;
    exists: boolean;
  }>;
}

export const metricsService = {
  getMetrics: async (): Promise<MetricsResponse> => {
    const response = await api.get('/api/metrics');
    return response.data;
  },
  
  getDiskAnalysis: async (): Promise<DiskAnalysisResponse> => {
    const response = await api.get('/api/metrics/disk-analysis');
    return response.data.data;
  },
  
  getDirectoryDetails: async (dirPath: string): Promise<{
    path: string;
    totalSize: {
      sizeBytes: number;
      sizeMB: number;
      sizeGB: number;
    };
    items: Array<{
      name: string;
      path: string;
      type: 'directory' | 'file';
      sizeBytes: number;
      sizeMB: number;
      sizeGB: number;
    }>;
  }> => {
    const encodedPath = encodeURIComponent(dirPath);
    const response = await api.get(`/api/metrics/disk-analysis/${encodedPath}`);
    return response.data.data;
  },
  
  deleteItem: async (itemPath: string): Promise<{ success: boolean; message?: string; error?: string }> => {
    const encodedPath = encodeURIComponent(itemPath);
    const response = await api.delete(`/api/metrics/disk-analysis/${encodedPath}`);
    return response.data;
  },
  
  createItem: async (parentPath: string, name: string, type: 'file' | 'directory'): Promise<{ success: boolean; message?: string; error?: string; path?: string }> => {
    const encodedPath = encodeURIComponent(parentPath);
    const response = await api.post(`/api/metrics/disk-analysis/${encodedPath}`, { name, type });
    return response.data;
  },
  
  
  renameItem: async (itemPath: string, newName: string): Promise<{ success: boolean; message?: string; error?: string; oldPath?: string; newPath?: string }> => {
    const encodedPath = encodeURIComponent(itemPath);
    const response = await api.put(`/api/metrics/disk-analysis/${encodedPath}/rename`, { newName });
    return response.data;
  },
  
  getFileContent: async (filePath: string): Promise<{ success: boolean; content?: string; error?: string; size?: number; encoding?: string }> => {
    const encodedPath = encodeURIComponent(filePath);
    const response = await api.get(`/api/metrics/disk-analysis/${encodedPath}/content`);
    return response.data;
  },
  
  editFileContent: async (filePath: string, content: string): Promise<{ success: boolean; message?: string; error?: string; path?: string }> => {
    const encodedPath = encodeURIComponent(filePath);
    const response = await api.put(`/api/metrics/disk-analysis/${encodedPath}/content`, { content });
    return response.data;
  },
};

