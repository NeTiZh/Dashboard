import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../contexts/AuthContext';
import { usePageReady, useIsPreloading } from '../contexts/PageReadyContext';
import { getRouteData, setRouteData } from '../utils/routeDataCache';
import { Bot, GameServer, SystemInfo } from '../types';
import Header from '../components/Header';
import Modal from '../components/Modal';
import ServiceCard from '../components/ServiceCard';
import BotCard from '../components/BotCard';
import api from '../services/api';
import { SOCKET_URL } from '../config/api';

export default function Dashboard() {
  const { user } = useAuth();
  const isPreloading = useIsPreloading();
  const cached = !isPreloading ? getRouteData<{ bots: Bot[]; gameServers: GameServer[]; system: SystemInfo | null; uptime: number }>('/') : null;
  const [bots, setBots] = useState<Bot[]>(cached?.bots ?? []);
  const [gameServers, setGameServers] = useState<GameServer[]>(cached?.gameServers ?? []);
  const [system, setSystem] = useState<SystemInfo | null>(cached?.system ?? null);
  const [serverUptime, setServerUptime] = useState<number>(cached?.uptime ?? 0);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [loading, setLoading] = useState(isPreloading || !cached);
  usePageReady(!loading);
  const [showRebootModal, setShowRebootModal] = useState(false);
  const [selectedServer, setSelectedServer] = useState<GameServer | null>(null);
  const [rebootEnabled, setRebootEnabled] = useState(false);
  const [rebootTime, setRebootTime] = useState('06:00');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  useEffect(() => {
    loadMetrics();
    const interval = setInterval(loadMetrics, 5000); // Mise à jour statut toutes les 5 secondes
    const timeInterval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => {
      clearInterval(interval);
      clearInterval(timeInterval);
    };
  }, []);

  // Mise à jour instantanée du voyant après start/stop/restart (sans attendre le prochain poll)
  useEffect(() => {
    const socket = io(SOCKET_URL, { withCredentials: true });
    socket.on('entity-status-update', (data: { entityId: string; entityType: string; status: string }) => {
      const { entityId, entityType, status } = data;
      if (entityType === 'bot') {
        setBots((prev) =>
          prev.map((b) =>
            (b.id || b.name) === entityId ? { ...b, status } : b
          )
        );
      } else {
        setGameServers((prev) =>
          prev.map((s) => (s.id === entityId ? { ...s, status } : s))
        );
      }
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  const loadMetrics = async () => {
    try {
      const response = await api.get('/api/metrics');
      const data = response.data;
      console.log('✅ Données métriques chargées:', data);
      const payload = { bots: data.bots || [], gameServers: data.gameServers || [], system: data.system, uptime: data.uptime || 0 };
      setBots(payload.bots);
      setGameServers(payload.gameServers);
      setSystem(payload.system);
      setServerUptime(payload.uptime);
      setRouteData('/', payload);
      setLoading(false);
    } catch (error: any) {
      console.error('❌ Erreur chargement métriques:', error);
      console.error('Détails:', error.response?.data || error.message);
      setLoading(false);
    }
  };

  const handleBotAction = async (bot: Bot, action: 'start' | 'stop' | 'restart') => {
    const entityId = bot.id || bot.name;
    try {
      const response = await api.post(`/api/game-servers/${entityId}/${action}`);
      if (response.data.success) {
        loadMetrics();
      } else {
        alert(`Erreur: ${response.data.error}`);
      }
    } catch (error: any) {
      console.error(`Erreur ${action}:`, error);
      alert(`Erreur lors de l'${action === 'start' ? 'démarrage' : action === 'stop' ? 'arrêt' : 'redémarrage'}: ${error.message}`);
    }
  };

  const handleServerAction = async (serverId: string, action: 'start' | 'stop' | 'restart') => {
    try {
      const response = await api.post(`/api/game-servers/${serverId}/${action}`);
      if (response.data.success) {
        loadMetrics();
      } else {
        alert(`Erreur: ${response.data.error}`);
      }
    } catch (error: any) {
      console.error(`Erreur ${action} serveur:`, error);
      alert(`Erreur lors de l'${action === 'start' ? 'démarrage' : action === 'stop' ? 'arrêt' : 'redémarrage'}: ${error.message}`);
    }
  };

  const openRebootModal = (server: GameServer) => {
    setSelectedServer(server);
    setRebootEnabled(server.autoReboot || false);
    setRebootTime(server.rebootTime || '06:00');
    setShowRebootModal(true);
  };

  const saveRebootConfig = async () => {
    if (!selectedServer) return;
    
    try {
      const response = await api.post(`/api/game-servers/${selectedServer.id}/auto-reboot`, {
        enabled: rebootEnabled,
        time: rebootEnabled ? rebootTime : null
      });
      
      if (response.data.success) {
        setShowRebootModal(false);
        loadMetrics();
      } else {
        alert(`Erreur: ${response.data.error}`);
      }
    } catch (error: any) {
      console.error('Erreur configuration reboot:', error);
      alert(`Erreur: ${error.message}`);
    }
  };


  return (
    <div className="min-h-screen bg-card-bg transition-colors duration-200">
      <Header 
        title="Dashboard HOLDEN"
        subtitle="Monitoring & Gestion"
        serverUptime={serverUptime}
        currentTime={currentTime}
        currentPage="dashboard"
      />

      <main className="w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        {loading && !system && (
          <p className="text-text-muted py-4">Chargement...</p>
        )}
        {/* Stats globales */}
        {system && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {/* CPU Total */}
            {(() => {
              const cpuCount = system?.cpu?.cores ?? 1;
              const maxCpu = cpuCount * 100;
              const cpuRaw = bots.reduce((sum, b) => sum + b.cpu, 0) + gameServers.reduce((sum, s) => sum + (s.cpu ?? 0), 0);
              const cpuPercentTotal = Math.min((cpuRaw / maxCpu) * 100, 100);
              return (
                <div className="bg-card-bg border border-border-default rounded-xl p-4 transition-all duration-300 hover:border-border-hover hover:shadow-[0_0_20px_rgba(59,130,246,0.05)] cursor-pointer flex flex-col justify-center">
                  <div className="flex justify-between items-center mb-2">
                    <p className="text-sm text-text-secondary font-medium">CPU Total</p>
                    <p className="text-sm font-bold text-text-primary">{cpuRaw.toFixed(0)}% ({cpuPercentTotal.toFixed(1)}%)</p>
                  </div>
                  <div className="w-full h-2 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B] relative">
                    <div className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-[#3B82F6] to-[#60A5FA]" style={{ width: `${cpuPercentTotal}%` }} />
                    {cpuCount > 1 && Array.from({ length: cpuCount - 1 }).map((_, i) => (
                      <div key={i} className="absolute top-0 bottom-0 w-px bg-slate-700/80 pointer-events-none" style={{ left: `${((i + 1) / cpuCount) * 100}%` }} />
                    ))}
                  </div>
                </div>
              );
            })()}
            
            {/* RAM Total */}
            <div className="bg-card-bg border border-border-default rounded-xl p-4 transition-all duration-300 hover:border-border-hover hover:shadow-[0_0_20px_rgba(59,130,246,0.05)] cursor-pointer flex flex-col justify-center">
              <div className="flex justify-between items-center mb-2">
                <p className="text-sm text-text-secondary font-medium">RAM Total</p>
                <p className="text-sm font-bold text-text-primary">
                  {((bots.reduce((sum, b) => sum + b.memory, 0) + gameServers.reduce((sum, s) => sum + s.memory, 0)) / 1024).toFixed(2)} GB / {system.memory.total.toFixed(2)} GB
                </p>
              </div>
              <div className="w-full h-2 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B]">
                <div 
                  className="h-full bg-gradient-to-r from-[#A855F7] to-[#7C3AED] rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(((bots.reduce((sum, b) => sum + b.memory, 0) + gameServers.reduce((sum, s) => sum + s.memory, 0)) / 1024 / system.memory.total) * 100, 100)}%` }}
                ></div>
              </div>
            </div>
            
            {/* Disque Total */}
            <div className="bg-card-bg border border-border-default rounded-xl p-4 transition-all duration-300 hover:border-border-hover hover:shadow-[0_0_20px_rgba(59,130,246,0.05)] cursor-pointer flex flex-col justify-center">
              <div className="flex justify-between items-center mb-2">
                <p className="text-sm text-text-secondary font-medium">Disque Total</p>
                <p className="text-sm font-bold text-text-primary">
                  {system.disk ? system.disk.used.toFixed(2) : '0'} GB / {system.disk ? system.disk.size.toFixed(2) : '0'} GB
                </p>
              </div>
              <div className="w-full h-2 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B]">
                <div 
                  className="h-full bg-gradient-to-r from-[#F59E0B] to-[#D97706] rounded-full transition-all duration-500"
                  style={{ width: `${system.disk ? Math.min((system.disk.used / system.disk.size) * 100, 100) : 0}%` }}
                ></div>
              </div>
            </div>
          </div>
        )}

        {/* Filtre par catégorie */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-sm text-text-secondary">Filtrer:</span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-card-bg border border-border-default text-text-primary text-sm font-medium"
          >
            <option value="all">Tout</option>
            <option value="game_server">Serveurs de jeu</option>
            <option value="bot">Bots</option>
            <option value="tool">Outils</option>
          </select>
        </div>

        {/* Serveurs de jeu */}
        {(() => {
          const filteredServers = gameServers.filter((s) => categoryFilter === 'all' || s.category === categoryFilter);
          if (filteredServers.length === 0) return null;
          return (
          <div className="mb-6">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <h2 className="text-lg sm:text-xl font-bold text-text-primary shrink-0">Serveurs de jeu</h2>
              <span className="text-sm px-3 py-1 rounded-lg bg-slate-800/50 border border-blue-500/50 text-text-primary font-medium shrink-0">
                {filteredServers.filter(s => s.status === 'online' || s.status === 'launching' || s.status === 'starting').length}/{filteredServers.length} actifs
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredServers.map((server) => (
                <ServiceCard
                  key={server.id}
                  server={server}
                  user={user}
                  cpuCount={system?.cpu?.cores ?? 1}
                  onServerAction={handleServerAction}
                  onOpenRebootModal={openRebootModal}
                />
              ))}
            </div>
          </div>
          );
        })()}

        {/* Bots */}
        {(categoryFilter === 'all' || categoryFilter === 'bot') && bots.length > 0 && (
          <div className="mb-6">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <h2 className="text-lg sm:text-xl font-bold text-text-primary shrink-0">Bots Discord</h2>
              <span className="text-sm px-3 py-1 rounded-lg bg-slate-800/50 border border-violet-500/50 text-text-primary font-medium shrink-0">
                {bots.filter(b => ['online', 'launching', 'starting'].includes(b.status)).length}/{bots.length} en ligne
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bots.map((bot) => (
                <BotCard
                  key={bot.id || bot.name}
                  bot={bot}
                  user={user}
                  cpuCount={system?.cpu?.cores ?? 1}
                  onBotAction={(_, action) => handleBotAction(bot, action)}
                />
              ))}
            </div>
          </div>
        )}

      </main>

      {/* Modal Reboot Automatique */}
      <Modal
        isOpen={showRebootModal}
        onClose={() => setShowRebootModal(false)}
        title="🔄 Reboot Automatique"
      >
        {selectedServer && (
          <div className="space-y-4">
            <div className="p-3 bg-card-bg/50 rounded-lg">
              <p className="text-sm font-medium text-text-secondary">Serveur:</p>
              <p className="text-lg font-bold text-text-primary">{selectedServer.name}</p>
            </div>
            
            <div className="flex items-center space-x-3">
              <input
                type="checkbox"
                id="rebootEnabled"
                checked={rebootEnabled}
                onChange={(e) => setRebootEnabled(e.target.checked)}
                className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500"
              />
              <label htmlFor="rebootEnabled" className="text-sm font-medium text-text-secondary">
                Activer le reboot automatique quotidien
              </label>
            </div>

            {rebootEnabled && (
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Heure du reboot
                </label>
                <input
                  type="time"
                  value={rebootTime}
                  onChange={(e) => setRebootTime(e.target.value)}
                  className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white transition-all duration-200"
                />
                <p className="mt-1 text-xs text-text-muted">
                  Format 24h (ex: 06:00, 14:30)
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                onClick={saveRebootConfig}
                className="flex-1 min-h-[44px] bg-accent/20 hover:bg-accent/30 backdrop-blur-sm border border-accent/30 text-white px-4 py-3 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
              >
                Enregistrer
              </button>
              <button
                onClick={() => setShowRebootModal(false)}
                className="flex-1 min-h-[44px] bg-text-muted/20 hover:bg-text-muted/30 backdrop-blur-sm border border-text-muted/30 text-white px-4 py-3 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
