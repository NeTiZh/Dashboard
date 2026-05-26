import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePageReady } from '../contexts/PageReadyContext';
import { hasPermission } from '../utils/rolePermissions';
import { palworldService } from '../services/palworldService';
import { metricsService } from '../services/metricsService';
import { PalworldPlayer, PalworldServerInfo, PalworldServerMetrics, GameServer } from '../types';
import { formatUptime } from '../utils/formatUptime';
import Header from '../components/Header';
import { io, Socket } from 'socket.io-client';
import { SOCKET_URL } from '../config/api';
import Modal from '../components/Modal';

export default function Palworld() {
  const { user } = useAuth();
  usePageReady(true);
  const [serverInfo, setServerInfo] = useState<PalworldServerInfo | null>(null);
  const [players, setPlayers] = useState<PalworldPlayer[]>([]);
  const [metricsData, setMetricsData] = useState<PalworldServerMetrics | null>(null);
  const [serverStatus, setServerStatus] = useState<string>('offline');
  const [consoleOutput, setConsoleOutput] = useState<string[]>([]);
  const [commandInput, setCommandInput] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [unbanSteamId, setUnbanSteamId] = useState('');
  const [apiTestResult, setApiTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [showUnbanModal, setShowUnbanModal] = useState(false);
  const [showShutdownModal, setShowShutdownModal] = useState(false);
  const [shutdownSeconds, setShutdownSeconds] = useState('60');
  const [shutdownMessage, setShutdownMessage] = useState('Le serveur va s\'arrêter');
  const [consoleTextColor, setConsoleTextColor] = useState<'green' | 'white' | 'red' | 'yellow' | 'blue' | 'cyan' | 'magenta'>('white');
  const socketRef = useRef<Socket | null>(null);
  const consoleContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTopRef = useRef(0);

  // Couleurs correspondantes pour la console
  const getBaseColor = (color: typeof consoleTextColor): string => {
    switch (color) {
      case 'green': return '#4ade80';
      case 'white': return '#ffffff';
      case 'red': return '#f87171';
      case 'yellow': return '#facc15';
      case 'blue': return '#60a5fa';
      case 'cyan': return '#22d3ee';
      case 'magenta': return '#e879f9';
      default: return '#ffffff';
    }
  };

  // Gestion du scroll intelligent (comme dans VPS.tsx)
  const handleConsoleScroll = () => {
    if (!consoleContainerRef.current) return;
    
    const container = consoleContainerRef.current;
    const scrollTop = container.scrollTop;
    const scrollHeight = container.scrollHeight;
    const clientHeight = container.clientHeight;
    
    const isAtBottom = scrollTop + clientHeight >= scrollHeight - 50;
    
    if (isAtBottom) {
      userScrolledUpRef.current = false;
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
        scrollTimeoutRef.current = null;
      }
    } else if (scrollTop < lastScrollTopRef.current) {
      userScrolledUpRef.current = true;
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      scrollTimeoutRef.current = setTimeout(() => {
        userScrolledUpRef.current = false;
        if (consoleContainerRef.current) {
          const container = consoleContainerRef.current;
          const isAtBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 50;
          if (isAtBottom) {
            container.scrollTop = container.scrollHeight;
          }
        }
      }, 8000);
    }
    
    lastScrollTopRef.current = scrollTop;
  };

  const addConsoleLine = (text: string, _type: 'info' | 'error' | 'warning' = 'info') => {
    // Filtrer les logs REST qui spamment
    if (text.includes('REST accessed endpoint')) {
      return;
    }

    const timestamp = new Date().toLocaleTimeString('fr-FR');
    setConsoleOutput((prev) => [...prev, `[${timestamp}] ${text}`]);
    // Auto-scroll seulement si l'utilisateur n'a pas scrollé vers le haut
    if (!userScrolledUpRef.current && consoleContainerRef.current) {
      setTimeout(() => {
        if (consoleContainerRef.current && !userScrolledUpRef.current) {
          consoleContainerRef.current.scrollTop = consoleContainerRef.current.scrollHeight;
        }
      }, 50);
    }
  };

  const loadData = async () => {
    try {
      const metrics = await metricsService.getMetrics();
      const palworldServer = metrics.gameServers.find((s: GameServer) => s.type === 'palworld');

      if (palworldServer) {
        setServerStatus(palworldServer.status === 'online' ? 'online' : 'offline');
      }

      try {
        const [info, playersData, metricsData] = await Promise.all([
          palworldService.getServerInfo(),
          palworldService.getPlayers(),
          palworldService.getMetrics(),
        ]);
        setServerInfo(info);
        setPlayers(playersData.players);
        setMetricsData(metricsData);
      } catch (error) {
        if (palworldServer && palworldServer.status !== 'online') {
          setServerInfo(null);
          setPlayers([]);
          setMetricsData(null);
        }
      }
    } catch (error) {
      console.error('Erreur chargement données:', error);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Charger l'historique initial des logs
    const loadHistory = async () => {
      try {
        const response = await fetch(`/api/logs/palworld/history`, { credentials: 'include' });
        const data = await response.json();
        if (data.success && data.data) {
          if (data.data.outLog) {
            const lines = data.data.outLog.split('\n')
              .filter((line: string) => line.trim())
              .filter((line: string) => !line.includes('REST accessed endpoint'));
            lines.forEach((line: string) => addConsoleLine(line, 'info'));
          }
          if (data.data.errorLog) {
            const lines = data.data.errorLog.split('\n')
              .filter((line: string) => line.trim())
              .filter((line: string) => !line.includes('REST accessed endpoint'));
            lines.forEach((line: string) => addConsoleLine(line, 'error'));
          }
        }
      } catch (error) {
        console.error('Erreur chargement historique:', error);
      }
    };
    loadHistory();
  }, []);

  useEffect(() => {
    // Connexion Socket.IO pour les logs
    const socket = io(SOCKET_URL, { withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('subscribe-palworld-logs');
    });

    socket.on('palworld-log-line', (data: { type: string; line: string; timestamp: string }) => {
      addConsoleLine(data.line, data.type === 'error' ? 'error' : 'info');
    });

    socket.on('palworld-log-error', (data: { message: string }) => {
      addConsoleLine(`✗ Erreur: ${data.message}`, 'error');
    });

    socket.on('palworld-log-warning', (data: { message: string }) => {
      addConsoleLine(`⚠️ ${data.message}`, 'warning');
    });

    return () => {
      socket.disconnect();
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);


  const sendCommand = async () => {
    if (!commandInput.trim()) return;

    addConsoleLine(`> ${commandInput}`, 'info');
    setCommandInput('');

    try {
      const result = await palworldService.command(commandInput);
      if (result.success) {
        loadData();
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const kickPlayer = async (steamId: string, playerName: string) => {
    if (!confirm(`Expulser ${playerName} (${steamId}) ?`)) return;

    try {
      const result = await palworldService.kick(steamId);
      if (result.success) {
        addConsoleLine(`✓ ${playerName} expulsé`, 'info');
        loadData();
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const banPlayer = async (steamId: string, playerName: string) => {
    if (!confirm(`Bannir ${playerName} (${steamId}) ?`)) return;

    try {
      const result = await palworldService.ban(steamId);
      if (result.success) {
        addConsoleLine(`✓ ${playerName} banni`, 'info');
        loadData();
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const handleSave = async () => {
    try {
      const result = await palworldService.save();
      if (result.success) {
        addConsoleLine('✓ Sauvegarde effectuée avec succès', 'info');
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const handleBroadcast = async () => {
    setShowBroadcastModal(true);
  };

  const confirmBroadcast = async () => {
    if (!broadcastMessage.trim()) return;
    try {
      const result = await palworldService.announce(broadcastMessage);
      if (result.success) {
        addConsoleLine(`✓ Message diffusé: "${broadcastMessage}"`, 'info');
        setBroadcastMessage('');
        setShowBroadcastModal(false);
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const handleUnban = async () => {
    setShowUnbanModal(true);
  };

  const confirmUnban = async () => {
    if (!unbanSteamId.trim()) return;
    try {
      const result = await palworldService.unban(unbanSteamId);
      if (result.success) {
        addConsoleLine(`✓ SteamID ${unbanSteamId} débanni`, 'info');
        setUnbanSteamId('');
        setShowUnbanModal(false);
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const handleShutdown = async () => {
    setShutdownSeconds('60');
    setShutdownMessage('Le serveur va s\'arrêter');
    setShowShutdownModal(true);
  };

  const confirmShutdown = async () => {
    try {
      const result = await palworldService.shutdown(parseInt(shutdownSeconds) || 0, shutdownMessage || 'Le serveur va s\'arrêter');
      if (result.success) {
        addConsoleLine(`✓ Arrêt programmé dans ${shutdownSeconds} secondes`, 'warning');
        setShowShutdownModal(false);
      }
    } catch (error: any) {
      // Erreur silencieuse - les logs du serveur apparaîtront dans la console
    }
  };

  const handleRefreshAll = async () => {
    await loadData();
  };

  const testApiConnection = async () => {
    setApiTestResult({ success: false, message: 'Test en cours...' });
    try {
      await palworldService.getServerInfo();
      setApiTestResult({ success: true, message: 'Connexion API réussie !' });
    } catch (error: any) {
      setApiTestResult({ success: false, message: `Erreur: ${error.message}` });
    }
  };

  // Vérifier les permissions : besoin de server:view:palworld
  if (!user?.role || !hasPermission(user.role, 'server', 'manage')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-card-bg">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-4">Accès refusé</h1>
          <p className="text-text-secondary">Vous n'avez pas les permissions nécessaires pour accéder à cette page.</p>
          <Link to="/" className="mt-4 inline-block bg-holden-accent hover:bg-blue-600 text-white px-4 py-2 rounded-lg">
            Retour au Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-card-bg transition-colors duration-200">
      <Header 
        title="Serveur Palworld"
        subtitle="Gestion & Administration"
        currentPage="palworld"
      />

      <main className="w-full px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="group bg-card-bg rounded-lg shadow-lg p-4 relative overflow-hidden transition-all duration-300 hover:shadow-2xl hover:scale-105 hover:-translate-y-1 cursor-pointer">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 transition-all duration-300 group-hover:w-2 group-hover:bg-blue-400"></div>
            <div className="absolute right-0 top-0 bottom-0 w-0 bg-blue-500/20 transition-all duration-300 group-hover:w-full group-hover:bg-blue-500/10"></div>
            <p className="text-sm text-text-secondary font-medium relative z-10">Joueurs</p>
            <p className="text-3xl font-bold text-text-primary mt-1 relative z-10 transition-all duration-300 group-hover:text-blue-600 group-hover:text-blue-400">
            {players.length} / {metricsData?.maxplayernum}
            </p>
            <div className="absolute right-4 top-4 text-2xl transition-all duration-300 group-hover:scale-125 group-hover:rotate-12">🎮</div>
          </div>
        {/* Statut */}
        <div className="group bg-card-bg rounded-lg shadow-lg p-4 relative overflow-hidden transition-all duration-300 hover:shadow-2xl hover:scale-105 hover:-translate-y-1 cursor-pointer">
            <div className={`absolute left-0 top-0 bottom-0 w-1 ${serverStatus === 'online' ? 'bg-green-500' : 'bg-red-500'} transition-all duration-300 group-hover:w-2 ${serverStatus === 'online' ? 'group-hover:bg-green-400' : 'group-hover:bg-red-400'}`}></div>
            <div className={`absolute right-0 top-0 bottom-0 w-0 ${serverStatus === 'online' ? 'bg-green-500/20' : 'bg-red-500/20'} transition-all duration-300 group-hover:w-full ${serverStatus === 'online' ? 'group-hover:bg-green-500/10' : 'group-hover:bg-red-500/10'}`}></div>
            <p className="text-sm text-text-secondary font-medium relative z-10">Statut</p>
            <p className={`text-3xl font-bold text-text-primary mt-1 relative z-10 transition-all duration-300 ${serverStatus === 'online' ? 'group-hover:text-green-600 group-hover:text-green-400' : 'group-hover:text-red-600 group-hover:text-red-400'}`}>
            {serverStatus === 'online' ? 'En ligne' : 'Arrêté'}
            </p>
            <div className="absolute right-4 top-4 text-2xl transition-all duration-300 group-hover:scale-125 group-hover:rotate-12">{serverStatus === 'online' ? '🟢' : '🔴'}</div>
          </div>
        {/* Uptime */}
        <div className="group bg-card-bg rounded-lg shadow-lg p-4 relative overflow-hidden transition-all duration-300 hover:shadow-2xl hover:scale-105 hover:-translate-y-1 cursor-pointer">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-purple-500 transition-all duration-300 group-hover:w-2 group-hover:bg-purple-400"></div>
            <div className="absolute right-0 top-0 bottom-0 w-0 bg-purple-500/20 transition-all duration-300 group-hover:w-full group-hover:bg-purple-500/10"></div>
            <p className="text-sm text-text-secondary font-medium relative z-10">Uptime</p>
            <p className="text-3xl font-bold text-text-primary mt-1 relative z-10 transition-all duration-300 group-hover:text-purple-600 group-hover:text-purple-400">
            {metricsData?.uptime
              ? formatUptime(metricsData.uptime * 1000)
              : '-'}
            </p>
            <div className="absolute right-4 top-4 text-2xl transition-all duration-300 group-hover:scale-125 group-hover:rotate-12">⚡</div>
          </div>
        {/* Version */}
        <div className="group bg-card-bg rounded-lg shadow-lg p-4 relative overflow-hidden transition-all duration-300 hover:shadow-2xl hover:scale-105 hover:-translate-y-1 cursor-pointer">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-orange-500 transition-all duration-300 group-hover:w-2 group-hover:bg-orange-400"></div>
            <div className="absolute right-0 top-0 bottom-0 w-0 bg-orange-500/20 transition-all duration-300 group-hover:w-full group-hover:bg-orange-500/10"></div>
            <p className="text-sm text-text-secondary font-medium relative z-10">Version</p>
            <p className="text-3xl font-bold text-text-primary mt-1 relative z-10 transition-all duration-300 group-hover:text-orange-600 group-hover:text-orange-400">
            {serverInfo?.version || '-'}
            </p>
            <div className="absolute right-4 top-4 text-2xl transition-all duration-300 group-hover:scale-125 group-hover:rotate-12">📦</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Joueurs */}
          <div className="bg-card-bg rounded-lg shadow-lg p-6 border border-border-default transition-all duration-200">
            <h2 className="text-xl font-bold text-text-primary mb-4 flex items-center">
              <span className="mr-2">👥</span> Joueurs Connectés
            </h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {players.length === 0 ? (
                <p className="text-center text-text-muted py-8">Aucun joueur connecté</p>
              ) : (
                players.map((player, idx) => {
                  const name = player.name || player.playerName || 'Joueur inconnu';
                  const steamId = player.userId || player.playerId || 'N/A';
                  return (
                    <div key={idx} className="bg-card-bg/50 rounded-lg p-3 border border-border-default">
                      <div className="flex justify-between items-center mb-2">
                        <div>
                          <p className="font-semibold text-text-primary">{name}</p>
                          <p className="text-xs text-text-muted">SteamID: {steamId}</p>
                        </div>
                      </div>
                      <div className="flex space-x-2">
                        <button
                          onClick={() => kickPlayer(steamId, name)}
                          className="flex-1 bg-yellow-500 hover:bg-yellow-600 bg-yellow-600 hover:bg-yellow-700 text-white px-2 py-1 rounded-lg text-xs font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
                        >
                          🦵 Kick
                        </button>
                        <button
                          onClick={() => banPlayer(steamId, name)}
                          className="flex-1 bg-red-500 hover:bg-red-600 bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded-lg text-xs font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
                        >
                          🚫 Ban
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Infos serveur */}
          <div className="bg-card-bg rounded-lg shadow-lg p-6 border border-border-default transition-all duration-200">
            <h2 className="text-xl font-bold text-text-primary mb-4 flex items-center">
              <span className="mr-2">📊</span> Informations Serveur
            </h2>
            <div className="space-y-3">
              {serverInfo?.servername && (
                <div className="flex justify-between py-2 border-b border-border-default">
                  <span className="text-sm text-text-secondary">Nom</span>
                  <span className="font-semibold text-text-primary">{serverInfo.servername}</span>
                </div>
              )}
              {serverInfo?.description && (
                <div className="flex justify-between py-2 border-b border-border-default">
                  <span className="text-sm text-text-secondary">Description</span>
                  <span className="font-semibold text-text-primary">{serverInfo.description}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Console Admin */}
        <div className="bg-card-bg rounded-lg shadow-lg p-6 mb-6 border border-border-default transition-all duration-200">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-text-primary flex items-center">
              <span className="mr-2">💻</span> Console Admin
            </h2>
            {/* Sélecteur de couleur */}
            <div className="flex items-center space-x-2 bg-card-bg/50 rounded-lg px-3 py-2 border border-border-default">
              <span className="text-xs text-text-secondary font-medium">Couleur:</span>
              <select
                value={consoleTextColor}
                onChange={(e) => setConsoleTextColor(e.target.value as typeof consoleTextColor)}
                className="text-xs bg-card-bg border border-border-default rounded px-2 py-1 outline-none text-text-primary cursor-pointer font-medium"
              >
                <option value="white" className="text-text-primary">⚪ Blanc</option>
                <option value="green" className="text-text-primary">🟢 Vert</option>
                <option value="red" className="text-text-primary">🔴 Rouge</option>
                <option value="yellow" className="text-text-primary">🟡 Jaune</option>
                <option value="blue" className="text-text-primary">🔵 Bleu</option>
                <option value="cyan" className="text-text-primary">🔷 Cyan</option>
                <option value="magenta" className="text-text-primary">🟣 Magenta</option>
              </select>
            </div>
          </div>
          <div className="space-y-4">
            <div 
              ref={consoleContainerRef}
              onScroll={handleConsoleScroll}
              className="bg-black rounded-lg p-4 font-mono text-sm h-64 overflow-y-auto border border-gray-800"
              style={{ 
                scrollbarWidth: 'thin',
                color: getBaseColor(consoleTextColor)
              }}
            >
              {consoleOutput.length === 0 ? (
                <div className="text-gray-500">Console prête. Tapez vos commandes ci-dessous.</div>
              ) : (
                consoleOutput.map((line: string, idx: number) => {
                  // Garder les couleurs pour les erreurs et warnings
                  const isError = line.includes('✗');
                  const isWarning = line.includes('⚠️');
                  return (
                    <div 
                      key={idx} 
                      className={isError ? 'text-red-400' : isWarning ? 'text-yellow-400' : ''}
                      style={!isError && !isWarning ? { color: getBaseColor(consoleTextColor) } : undefined}
                    >
                      {line}
                    </div>
                  );
                })
              )}
            </div>
            <div className="flex space-x-2">
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && sendCommand()}
                placeholder="Entrez une commande admin (ex: Broadcast Hello, Shutdown 60, Save, etc.)"
                className="flex-1 px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
              />
              <button
                onClick={sendCommand}
                className="bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white px-6 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Envoyer
              </button>
              <button
                onClick={() => setCommandInput('')}
                className="bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Effacer
              </button>
            </div>

            {/* Commandes utiles */}
            <div className="mt-4 pt-4 border-t border-border-default">
              <h3 className="text-sm font-semibold text-text-secondary mb-2">Commandes utiles:</h3>
              <ul className="space-y-1 text-xs text-text-secondary font-mono">
                <li>• <span className="text-purple-500 text-purple-400">Broadcast [message]</span> - Envoyer un message à tous les joueurs</li>
                <li>• <span className="text-purple-500 text-purple-400">Shutdown [secondes] [message]</span> - Arrêter le serveur</li>
                <li>• <span className="text-purple-500 text-purple-400">Save</span> - Sauvegarder le monde</li>
                <li>• <span className="text-purple-500 text-purple-400">KickPlayer [steamid]</span> - Expulser un joueur</li>
                <li>• <span className="text-purple-500 text-purple-400">BanPlayer [steamid]</span> - Bannir un joueur</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Actions Rapides */}
        <div className="bg-card-bg rounded-lg shadow-lg p-6 mb-6 border border-border-default transition-all duration-200">
          <h2 className="text-xl font-bold text-text-primary mb-4 flex items-center">
            <span className="mr-2">⚡</span> Actions Rapides
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <button
              onClick={handleSave}
              className="bg-green-500/20 hover:bg-green-500/30 bg-green-600/20 hover:bg-green-600/30 backdrop-blur-sm border border-green-400/30 border-green-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 flex items-center justify-center space-x-2"
            >
              <span>💾</span>
              <span>Sauvegarder</span>
            </button>
            <button
              onClick={handleBroadcast}
              className="bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 flex items-center justify-center space-x-2"
            >
              <span>📢</span>
              <span>Broadcast</span>
            </button>
            <button
              onClick={handleUnban}
              className="bg-orange-500/20 hover:bg-orange-500/30 bg-orange-600/20 hover:bg-orange-600/30 backdrop-blur-sm border border-orange-400/30 border-orange-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 flex items-center justify-center space-x-2"
            >
              <span>🔓</span>
              <span>Débannir</span>
            </button>
            <button
              onClick={handleShutdown}
              className="bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 flex items-center justify-center space-x-2"
            >
              <span>⏹</span>
              <span>Arrêter Serveur</span>
            </button>
            <button
              onClick={handleRefreshAll}
              className="bg-purple-500/20 hover:bg-purple-500/30 bg-purple-600/20 hover:bg-purple-600/30 backdrop-blur-sm border border-purple-400/30 border-purple-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 flex items-center justify-center space-x-2"
            >
              <span>🔄</span>
              <span>Actualiser Tout</span>
            </button>
          </div>
        </div>

        {/* Diagnostic API */}
        <div className="bg-card-bg rounded-lg shadow-lg p-6 border border-border-default transition-all duration-200">
          <h2 className="text-xl font-bold text-text-primary mb-4 flex items-center">
            <span className="mr-2">🔧</span> Diagnostic API
          </h2>
          <p className="text-sm text-text-secondary mb-4">
            Cliquez sur "Tester la Connexion" pour diagnostiquer les problèmes de connexion à l'API REST Palworld.
          </p>
          <button
            onClick={testApiConnection}
            className="bg-yellow-500 hover:bg-yellow-600 bg-yellow-600 hover:bg-yellow-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2"
          >
            <span>✔</span>
            <span>Tester la Connexion</span>
          </button>
          {apiTestResult && (
            <div className={`mt-4 p-3 rounded-lg ${apiTestResult.success ? 'bg-green-100 bg-green-900/30 text-green-800 text-green-300' : 'bg-red-100 bg-red-900/30 text-red-800 text-red-300'}`}>
              {apiTestResult.message}
            </div>
          )}
        </div>
      </main>

      {/* Modal Broadcast */}
      <Modal
        isOpen={showBroadcastModal}
        onClose={() => {
          setShowBroadcastModal(false);
          setBroadcastMessage('');
        }}
        title="📢 Diffuser un message"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Entrez le message à diffuser:
            </label>
            <input
              type="text"
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && confirmBroadcast()}
              placeholder="Ex: Maintenance dans 5 minutes"
              className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-purple-500 bg-holden-darker/50 text-white transition-all duration-200"
              autoFocus
            />
          </div>
          <div className="flex space-x-3 pt-2">
            <button
              onClick={confirmBroadcast}
              disabled={!broadcastMessage.trim()}
              className="flex-1 bg-purple-500 hover:bg-purple-600 disabled:bg-gray-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Envoyer
            </button>
            <button
              onClick={() => {
                setShowBroadcastModal(false);
                setBroadcastMessage('');
              }}
              className="flex-1 bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Annuler
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Unban */}
      <Modal
        isOpen={showUnbanModal}
        onClose={() => {
          setShowUnbanModal(false);
          setUnbanSteamId('');
        }}
        title="🔓 Débannir un joueur"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Entrez le SteamID à débannir:
            </label>
            <input
              type="text"
              value={unbanSteamId}
              onChange={(e) => setUnbanSteamId(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && confirmUnban()}
              placeholder="Ex: 76561198012345678"
              className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-orange-500 bg-holden-darker/50 text-white transition-all duration-200"
              autoFocus
            />
          </div>
          <div className="flex space-x-3 pt-2">
            <button
              onClick={confirmUnban}
              disabled={!unbanSteamId.trim()}
              className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-gray-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Débannir
            </button>
            <button
              onClick={() => {
                setShowUnbanModal(false);
                setUnbanSteamId('');
              }}
              className="flex-1 bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Annuler
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Shutdown */}
      <Modal
        isOpen={showShutdownModal}
        onClose={() => setShowShutdownModal(false)}
        title="⏹ Arrêter le serveur"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Nombre de secondes avant l'arrêt (0 pour arrêt immédiat):
            </label>
            <input
              type="number"
              value={shutdownSeconds}
              onChange={(e) => setShutdownSeconds(e.target.value)}
              placeholder="60"
              min="0"
              className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-red-500 bg-holden-darker/50 text-white transition-all duration-200"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Message (optionnel):
            </label>
            <input
              type="text"
              value={shutdownMessage}
              onChange={(e) => setShutdownMessage(e.target.value)}
              placeholder="Le serveur va s'arrêter"
              className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-red-500 bg-holden-darker/50 text-white transition-all duration-200"
            />
          </div>
          <div className="flex space-x-3 pt-2">
            <button
              onClick={confirmShutdown}
              className="flex-1 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Confirmer l'arrêt
            </button>
            <button
              onClick={() => setShowShutdownModal(false)}
              className="flex-1 bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Annuler
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
