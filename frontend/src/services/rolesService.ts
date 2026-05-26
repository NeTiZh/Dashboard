import api from './api';

export interface Role {
  id: string;
  name: string;
  displayName: string;
  description?: string;
  color: string;
  icon?: string;
  priority: number;
  isSystem: boolean;
  isDefault: boolean;
  userCount?: number;
  permissionsCount?: number;
  hasAllPermissions?: boolean;
  permissions?: RolePermission[];
  createdAt: string;
  updatedAt: string;
}

export interface RolePermission {
  id: string;
  roleId: string;
  resource: string;
  action: string;
  targetId?: string | null;
  conditions?: string | null;
}

export interface CreateRoleData {
  name: string;
  displayName: string;
  description?: string;
  color: string;
  icon?: string;
  priority: number;
  permissions: string[] | { resource: string; action: string; targetId?: string }[];
}

export interface UpdateRoleData {
  displayName?: string;
  description?: string;
  color?: string;
  icon?: string;
  priority?: number;
  permissions?: string[] | { resource: string; action: string; targetId?: string }[];
}

class RolesService {
  /**
   * Récupère tous les rôles
   */
  async getAll(): Promise<Role[]> {
    const response = await api.get('/api/roles');
    if (response.data.success) {
      return response.data.roles;
    }
    throw new Error(response.data.error || 'Erreur lors de la récupération des rôles');
  }

  /**
   * Récupère un rôle par son ID avec ses permissions
   */
  async getById(id: string): Promise<Role> {
    const response = await api.get(`/api/roles/${id}`);
    if (response.data.success) {
      return response.data.role;
    }
    throw new Error(response.data.error || 'Erreur lors de la récupération du rôle');
  }

  /**
   * Crée un nouveau rôle
   */
  async create(data: CreateRoleData): Promise<Role> {
    const response = await api.post('/api/roles', data);
    if (response.data.success) {
      return response.data.role;
    }
    throw new Error(response.data.error || 'Erreur lors de la création du rôle');
  }

  /**
   * Met à jour un rôle
   */
  async update(id: string, data: UpdateRoleData): Promise<Role> {
    const response = await api.patch(`/api/roles/${id}`, data);
    if (response.data.success) {
      return response.data.role;
    }
    throw new Error(response.data.error || 'Erreur lors de la mise à jour du rôle');
  }

  /**
   * Supprime un rôle
   */
  async delete(id: string): Promise<void> {
    const response = await api.delete(`/api/roles/${id}`);
    if (!response.data.success) {
      throw new Error(response.data.error || 'Erreur lors de la suppression du rôle');
    }
  }

  /**
   * Attribue un rôle à un utilisateur
   */
  async assignToUser(roleId: string, userId: string): Promise<void> {
    const response = await api.post(`/api/roles/${roleId}/assign`, { userId });
    if (!response.data.success) {
      throw new Error(response.data.error || 'Erreur lors de l\'attribution du rôle');
    }
  }

  /**
   * Duplique un rôle
   */
  async duplicate(roleId: string, newName: string, newDisplayName: string): Promise<Role> {
    const role = await this.getById(roleId);
    
    // Préparer les permissions
    let permissions: string[] = [];
    if (role.hasAllPermissions) {
      permissions = ['*:*'];
    } else if (role.permissions) {
      permissions = role.permissions.map(p => {
        if (p.targetId) {
          return `${p.resource}:${p.action}:${p.targetId}`;
        }
        return `${p.resource}:${p.action}`;
      });
    }

    // Créer le nouveau rôle
    return this.create({
      name: newName,
      displayName: newDisplayName,
      description: role.description || undefined,
      color: role.color,
      icon: role.icon || undefined,
      priority: role.priority,
      permissions
    });
  }
}

export const rolesService = new RolesService();

