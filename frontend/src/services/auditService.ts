import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export interface AuditLog {
  id: string;
  userId: string;
  action: string;
  resource: string;
  targetId?: string | null;
  details?: Record<string, any> | null;
  ip?: string | null;
  userAgent?: string | null;
  success: boolean;
  error?: string | null;
  createdAt: string;
  user: {
    id: string;
    username: string;
    email: string;
    role: {
      id: string;
      name: string;
      displayName: string;
      color?: string;
      icon?: string | null;
      priority?: number;
    } | null;
  };
}

export interface AuditLogFilters {
  userId?: string;
  action?: string;
  resource?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

export interface AuditLogResponse {
  success: boolean;
  logs: AuditLog[];
  total: number;
  limit: number;
  offset: number;
}

class AuditService {
  /**
   * Récupérer les logs d'audit avec filtres
   */
  async getLogs(filters: AuditLogFilters = {}): Promise<AuditLogResponse> {
    const params = new URLSearchParams();
    
    if (filters.userId) params.append('userId', filters.userId);
    if (filters.action) params.append('action', filters.action);
    if (filters.resource) params.append('resource', filters.resource);
    if (filters.search) params.append('search', filters.search);
    if (filters.startDate) params.append('startDate', filters.startDate);
    if (filters.endDate) params.append('endDate', filters.endDate);
    if (filters.limit) params.append('limit', filters.limit.toString());
    if (filters.offset) params.append('offset', filters.offset.toString());

    const response = await axios.get<AuditLogResponse>(
      `${API_URL}/api/audit?${params.toString()}`,
      { withCredentials: true }
    );

    return response.data;
  }

  /**
   * Récupérer les statistiques des logs
   */
  async getStats(): Promise<any> {
    const response = await axios.get(
      `${API_URL}/api/audit/stats`,
      { withCredentials: true }
    );

    return response.data;
  }
}

export const auditService = new AuditService();

