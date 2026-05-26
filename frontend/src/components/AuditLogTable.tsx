import { useState, useEffect, useCallback } from 'react';
import { auditService, AuditLog, AuditLogFilters } from '../services/auditService';
import PremiumBadge from './PremiumBadge';
import { getPremiumBadgeRoleFromRole } from '../utils/getPremiumBadgeRole';

interface AuditLogTableProps {
  filters?: AuditLogFilters;
}

export default function AuditLogTable({ filters: externalFilters = {} }: AuditLogTableProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(50);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce pour la recherche
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1); // Reset à la page 1 lors d'une nouvelle recherche
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const allFilters: AuditLogFilters = {
        ...externalFilters,
        search: debouncedSearch || undefined,
        limit: pageSize,
        offset: (currentPage - 1) * pageSize
      };

      const response = await auditService.getLogs(allFilters);
      setLogs(response.logs);
      setTotal(response.total);
    } catch (error: any) {
      console.error('Erreur chargement logs:', error);
    } finally {
      setLoading(false);
    }
  }, [currentPage, debouncedSearch, externalFilters, pageSize]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const getActionLabel = (action: string) => {
    const actionLabels: Record<string, string> = {
      'auth:login': 'Connexion',
      'auth:logout': 'Déconnexion',
      'auth:register': 'Inscription',
      'auth:login_failed': 'Tentative de connexion échouée',
      'user:create': 'Création utilisateur',
      'user:validate': 'Validation utilisateur',
      'user:reject': 'Rejet utilisateur',
      'user:delete': 'Suppression utilisateur',
      'user:ban': 'Bannissement',
      'user:unban': 'Débannissement',
      'role:create': 'Création rôle',
      'role:update': 'Modification rôle',
      'role:delete': 'Suppression rôle',
      'role:assign': 'Attribution rôle',
      'server:start': 'Démarrage serveur',
      'server:stop': 'Arrêt serveur',
      'server:restart': 'Redémarrage serveur',
      'server:configure': 'Configuration serveur',
      'server:status_change': 'Changement de statut serveur',
      'server:palworld:kick': 'Kick joueur (Palworld)',
      'server:palworld:ban': 'Bannir joueur (Palworld)',
      'server:palworld:unban': 'Débannir joueur (Palworld)',
      'server:palworld:command': 'Commande console (Palworld)',
      'server:palworld:save': 'Sauvegarde serveur (Palworld)',
      'server:palworld:broadcast': 'Message broadcast (Palworld)',
      'server:palworld:shutdown': 'Arrêt serveur (Palworld)',
      'server:projectzomboid:kick': 'Kick joueur (Project Zomboid)',
      'server:projectzomboid:ban': 'Bannir joueur (Project Zomboid)',
      'server:projectzomboid:unban': 'Débannir joueur (Project Zomboid)',
      'server:projectzomboid:command': 'Commande console (Project Zomboid)',
      'server:projectzomboid:save': 'Sauvegarde serveur (Project Zomboid)',
      'server:projectzomboid:broadcast': 'Message broadcast (Project Zomboid)',
      'server:projectzomboid:shutdown': 'Arrêt serveur (Project Zomboid)',
      'bot:start': 'Démarrage bot',
      'bot:stop': 'Arrêt bot',
      'bot:restart': 'Redémarrage bot',
      'ticket:create': 'Création ticket',
      'ticket:reply': 'Réponse ticket',
      'ticket:close': 'Fermeture ticket',
      'ticket:delete': 'Suppression ticket',
      'profile:change_password': 'Changement mot de passe',
      'profile:change_username': 'Changement username',
      'profile:upload_avatar': 'Upload avatar',
      'profile:delete_avatar': 'Suppression avatar'
    };
    return actionLabels[action] || action;
  };

  const getResourceLabel = (resource: string) => {
    const resourceLabels: Record<string, string> = {
      'auth': 'Authentification',
      'user': 'Utilisateur',
      'role': 'Rôle',
      'server': 'Serveur',
      'bot': 'Bot',
      'ticket': 'Ticket',
      'profile': 'Profil'
    };
    return resourceLabels[resource] || resource;
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="space-y-4">
      {/* Barre de recherche */}
      <div className="bg-card-bg rounded-xl shadow-lg border border-border-default p-4">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:space-x-4">
          <div className="flex-1 relative w-full">
            <input
              type="text"
              placeholder="Rechercher dans les logs..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[44px] px-4 py-3 pl-10 bg-card-bg border border-border-default rounded-lg text-text-primary placeholder-gray-500 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400">
              🔍
            </div>
          </div>
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="min-h-[44px] px-4 py-2 bg-v2-dark text-text-secondary rounded-lg hover:bg-holden-light/30 transition-colors"
            >
              Effacer
            </button>
          )}
        </div>
      </div>

      {/* Tableau */}
      <div className="bg-card-bg rounded-xl shadow-lg border border-border-default overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-8 text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
            <p className="mt-4 text-text-secondary">Chargement des logs...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-text-secondary">Aucun log trouvé</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead className="bg-card-bg border-b border-border-default">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Utilisateur
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Action
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Ressource
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Cible
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      IP
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Statut
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-text-muted uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-card-bg divide-y divide-border-default">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-card-bg transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary text-gray-100">
                        {formatDate(log.createdAt)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-medium text-text-primary text-gray-100">
                            {log.user.username}
                          </span>
                          {log.user.role && (() => {
                            // Convertir le rôle partiel en UserRole complet avec valeurs par défaut
                            const fullRole: import('../contexts/AuthContext').UserRole = {
                              id: log.user.role.id,
                              name: log.user.role.name,
                              displayName: log.user.role.displayName,
                              color: log.user.role.color || '#6366F1',
                              icon: log.user.role.icon || null,
                              priority: log.user.role.priority || 0
                            };
                            return (
                              <PremiumBadge
                                role={getPremiumBadgeRoleFromRole(fullRole)}
                                customColor={fullRole.color}
                                customIcon={fullRole.icon || undefined}
                              />
                            );
                          })()}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary text-gray-100">
                        {getActionLabel(log.action)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary text-gray-100">
                        {getResourceLabel(log.resource)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-text-muted">
                        {log.targetId || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-text-muted">
                        {log.ip || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {log.success ? (
                          <span className="px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800 bg-green-900/30 text-green-400">
                            ✓ Succès
                          </span>
                        ) : (
                          <span className="px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800 bg-red-900/30 text-red-400">
                            ✗ Échec
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="text-blue-600 hover:text-blue-800 text-blue-400 hover:text-blue-300"
                        >
                          Détails
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="bg-card-bg px-6 py-4 border-t border-border-default flex items-center justify-between">
                <div className="text-sm text-text-secondary">
                  Affichage de {(currentPage - 1) * pageSize + 1} à {Math.min(currentPage * pageSize, total)} sur {total} logs
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 text-sm font-medium text-text-secondary bg-card-bg border border-border-default rounded-lg hover:bg-card-bg hover:bg-holden-darker disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Précédent
                  </button>
                  <span className="px-4 py-2 text-sm font-medium text-text-secondary">
                    Page {currentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 text-sm font-medium text-text-secondary bg-card-bg border border-border-default rounded-lg hover:bg-card-bg hover:bg-holden-darker disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Suivant
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal Détails */}
      {selectedLog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" onClick={() => setSelectedLog(null)}>
          <div className="bg-card-bg rounded-xl shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-6 border-b border-border-default">
              <h3 className="text-xl font-bold text-text-primary">Détails du log</h3>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="text-sm font-medium text-text-muted">Date</label>
                <p className="text-text-primary">{formatDate(selectedLog.createdAt)}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-text-muted">Utilisateur</label>
                <p className="text-text-primary">{selectedLog.user.username}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-text-muted">Action</label>
                <p className="text-text-primary">{getActionLabel(selectedLog.action)} ({selectedLog.action})</p>
              </div>
              <div>
                <label className="text-sm font-medium text-text-muted">Ressource</label>
                <p className="text-text-primary">{getResourceLabel(selectedLog.resource)}</p>
              </div>
              {selectedLog.targetId && (
                <div>
                  <label className="text-sm font-medium text-text-muted">Cible</label>
                  <p className="text-text-primary">{selectedLog.targetId}</p>
                </div>
              )}
              {selectedLog.details && (
                <div>
                  <label className="text-sm font-medium text-text-muted">Détails</label>
                  <pre className="mt-2 p-4 bg-card-bg rounded-lg text-sm text-text-primary overflow-x-auto">
                    {JSON.stringify(selectedLog.details, null, 2)}
                  </pre>
                </div>
              )}
              {selectedLog.ip && (
                <div>
                  <label className="text-sm font-medium text-text-muted">Adresse IP</label>
                  <p className="text-text-primary">{selectedLog.ip}</p>
                </div>
              )}
              {selectedLog.userAgent && (
                <div>
                  <label className="text-sm font-medium text-text-muted">User-Agent</label>
                  <p className="text-text-primary text-sm break-all">{selectedLog.userAgent}</p>
                </div>
              )}
              {selectedLog.error && (
                <div>
                  <label className="text-sm font-medium text-red-500 text-red-400">Erreur</label>
                  <p className="text-red-600 text-red-400">{selectedLog.error}</p>
                </div>
              )}
            </div>
            <div className="p-6 border-t border-border-default flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-v2-dark text-text-secondary rounded-lg hover:hover:bg-holden-light/30 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

