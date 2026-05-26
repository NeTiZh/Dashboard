import { useState, useEffect } from 'react';
import api from '../services/api';
import Modal from './Modal';
import { hasPermission } from '../utils/rolePermissions';
import { User } from '../contexts/AuthContext';

export interface GameServerConfig {
  id: string;
  name: string;
  type: string;
  category?: string;
  ip: string;
  port: number;
  manager: 'pm2' | 'docker';
  autoReboot: boolean;
  rebootTime?: string | null;
  maintenanceMode?: boolean;
  pm2Name?: string;
  logPath?: string | null;
  path?: string | null;
  startCommand?: string;
  pidFile?: string;
  containerName?: string;
  image?: string;
  volumesPath?: string;
  env?: Record<string, string>;
}

interface AdminServersTabProps {
  user: User | null;
  showToast: (msg: string, type: 'success' | 'error') => void;
}

export default function AdminServersTab({ user, showToast }: AdminServersTabProps) {
  const [servers, setServers] = useState<GameServerConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingServer, setEditingServer] = useState<GameServerConfig | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [serverToDelete, setServerToDelete] = useState<GameServerConfig | null>(null);
  const [form, setForm] = useState({
    name: '',
    type: '',
    category: 'game_server' as string,
    manager: 'pm2' as 'pm2' | 'docker',
    ip: '',
    port: 8211,
    autoReboot: false,
    rebootTime: '06:00',
    pm2Name: '',
    startCommand: '',
    pidFile: '',
    containerName: '',
    image: '',
    volumesPath: '',
    envJson: '{}'
  });

  const loadServers = async () => {
    if (!user?.role || !hasPermission(user.role, 'server', 'admin_view')) return;
    setLoading(true);
    try {
      const res = await api.get('/api/game-servers');
      setServers(res.data.data?.servers || []);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Erreur chargement', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServers();
  }, [user?.role]);

  const resetForm = () => {
    setForm({
      name: '',
      type: '',
      category: 'game_server',
      manager: 'pm2',
      ip: '',
      port: 8211,
      autoReboot: false,
      rebootTime: '06:00',
      pm2Name: '',
      startCommand: '',
      pidFile: '',
      containerName: '',
      image: '',
      volumesPath: '',
      envJson: '{}'
    });
    setEditingServer(null);
  };

  const openCreate = () => {
    resetForm();
    setShowModal(true);
  };

  const openEdit = (s: GameServerConfig) => {
    setEditingServer(s);
    setForm({
      name: s.name,
      type: s.type,
      category: s.category || 'game_server',
      manager: s.manager,
      ip: s.ip,
      port: s.port,
      autoReboot: s.autoReboot,
      rebootTime: s.rebootTime || '06:00',
      pm2Name: (s as any).pm2Name || '',
      startCommand: (s as any).startCommand || '',
      pidFile: (s as any).pidFile || '',
      containerName: (s as any).containerName || '',
      image: (s as any).image || '',
      volumesPath: (s as any).volumesPath || '',
      envJson: (s as any).env ? JSON.stringify((s as any).env, null, 2) : '{}'
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPermission(user?.role, 'server', 'admin_manage')) return;
    setLoading(true);
    try {
      const body: any = {
        name: form.name,
        type: form.type,
        category: form.category,
        manager: form.manager,
        ip: form.category === 'bot' ? '127.0.0.1' : form.ip,
        port: form.category === 'bot' ? 0 : form.port,
        autoReboot: form.autoReboot,
        rebootTime: form.autoReboot ? form.rebootTime : null
      };
      if (form.manager === 'pm2') {
        body.pm2Name = form.pm2Name;
        body.startCommand = form.startCommand || `pm2 restart ${form.pm2Name}`;
        body.pidFile = form.pidFile || undefined;
      } else {
        body.containerName = form.containerName;
        body.image = form.image;
        body.volumesPath = form.volumesPath;
        try {
          body.env = JSON.parse(form.envJson || '{}');
        } catch {
          body.env = {};
        }
      }
      const getSuccessMessage = (action: 'create' | 'update') => {
        const cat = form.category;
        if (cat === 'bot') return action === 'create' ? 'Bot créé avec succès' : 'Bot modifié avec succès';
        if (cat === 'tool') return action === 'create' ? 'Outil créé avec succès' : 'Outil modifié avec succès';
        return action === 'create' ? 'Serveur créé avec succès' : 'Serveur modifié avec succès';
      };
      if (editingServer) {
        await api.put(`/api/game-servers/${editingServer.id}`, body);
        showToast(getSuccessMessage('update'), 'success');
      } else {
        await api.post('/api/game-servers', body);
        showToast(getSuccessMessage('create'), 'success');
      }
      setShowModal(false);
      resetForm();
      loadServers();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Erreur', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!serverToDelete || !hasPermission(user?.role, 'server', 'admin_manage')) return;
    setLoading(true);
    try {
      await api.delete(`/api/game-servers/${serverToDelete.id}`);
      const cat = serverToDelete.category || 'game_server';
      const msg = cat === 'bot' ? 'Bot supprimé avec succès' : cat === 'tool' ? 'Outil supprimé avec succès' : 'Serveur supprimé avec succès';
      showToast(msg, 'success');
      setShowDeleteModal(false);
      setServerToDelete(null);
      loadServers();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Erreur', 'error');
    } finally {
      setLoading(false);
    }
  };

  const canManage = user?.role && hasPermission(user.role, 'server', 'admin_manage');
  const canMaintenance = user?.role && (hasPermission(user.role, 'server', 'maintenance') || hasPermission(user.role, 'server', 'admin_manage'));
  const [maintenanceLoading, setMaintenanceLoading] = useState<string | null>(null);

  const toggleMaintenance = async (s: GameServerConfig) => {
    if (!canMaintenance) return;
    setMaintenanceLoading(s.id);
    try {
      const enabled = !(s.maintenanceMode ?? false);
      const res = await api.post(`/api/game-servers/maintenance/${s.id}`, { enabled });
      if (res.data?.success !== false) {
        const newMode = res.data?.maintenanceMode ?? enabled;
        setServers(prev => prev.map(x => x.id === s.id ? { ...x, maintenanceMode: newMode } : x));
        showToast(res.data?.message || (newMode ? 'Maintenance activée' : 'Maintenance désactivée'), 'success');
        await loadServers(); // Rafraîchir pour sync avec la BDD
      } else {
        showToast(res.data?.error || 'Erreur', 'error');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'Erreur', 'error');
    } finally {
      setMaintenanceLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <h2 className="text-xl font-bold text-text-primary">Serveurs & Bots</h2>
        {canManage && (
          <button
            onClick={openCreate}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2 bg-accent/20 hover:bg-accent/30 border border-accent/30 rounded-lg font-semibold text-white transition-all"
          >
            + Ajouter une entité
          </button>
        )}
      </div>

      {loading && servers.length === 0 ? (
        <p className="text-text-muted">Chargement...</p>
      ) : servers.length === 0 ? (
        <p className="text-text-muted">Aucune entité configurée.</p>
      ) : (
        <div className="space-y-8">
          {(() => {
            const gameServers = servers.filter((s) => (s.category || 'game_server') === 'game_server');
            const bots = servers.filter((s) => (s.category || 'game_server') === 'bot');
            const tools = servers.filter((s) => (s.category || 'game_server') === 'tool');

            const renderCard = (s: GameServerConfig) => (
              <div
                key={s.id}
                className="bg-card-bg border border-border-default rounded-xl p-4 flex flex-col gap-4"
              >
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 min-w-0">
                  <div className="min-w-0">
                    <p className="font-bold text-text-primary truncate">{s.name}</p>
                    <p className="text-sm text-text-secondary">
                      {s.category === 'bot' ? s.manager : `${s.ip} • ${s.manager}`}
                    </p>
                  </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canMaintenance && (
                    <button
                      type="button"
                      onClick={() => toggleMaintenance(s)}
                      disabled={!!maintenanceLoading}
                      title={s.maintenanceMode ? 'Désactiver maintenance' : 'Activer maintenance'}
                      className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-lg font-medium transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                        s.maintenanceMode
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-400'
                          : 'bg-border-default/50 hover:bg-border-default border border-border-default text-text-secondary'
                      }`}
                    >
                      {maintenanceLoading === s.id ? (
                        <span className="animate-spin">⏳</span>
                      ) : (
                        <>
                          <span className="hidden sm:inline" aria-hidden>Maintenance</span>
                          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
                          </svg>
                        </>
                      )}
                    </button>
                  )}
                  {canManage && (
                    <>
                      <button
                        onClick={() => openEdit(s)}
                        className="min-h-[44px] px-3 sm:px-4 py-2 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-500/40 rounded-lg text-blue-400 font-medium transition-all flex items-center gap-1.5"
                        title="Modifier"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0" aria-hidden><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        <span className="hidden sm:inline">Modifier</span>
                      </button>
                      <button
                        onClick={() => {
                          setServerToDelete(s);
                          setShowDeleteModal(true);
                        }}
                        className="min-h-[44px] px-3 sm:px-4 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 rounded-lg text-red-400 font-medium transition-all flex items-center gap-1.5"
                        title="Supprimer"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0" aria-hidden><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                        <span className="hidden sm:inline">Supprimer</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
                {s.maintenanceMode && (
                  <span className="text-xs text-amber-400 bg-amber-500/10 px-2 py-1 rounded-full w-fit">
                    Mode maintenance actif
                  </span>
                )}
              </div>
            );

            return (
              <>
                {gameServers.length > 0 && (
                  <section>
                    <h3 className="text-lg font-bold text-text-primary mb-4">🎮 Serveurs de Jeux</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {gameServers.map(renderCard)}
                    </div>
                  </section>
                )}
                {bots.length > 0 && (
                  <section>
                    <h3 className="text-lg font-bold text-text-primary mb-4">🤖 Bots Discord</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {bots.map(renderCard)}
                    </div>
                  </section>
                )}
                {tools.length > 0 && (
                  <section>
                    <h3 className="text-lg font-bold text-text-primary mb-4">🛠️ Outils & Autres</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {tools.map(renderCard)}
                    </div>
                  </section>
                )}
              </>
            );
          })()}
        </div>
      )}

      <Modal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          resetForm();
        }}
        title={editingServer ? 'Modifier l\'entité' : 'Ajouter une entité'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex flex-col gap-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">Nom</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                placeholder="Ex: Serveur Palworld principal"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">Type (identifiant visuel)</label>
              <input
                type="text"
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                placeholder="Ex: sbox, palworld, discord-bot..."
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">Catégorie</label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
              >
                <option value="game_server">Serveur de jeu</option>
                <option value="bot">Bot</option>
                <option value="tool">Outil</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">Manager</label>
              <div className="flex gap-2 p-1 bg-holden-darker/50 rounded-lg border border-border-default w-full sm:max-w-sm">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, manager: 'pm2' }))}
                  className={`flex-1 min-h-[44px] rounded-md font-medium transition-all ${
                    form.manager === 'pm2'
                      ? 'bg-accent text-white'
                      : 'text-text-secondary hover:bg-border-default/50'
                  }`}
                >
                  PM2
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, manager: 'docker' }))}
                  className={`flex-1 min-h-[44px] rounded-md font-medium transition-all ${
                    form.manager === 'docker'
                      ? 'bg-accent text-white'
                      : 'text-text-secondary hover:bg-border-default/50'
                  }`}
                >
                  Docker
                </button>
              </div>
            </div>
            {form.category !== 'bot' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">IP</label>
                  <input
                    type="text"
                    value={form.ip}
                    onChange={(e) => setForm((f) => ({ ...f, ip: e.target.value }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: 127.0.0.1"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Port</label>
                  <input
                    type="number"
                    value={form.port}
                    onChange={(e) => setForm((f) => ({ ...f, port: parseInt(e.target.value, 10) || 0 }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: 8211"
                    required
                  />
                </div>
              </div>
            )}
          </div>

          {form.manager === 'pm2' && (
            <div className="space-y-4 pt-2 border-t border-border-default">
              <h4 className="text-sm font-semibold text-text-primary">Champs PM2</h4>
              <p className="text-xs text-text-muted">Les logs sont automatiquement lus depuis ~/.pm2/logs/</p>
              <div className="flex flex-col gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Nom du process PM2</label>
                  <input
                    type="text"
                    value={form.pm2Name}
                    onChange={(e) => {
                      const pm2Name = e.target.value;
                      setForm((f) => ({
                        ...f,
                        pm2Name,
                        startCommand: pm2Name ? `pm2 restart ${pm2Name}` : f.startCommand
                      }));
                    }}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: holden_v2, sbox, palworld"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Commande de démarrage</label>
                  <input
                    type="text"
                    value={form.startCommand}
                    onChange={(e) => setForm((f) => ({ ...f, startCommand: e.target.value }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: pm2 restart holden_v2"
                  />
                </div>
              </div>
            </div>
          )}

          {form.manager === 'docker' && (
            <div className="space-y-4 pt-2 border-t border-border-default">
              <h4 className="text-sm font-semibold text-text-primary">Champs Docker</h4>
              <div className="flex flex-col gap-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Nom du conteneur</label>
                  <input
                    type="text"
                    value={form.containerName}
                    onChange={(e) => setForm((f) => ({ ...f, containerName: e.target.value }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: palworld-server"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Image Docker</label>
                  <input
                    type="text"
                    value={form.image}
                    onChange={(e) => setForm((f) => ({ ...f, image: e.target.value }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: thijsvanloef/palworld-server-docker:latest"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Chemin des volumes</label>
                  <input
                    type="text"
                    value={form.volumesPath}
                    onChange={(e) => setForm((f) => ({ ...f, volumesPath: e.target.value }))}
                    className="w-full min-h-[44px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                    placeholder="Ex: /home/ubuntu/palworld-data"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Variables d'environnement (JSON)</label>
                  <textarea
                    value={form.envJson}
                    onChange={(e) => setForm((f) => ({ ...f, envJson: e.target.value }))}
                    className="w-full min-h-[100px] px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white font-mono text-sm"
                    placeholder='{"PORT": "8211", "SERVER_NAME": "Mon serveur"}'
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-4 pt-2 border-t border-border-default">
            <h4 className="text-sm font-semibold text-text-primary">Reboot automatique</h4>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.autoReboot}
                  onChange={(e) => setForm((f) => ({ ...f, autoReboot: e.target.checked }))}
                  className="rounded text-blue-500"
                />
                <span className="text-text-primary">Activer</span>
              </label>
              {form.autoReboot && (
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">Heure (HH:MM)</label>
                  <input
                    type="time"
                    value={form.rebootTime}
                    onChange={(e) => setForm((f) => ({ ...f, rebootTime: e.target.value }))}
                    className="px-4 py-2 bg-holden-darker/50 border border-border-default rounded-lg text-white"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-4">
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                resetForm();
              }}
              className="flex-1 min-h-[44px] px-4 py-2 bg-text-muted/20 hover:bg-text-muted/30 rounded-lg font-semibold text-white transition-all"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-[44px] px-4 py-2 bg-accent/20 hover:bg-accent/30 border border-accent/30 rounded-lg font-semibold text-white transition-all disabled:opacity-50"
            >
              {editingServer ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setServerToDelete(null);
        }}
        title="Supprimer le serveur"
      >
        {serverToDelete && (
          <div className="space-y-4">
            <p className="text-text-secondary">
              Êtes-vous sûr de vouloir supprimer <strong className="text-text-primary">{serverToDelete.name}</strong> ?
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-3">
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  setServerToDelete(null);
                }}
                className="flex-1 min-h-[44px] px-4 py-2 bg-text-muted/20 hover:bg-text-muted/30 rounded-lg font-semibold text-white"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={loading}
                className="flex-1 min-h-[44px] px-4 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 rounded-lg font-semibold text-red-400"
              >
                Supprimer
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
