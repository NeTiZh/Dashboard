import { Link } from 'react-router-dom';
import { useState, useEffect, useRef, useMemo } from 'react';
import Convert from 'ansi-to-html';
import { ANSI_COLORS_DARK_THEME } from '../constants/ansiColors';
import { io } from 'socket.io-client';
import { GameServer } from '../types';
import { formatUptime } from '../utils/formatUptime';
import { hasPermission } from '../utils/rolePermissions';
import { User } from '../contexts/AuthContext';
import api from '../services/api';
import Modal from './Modal';
import { SOCKET_URL } from '../config/api';

interface ServiceCardProps {
  server: GameServer;
  user: User | null;
  cpuCount?: number;
  onServerAction: (serverId: string, action: 'start' | 'stop' | 'restart') => void;
  onOpenRebootModal: (server: GameServer) => void;
}

interface MetricHistory {
  cpu: number[];
  ram: number[];
}

// Fonction pour créer une courbe de Bézier lisse (Catmull-Rom spline)
function createSmoothPath(data: number[], width: number, height: number, maxValue?: number): string {
  if (data.length < 2) return '';

  const max = maxValue ?? Math.max(...data, 1);
  
  // Convertir les données en points (x, y)
  const points = data.map((value, index) => ({
    x: (index / (data.length - 1)) * width,
    y: height - (value / max) * height
  }));

  if (points.length === 2) {
    // Si seulement 2 points, ligne droite
    return `M ${points[0].x},${points[0].y} L ${points[1].x},${points[1].y}`;
  }

  // Créer une courbe de Bézier cubique lisse
  let path = `M ${points[0].x},${points[0].y}`;
  
  for (let i = 0; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];
    
    // Points de contrôle pour la courbe de Bézier
    const prev = points[i - 1] || current;
    const afterNext = points[i + 2] || next;
    
    // Tension de la courbe (0.3 = courbe douce, 0.5 = courbe moyenne)
    const tension = 0.3;
    
    // Calculer les points de contrôle
    const cp1x = current.x + (next.x - prev.x) * tension;
    const cp1y = current.y + (next.y - prev.y) * tension;
    const cp2x = next.x - (afterNext.x - current.x) * tension;
    const cp2y = next.y - (afterNext.y - current.y) * tension;
    
    // Courbe de Bézier cubique
    path += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${next.x},${next.y}`;
  }
  
  return path;
}

// Graphique diagnostic avec graduations Y dynamiques (CPU: cpuCount, RAM: totalRamGB)
function DiagnosticChart({ data, color, maxValue, totalRamGB, chartHeight = 80 }: { data: number[], color: string, maxValue: number, totalRamGB?: number, chartHeight?: number }) {
  if (data.length < 2) return null;

  const isRamMode = totalRamGB != null && totalRamGB > 0;
  const scaleMax = isRamMode ? 100 : maxValue;
  const numSegments = 4;
  const step = scaleMax / numSegments;
  const ticks = Array.from({ length: numSegments + 1 }, (_, i) => Math.round((scaleMax - i * step) * 100) / 100);

  const smoothPath = createSmoothPath(data, 500, chartHeight, scaleMax);
  const areaPath = `${smoothPath} L 500,${chartHeight} L 0,${chartHeight} Z`;

  const formatLabel = (t: number) => isRamMode ? `${((t / 100) * totalRamGB).toFixed(2)} GB` : String(Math.round(t));

  return (
    <div className="flex gap-3 w-full min-w-0">
      <div className="flex flex-col justify-between shrink-0 py-0.5 w-9">
        {ticks.map((t, i) => (
          <span key={`${t}-${i}`} className="text-[10px] text-gray-500/70 text-text-muted tabular-nums leading-none">{formatLabel(t)}</span>
        ))}
      </div>
      <div className="flex-1 min-w-0 relative">
        <svg width="100%" height={chartHeight} viewBox={`0 0 500 ${chartHeight}`} preserveAspectRatio="none" className="overflow-visible">
          {ticks.filter((t) => t > 0 && t < scaleMax).map((t, i) => (
            <line key={`grid-${t}-${i}`} x1={0} y1={chartHeight - (t / scaleMax) * chartHeight} x2={500} y2={chartHeight - (t / scaleMax) * chartHeight} stroke="#334155" strokeWidth="0.5" strokeDasharray="2,2" opacity={0.6} />
          ))}
          <path d={areaPath} fill={color} fillOpacity="0.15" className="transition-all duration-500" />
          <path d={smoothPath} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="transition-all duration-500" />
        </svg>
      </div>
    </div>
  );
}

// Graphique historique 24h (Area Chart) - responsive
function HistoryAreaChart({ data, color, maxValue, totalRamGB, chartHeight = 80 }: { data: { timestamp: number; value: number }[]; color: string; maxValue: number; totalRamGB?: number; chartHeight?: number }) {
  if (data.length < 2) return null;

  const isRamMode = totalRamGB != null && totalRamGB > 0;
  const scaleMax = isRamMode ? 100 : maxValue;
  const numSegments = 4;
  const step = scaleMax / numSegments;
  const ticks = Array.from({ length: numSegments + 1 }, (_, i) => Math.round((scaleMax - i * step) * 100) / 100);
  const formatLabel = (t: number) => isRamMode ? `${((t / 100) * totalRamGB).toFixed(2)} GB` : String(Math.round(t));

  const values = data.map((d) => d.value);
  const smoothPath = createSmoothPath(values, 500, chartHeight, scaleMax);
  const areaPath = `${smoothPath} L 500,${chartHeight} L 0,${chartHeight} Z`;

  return (
    <div className="flex gap-3 w-full min-w-0">
      <div className="flex flex-col justify-between shrink-0 py-0.5 w-9">
        {ticks.map((t, i) => (
          <span key={`h-${t}-${i}`} className="text-[10px] text-gray-500/70 text-text-muted tabular-nums leading-none">{formatLabel(t)}</span>
        ))}
      </div>
      <div className="flex-1 min-w-0 relative overflow-hidden">
        <svg width="100%" height={chartHeight} viewBox={`0 0 500 ${chartHeight}`} preserveAspectRatio="none" className="overflow-visible min-w-0">
          {ticks.filter((t) => t > 0 && t < scaleMax).map((t, i) => (
            <line key={`hgrid-${t}-${i}`} x1={0} y1={chartHeight - (t / scaleMax) * chartHeight} x2={500} y2={chartHeight - (t / scaleMax) * chartHeight} stroke="#334155" strokeWidth="0.5" strokeDasharray="2,2" opacity={0.6} />
          ))}
          <path d={areaPath} fill={color} fillOpacity="0.2" className="transition-all duration-500" />
          <path d={smoothPath} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="transition-all duration-500" />
        </svg>
      </div>
    </div>
  );
}

export default function ServiceCard({ server, user, cpuCount = 1, onServerAction, onOpenRebootModal }: ServiceCardProps) {
  const isOnline = server.status === 'online' || server.status === 'launching';
  const isStarting = server.status === 'starting';
  const canUseStartStop = user?.role && (hasPermission(user.role, 'server', 'start') || hasPermission(user.role, 'server', 'stop') || hasPermission(user.role, 'server', 'restart')) && (
    server.maintenanceMode ? hasPermission(user.role, 'server', 'maintenance') : true
  );
  const maxCpu = cpuCount * 100;
  const cpuDisplay = server.cpu != null ? Math.min((server.cpu / maxCpu) * 100, 100) : 0;
  
  // State pour l'historique des métriques (20 dernières valeurs)
  const [history, setHistory] = useState<MetricHistory>({
    cpu: [],
    ram: []
  });
  
  // State pour le modal de diagnostic
  const [showDiagnosticModal, setShowDiagnosticModal] = useState(false);
  // State pour le modal de logs
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [logsContent, setLogsContent] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsTextColor, setLogsTextColor] = useState<'green' | 'white' | 'red' | 'yellow' | 'blue' | 'cyan' | 'magenta'>('white');
  const [logsSearch, setLogsSearch] = useState('');
  const [logsRefreshTrigger, setLogsRefreshTrigger] = useState(0);
  
  // Ref pour éviter les doublons lors du premier render
  const isInitialized = useRef(false);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);

  const canViewLogs = user?.role && (hasPermission(user.role, 'logs', 'view') || hasPermission(user.role, 'server', 'manage'));
  const canViewMetricsHistory = user?.role && (hasPermission(user.role, 'dashboard', 'view_metrics') || hasPermission(user.role, 'server', 'manage'));

  const [metricsHistoryData, setMetricsHistoryData] = useState<{ timestamp: number; cpuUsage: number; ramUsage: number }[]>([]);
  const [metricsHistoryLoading, setMetricsHistoryLoading] = useState(false);

  // Couleurs pour la console logs (comme SSH VPS)
  const getLogsBaseColor = (color: typeof logsTextColor): string => {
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

  // Nettoie les codes ANSI de contrôle (garde les couleurs pour ansi-to-html)
  const cleanAnsiControlCodes = (text: string): string => {
    return text
      .replace(/\x1b\[\?2004[hl]/g, '')
      .replace(/\x1b\[\?20041/g, '')
      .replace(/\x1b\[[0-9;]*[HJfABCDEFGIKST]/g, '');
  };

  const logsAnsiConverter = useMemo(() => {
    return new Convert({
      fg: getLogsBaseColor(logsTextColor),
      bg: '#000000',
      newline: false,
      escapeXML: true,
      stream: false,
      colors: ANSI_COLORS_DARK_THEME
    });
  }, [logsTextColor]);

  const openLogsModal = () => {
    setShowLogsModal(true);
    setLogsContent('');
    setLogsLoading(true);
  };

  const closeLogsModal = () => {
    const socket = socketRef.current;
    if (socket) {
      socket.emit('unsubscribe-entity-logs');
      socket.disconnect();
      socketRef.current = null;
    }
    setShowLogsModal(false);
  };

  // Socket + logs temps réel (comme pm2 logs)
  useEffect(() => {
    if (!showLogsModal || !canViewLogs) return;
    const socket = io(SOCKET_URL, { withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('subscribe-entity-logs', { entityId: server.id, userId: user?.id });
    });

    socket.on('entity-log-line', (data: { type: string; line: string; timestamp: string }) => {
      setLogsContent((prev) => (prev ? prev + '\n' + data.line : data.line));
      setLogsLoading(false);
    });

    socket.on('entity-logs-subscribed', () => {
      setLogsLoading(false);
    });

    socket.on('entity-log-error', (data: { message: string }) => {
      setLogsContent((prev) => (prev ? prev + '\n' : '') + `Erreur: ${data.message}`);
      setLogsLoading(false);
    });

    return () => {
      socket.emit('unsubscribe-entity-logs');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [showLogsModal, canViewLogs, server.id, user?.id, logsRefreshTrigger]);

  // Auto-scroll vers le bas à chaque nouvelle ligne
  useEffect(() => {
    if (showLogsModal && logsContent) {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [showLogsModal, logsContent]);

  const loadMetricsHistory = async () => {
    if (!canViewMetricsHistory) return;
    setMetricsHistoryLoading(true);
    try {
      const res = await api.get(`/api/game-servers/${server.id}/metrics/history`);
      setMetricsHistoryData(res.data?.data ?? []);
    } catch {
      setMetricsHistoryData([]);
    } finally {
      setMetricsHistoryLoading(false);
    }
  };

  // Charger l'historique des métriques à l'ouverture du diagnostic
  useEffect(() => {
    if (showDiagnosticModal && canViewMetricsHistory) {
      loadMetricsHistory();
    }
  }, [showDiagnosticModal, canViewMetricsHistory, server.id]);

  // Mettre à jour l'historique à chaque changement des métriques du serveur
  useEffect(() => {
    if (!isInitialized.current) {
      isInitialized.current = true;
      return;
    }

    setHistory(prev => {
      const ramPercentage = (server.memory / server.maxRam) * 100;
      
      return {
        cpu: [...prev.cpu, server.cpu].slice(-20),  // Garder les 20 dernières valeurs
        ram: [...prev.ram, ramPercentage].slice(-20)
      };
    });
  }, [server.cpu, server.memory, server.maxRam]);

  // Détection d'alerte (CPU ou RAM > 90%)
  const ramPercentage = (server.memory / server.maxRam) * 100;
  const isHighCPU = cpuDisplay > 90;
  const isHighRAM = ramPercentage > 90;
  const isAlert = isHighCPU || isHighRAM;

  // Classes dynamiques pour la carte en alerte
  const cardClasses = `bg-[#151921] border rounded-xl p-5 shadow-2xl shadow-black/50 transition-all duration-300 ${
    isAlert 
      ? 'border-red-500 animate-pulse bg-red-500/5' 
      : 'border-[#2D333B] hover:border-blue-500/50'
  }`;

  // Fonction de nettoyage SSH
  // Fonction pour obtenir l'icône selon le type de serveur
  const getServerIcon = () => {
    switch (server.type) {
      case 'sbox':
        // Icône Cube géométrique minimaliste (S&box)
        return (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-cyan-400">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
            <line x1="12" y1="22.08" x2="12" y2="12"/>
          </svg>
        );
      case 'teamspeak':
        // Icône Casque audio (TeamSpeak)
        return (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-400">
            <path d="M3 18v-6a9 9 0 0 1 18 0v6"/>
            <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>
          </svg>
        );
      case 'palworld':
        // Icône Manette de jeu (Palworld)
        return (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-purple-400">
            <path d="M6 11h4"/>
            <path d="M8 9v4"/>
            <circle cx="17" cy="11" r="1"/>
            <circle cx="15" cy="13" r="1"/>
            <rect x="2" y="6" width="20" height="12" rx="4"/>
          </svg>
        );
      case 'project-zomboid':
        // Icône Zombie (Project Zomboid)
        return (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-400">
            <circle cx="12" cy="8" r="5"/>
            <path d="M20 21a8 8 0 0 0-16 0"/>
            <path d="M12 13v8"/>
          </svg>
        );
      default:
        // Icône Serveur générique
        return (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400">
            <rect x="2" y="2" width="20" height="8" rx="2" ry="2"/>
            <rect x="2" y="14" width="20" height="8" rx="2" ry="2"/>
            <line x1="6" y1="6" x2="6.01" y2="6"/>
            <line x1="6" y1="18" x2="6.01" y2="18"/>
          </svg>
        );
    }
  };

  const handleCleanup = async () => {
    // Créer un modal personnalisé au lieu d'utiliser window.confirm
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm';
    modal.innerHTML = `
      <div class="bg-[#151921] border border-[#2D333B] rounded-xl p-6 max-w-md w-full mx-4 shadow-2xl shadow-black/50">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-12 h-12 rounded-full bg-orange-500/10 border border-orange-500/40 flex items-center justify-center">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-orange-500">
              <path d="M9.06 10.94l10.06-10.06a1.5 1.5 0 0 1 2.12 2.12l-10.06 10.06"/>
              <path d="M4 21v-6.172a2 2 0 0 1 .586-1.414l9.58-9.58"/>
              <path d="M2 22l4-4"/>
            </svg>
          </div>
          <div>
            <h3 class="text-lg font-bold text-white">Nettoyage des logs</h3>
            <p class="text-sm text-gray-400">Confirmation requise</p>
          </div>
        </div>
        <p class="text-gray-300 mb-6">
          Voulez-vous vraiment nettoyer les logs du serveur <span class="font-bold text-orange-400">${server.name}</span> ?
        </p>
        <div class="flex gap-3 justify-end">
          <button id="cancel-cleanup" class="px-4 py-2 rounded-lg bg-[#2D333B] text-white hover:bg-[#3D434B] transition-all duration-200 font-semibold">
            Annuler
          </button>
          <button id="confirm-cleanup" class="px-4 py-2 rounded-lg bg-orange-600 text-white hover:bg-orange-500 transition-all duration-200 font-semibold shadow-lg shadow-orange-900/20">
            Nettoyer
          </button>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);

    return new Promise<boolean>((resolve) => {
      const confirmBtn = modal.querySelector('#confirm-cleanup');
      const cancelBtn = modal.querySelector('#cancel-cleanup');
      
      const cleanup = (confirmed: boolean) => {
        modal.remove();
        resolve(confirmed);
      };
      
      confirmBtn?.addEventListener('click', () => cleanup(true));
      cancelBtn?.addEventListener('click', () => cleanup(false));
      modal.addEventListener('click', (e) => {
        if (e.target === modal) cleanup(false);
      });
    }).then(async (confirmed) => {
      if (!confirmed) return;

      try {
        const response = await api.post(`/api/game-servers/${server.id}/cleanup`);
        if (response.data.success) {
          // Toast de succès stylisé
          const toast = document.createElement('div');
          toast.className = 'fixed top-4 right-4 z-50 bg-green-600 text-white px-6 py-3 rounded-lg shadow-2xl shadow-green-900/50 flex items-center gap-3 animate-slide-in';
          toast.innerHTML = `
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
            <span class="font-semibold">Nettoyage effectué avec succès sur ${server.name}</span>
          `;
          document.body.appendChild(toast);
          setTimeout(() => toast.remove(), 4000);
        } else {
          // Toast d'erreur
          const toast = document.createElement('div');
          toast.className = 'fixed top-4 right-4 z-50 bg-red-600 text-white px-6 py-3 rounded-lg shadow-2xl shadow-red-900/50 flex items-center gap-3';
          toast.innerHTML = `
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="15" y1="9" x2="9" y2="15"/>
              <line x1="9" y1="9" x2="15" y2="15"/>
            </svg>
            <span class="font-semibold">Erreur: ${response.data.error}</span>
          `;
          document.body.appendChild(toast);
          setTimeout(() => toast.remove(), 4000);
        }
      } catch (error: any) {
        console.error('Erreur nettoyage:', error);
        const toast = document.createElement('div');
        toast.className = 'fixed top-4 right-4 z-50 bg-red-600 text-white px-6 py-3 rounded-lg shadow-2xl shadow-red-900/50 flex items-center gap-3';
        toast.innerHTML = `
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"/>
            <line x1="15" y1="9" x2="9" y2="15"/>
            <line x1="9" y1="9" x2="15" y2="15"/>
          </svg>
          <span class="font-semibold">Erreur lors du nettoyage: ${error.message}</span>
        `;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
      }
    });
  };

  return (
    <>
    <div className={cardClasses}>
      {/* Header - Icône, Nom, Bouton Nettoyage & LED */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          {/* Icône du type de serveur */}
          {getServerIcon()}
          <div>
            <h3 className="text-xl font-bold text-white">{server.name}</h3>
            <div className="flex flex-wrap items-center gap-1 mt-1">
              {server.maintenanceMode && (
                <span className="text-xs text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
                  </svg>
                  Maintenance
                </span>
              )}
              {server.autoReboot && server.rebootTime && (
                <span className="text-xs text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <polyline points="12 6 12 12 16 14"/>
                  </svg>
                  Reboot auto à {server.rebootTime}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Bouton Nettoyage (Balai) - Permission 'manage' */}
          {user && user.role && (hasPermission(user.role, 'server', 'manage') || hasPermission(user.role, 'server', 'configure')) && (
            <button
              onClick={handleCleanup}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-orange-500/10 border border-orange-500/40 text-orange-500 hover:bg-orange-500 hover:text-white transition-all duration-300"
              title="Nettoyer les logs"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {/* Icône Balai/Broom */}
                <path d="M9.06 10.94l10.06-10.06a1.5 1.5 0 0 1 2.12 2.12l-10.06 10.06"/>
                <path d="M4 21v-6.172a2 2 0 0 1 .586-1.414l9.58-9.58"/>
                <path d="M2 22l4-4"/>
              </svg>
            </button>
          )}
          {/* LED : Vert=online, Orange=starting, Rouge=offline */}
          <div className={`w-3 h-3 rounded-full shrink-0 ${
            isOnline ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.8)] animate-pulse' :
            isStarting ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.6)] animate-pulse' :
            'bg-red-500/20 border border-red-500/50'
          }`}></div>
        </div>
      </div>

      {/* Stats - RAM/DISQUE - Style Épais (SANS Sparklines) */}
      <div className="space-y-4 mb-6">
        {/* CPU */}
        <div>
          <div className="flex justify-between mb-2">
            <span className="text-sm text-gray-400 font-semibold">CPU</span>
            <span className={`text-sm font-bold ${isHighCPU ? 'text-red-400 animate-pulse' : 'text-white'}`}>
              {(server.cpu ?? 0).toFixed(0)}% ({cpuDisplay.toFixed(1)}%)
            </span>
          </div>
          <div className="h-4 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B] relative">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${
                isHighCPU 
                  ? 'bg-gradient-to-r from-red-600 to-orange-600' 
                  : 'bg-gradient-to-r from-[#3B82F6] to-[#60A5FA]'
              }`}
              style={{ width: `${cpuDisplay}%` }}
            ></div>
            {cpuCount > 1 && Array.from({ length: cpuCount - 1 }).map((_, i) => (
              <div key={i} className="absolute top-0 bottom-0 w-px bg-slate-700/80 pointer-events-none" style={{ left: `${((i + 1) / cpuCount) * 100}%` }} />
            ))}
          </div>
        </div>

        {/* RAM */}
        <div>
          <div className="flex justify-between mb-2">
            <span className="text-sm text-gray-400 font-semibold">RAM</span>
            <span className={`text-sm font-bold ${isHighRAM ? 'text-red-400 animate-pulse' : 'text-white'}`}>
              {server.memory > 1024 ? `${(server.memory / 1024).toFixed(2)} GB` : `${server.memory} MB`} / {server.maxRam > 1024 ? `${(server.maxRam / 1024).toFixed(2)} GB` : `${server.maxRam} MB`}
            </span>
          </div>
          <div className="h-4 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B]">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${
                isHighRAM 
                  ? 'bg-gradient-to-r from-red-600 to-orange-600' 
                  : 'bg-gradient-to-r from-[#A855F7] to-[#7C3AED]'
              }`}
              style={{ width: `${Math.min(ramPercentage, 100)}%` }}
            ></div>
          </div>
        </div>

        {/* DISQUE */}
        <div>
          <div className="flex justify-between mb-2">
            <span className="text-sm text-gray-400 font-semibold">DISQUE</span>
            <span className="text-sm text-white font-bold">
              {(server.diskUsed / 1024).toFixed(2)} / {(server.diskTotal / 1024).toFixed(2)} GB
            </span>
          </div>
          <div className="h-4 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B]">
            <div 
              className="h-full bg-gradient-to-r from-[#F59E0B] to-[#D97706] rounded-full transition-all duration-500"
              style={{ width: `${Math.min((server.diskUsed / server.diskTotal) * 100, 100)}%` }}
            ></div>
          </div>
        </div>
      </div>

      {/* Infos supplémentaires */}
      <div className="flex justify-between text-xs text-gray-500 mb-4 pb-4 border-b border-[#2D333B]">
        <span>⏱ {isOnline ? formatUptime(server.uptime) : 'Arrêté'}</span>
        <span>🔄 {server.restarts} redémarrages</span>
      </div>

      {/* Boutons d'Action - Petits ronds avec icônes */}
      <div className="flex justify-between items-center">
        {/* Liens de gestion à gauche si disponibles */}
        {user && user.role && (hasPermission(user.role, 'server', 'manage') || hasPermission(user.role, 'server', 'configure')) && (
          <div className="flex gap-3 items-center">
            {server.type === 'palworld' && (
              <Link
                to="/palworld"
                className="text-xs text-purple-400 hover:text-purple-300 font-semibold transition-colors"
              >
                🎮 Gérer
              </Link>
            )}
            {server.type === 'project-zomboid' && (
              <Link
                to="/project-zomboid"
                className="text-xs text-purple-400 hover:text-purple-300 font-semibold transition-colors"
              >
                🧟 Gérer
              </Link>
            )}
            {server.type === 'sbox' && (
              <span className="text-xs text-cyan-400 font-semibold flex items-center gap-1">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                  {/* Icône Cube pour S&box */}
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                  <line x1="12" y1="22.08" x2="12" y2="12"/>
                </svg>
                S&box
              </span>
            )}
            {server.type === 'teamspeak' && (
              <span className="text-xs text-blue-400 font-semibold flex items-center gap-1">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                  {/* Icône Microphone pour TeamSpeak */}
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                  <line x1="12" y1="19" x2="12" y2="23"/>
                  <line x1="8" y1="23" x2="16" y2="23"/>
                </svg>
                TeamSpeak
              </span>
            )}
          </div>
        )}

        {/* Boutons ronds à droite */}
        <div className="flex flex-wrap gap-3 justify-end items-center">
          {/* Logs: logs:view ou server:manage */}
          {canViewLogs && (
            <button
              onClick={openLogsModal}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-cyan-500/10 border border-cyan-500/40 text-cyan-500 hover:bg-cyan-500 hover:text-white transition-all duration-300 shrink-0"
              title="Logs"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="16" y1="13" x2="8" y2="13"/>
                <line x1="16" y1="17" x2="8" y2="17"/>
                <polyline points="10 9 9 9 8 9"/>
              </svg>
            </button>
          )}
          {/* Diagnostic: server:manage */}
          {user && user.role && (hasPermission(user.role, 'server', 'manage') || hasPermission(user.role, 'server', 'configure')) && (
            <button
              onClick={() => setShowDiagnosticModal(true)}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-indigo-500/10 border border-indigo-500/40 text-indigo-500 hover:bg-indigo-500 hover:text-white transition-all duration-300 shrink-0"
              title="Diagnostic"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            </button>
          )}

          {/* Start/Stop/Restart: server:manage + server:maintenance si mode maintenance */}
          {canUseStartStop ? (
            isOnline || isStarting ? (
              <>
                <button 
                  onClick={() => onServerAction(server.id, 'restart')}
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-blue-500/10 border border-blue-500/40 text-blue-500 hover:bg-blue-500 hover:text-white transition-all duration-300 shrink-0"
                  title="Redémarrer"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                </button>
                <button 
                  onClick={() => onServerAction(server.id, 'stop')}
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-red-500/10 border border-red-500/40 text-red-500 hover:bg-red-500 hover:text-white transition-all duration-300 shrink-0"
                  title="Arrêter"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                    <rect x="6" y="6" width="12" height="12" rx="1"/>
                  </svg>
                </button>
              </>
            ) : (
              <button 
                onClick={() => onServerAction(server.id, 'start')}
                className="w-10 h-10 rounded-full flex items-center justify-center bg-green-500/10 border border-green-500/40 text-green-500 hover:bg-green-500 hover:text-white transition-all duration-300 shadow-[0_0_15px_rgba(34,197,94,0.2)] shrink-0"
                title="Démarrer"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M8 5v14l11-7z"/>
                </svg>
              </button>
            )
          ) : server.maintenanceMode && user?.role && (hasPermission(user.role, 'server', 'manage') || hasPermission(user.role, 'server', 'maintenance')) ? (
            <span className="text-xs text-amber-400/80 italic" title="Permission server:maintenance requise">Maintenance</span>
          ) : null}
          
          {/* Bouton Configurer */}
          {user && user.role && (hasPermission(user.role, 'server', 'manage') || hasPermission(user.role, 'server', 'configure')) && (
            <button
              onClick={() => onOpenRebootModal(server)}
              className="w-10 h-10 rounded-full flex items-center justify-center bg-purple-500/10 border border-purple-500/40 text-purple-500 hover:bg-purple-500 hover:text-white transition-all duration-300"
              title="Configurer"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>

    {/* Modal de Diagnostic */}
    {showDiagnosticModal && (
      <div 
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
        onClick={() => setShowDiagnosticModal(false)}
      >
        <div 
          className="bg-[#151921] border border-[#2D333B] rounded-xl p-4 sm:p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto shadow-2xl shadow-black/50"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-3">
              {getServerIcon()}
              <div>
                <h3 className="text-xl font-bold text-white">{server.name}</h3>
                <p className="text-sm text-gray-400">Diagnostic de performance</p>
              </div>
            </div>
            <button
              onClick={() => setShowDiagnosticModal(false)}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-gray-500/10 border border-gray-500/40 text-gray-500 hover:bg-gray-500 hover:text-white transition-all duration-300"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>

          {/* Graphiques CPU et RAM */}
          <div className="space-y-6">
            {/* CPU Chart */}
            <div className="bg-[#0B0E14] rounded-lg p-4 border border-[#2D333B]">
              <div className="flex justify-between mb-3">
                <span className="text-sm text-gray-400 font-semibold">CPU</span>
                <span className={`text-lg font-bold ${isHighCPU ? 'text-red-400 animate-pulse' : 'text-cyan-400'}`}>
                  {(server.cpu ?? 0).toFixed(0)}% ({cpuDisplay.toFixed(1)}%)
                </span>
              </div>
              {history.cpu.length > 1 ? (
                <DiagnosticChart 
                  data={history.cpu} 
                  color={isHighCPU ? '#ef4444' : '#06b6d4'} 
                  maxValue={cpuCount * 100}
                  chartHeight={80}
                />
              ) : (
                <p className="text-center text-gray-500 text-sm py-8">En attente de données...</p>
              )}
            </div>

            {/* RAM Chart */}
            <div className="bg-[#0B0E14] rounded-lg p-4 border border-[#2D333B]">
              <div className="flex justify-between mb-3">
                <span className="text-sm text-gray-400 font-semibold">RAM</span>
                <span className={`text-lg font-bold ${isHighRAM ? 'text-red-400 animate-pulse' : 'text-purple-400'}`}>
                  {ramPercentage.toFixed(1)}% ({server.memory > 1024 ? `${(server.memory / 1024).toFixed(2)} GB` : `${server.memory} MB`})
                </span>
              </div>
              {history.ram.length > 1 ? (
                <DiagnosticChart 
                  data={history.ram} 
                  color={isHighRAM ? '#ef4444' : '#a855f7'} 
                  maxValue={100}
                  totalRamGB={server.maxRam / 1024}
                  chartHeight={80}
                />
              ) : (
                <p className="text-center text-gray-500 text-sm py-8">En attente de données...</p>
              )}
            </div>

            {/* Historique 24h (si permission) */}
            {canViewMetricsHistory && (
              <div className="space-y-4 pt-2 border-t border-[#2D333B]">
                <h4 className="text-sm font-semibold text-gray-400">Historique 24h</h4>
                {metricsHistoryLoading ? (
                  <p className="text-center text-gray-500 text-sm py-6">Chargement de l&apos;historique...</p>
                ) : metricsHistoryData.length < 2 ? (
                  <p className="text-center text-gray-500 text-sm py-6">Pas assez de données (collecte toutes les 5 min)</p>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-[#0B0E14] rounded-lg p-4 border border-[#2D333B] min-w-0">
                      <span className="text-xs text-cyan-400 font-semibold block mb-2">CPU</span>
                      <HistoryAreaChart
                        data={metricsHistoryData.map((d) => ({ timestamp: d.timestamp, value: ((d.cpuUsage / (Math.max(cpuCount, 1) * 100)) * 100) }))}
                        color="#06b6d4"
                        maxValue={100}
                        chartHeight={70}
                      />
                    </div>
                    <div className="bg-[#0B0E14] rounded-lg p-4 border border-[#2D333B] min-w-0">
                      <span className="text-xs text-purple-400 font-semibold block mb-2">RAM</span>
                      <HistoryAreaChart
                        data={metricsHistoryData.map((d) => ({ timestamp: d.timestamp, value: d.ramUsage }))}
                        color="#a855f7"
                        maxValue={100}
                        totalRamGB={server.maxRam / 1024}
                        chartHeight={70}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="mt-6 flex justify-end">
            <button
              onClick={() => setShowDiagnosticModal(false)}
              className="px-4 py-2 rounded-lg bg-[#2D333B] text-white hover:bg-[#3D434B] transition-all duration-200 font-semibold"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Modal Logs */}
    {showLogsModal && (
      <Modal
        isOpen={showLogsModal}
        onClose={closeLogsModal}
        title={`Logs - ${server.name}`}
        size="large"
      >
        <div className="flex flex-col gap-3 min-w-0">
          {/* Barre d'outils : Couleur, Recherche, Rafraîchir - responsive */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            <div className="flex items-center gap-2 bg-card-bg/50 rounded-lg px-2 sm:px-3 py-2 border border-border-default min-w-0 flex-1 sm:flex-initial">
              <span className="text-xs text-text-secondary font-medium shrink-0">Couleur:</span>
              <select
                value={logsTextColor}
                onChange={(e) => setLogsTextColor(e.target.value as typeof logsTextColor)}
                className="text-xs bg-card-bg border border-border-default rounded px-2 py-1 outline-none text-text-primary cursor-pointer font-medium w-full sm:w-auto min-w-0"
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
            <div className="flex items-center gap-2 bg-card-bg/50 rounded-lg px-2 sm:px-3 py-2 border border-border-default min-w-0 flex-1 sm:flex-initial">
              <span className="text-xs text-text-secondary font-medium shrink-0">Recherche:</span>
              <input
                type="text"
                value={logsSearch}
                onChange={(e) => setLogsSearch(e.target.value)}
                placeholder="Filtrer les logs..."
                className="text-xs bg-card-bg border border-border-default rounded px-2 py-1 outline-none text-text-primary w-full sm:min-w-[140px] placeholder:text-text-muted"
              />
            </div>
            <button
              onClick={() => { setLogsContent(''); setLogsLoading(true); setLogsRefreshTrigger((k) => k + 1); }}
              disabled={logsLoading}
              className="px-3 sm:px-4 py-2 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/30 transition-all duration-200 font-semibold disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {logsLoading ? 'Connexion...' : 'Rafraîchir'}
            </button>
          </div>
          <div
            className="max-h-[50vh] sm:max-h-[60vh] min-w-0 overflow-x-auto overflow-y-auto rounded-lg bg-black border border-[#2D333B] p-3 sm:p-4 min-h-[200px] logs-ansi-container"
            style={{
              scrollbarWidth: 'thin',
              fontFamily: "'JetBrains Mono', 'Courier New', monospace"
            }}
          >
            {logsLoading && !logsContent ? (
              <div className="text-sm" style={{ color: getLogsBaseColor(logsTextColor) }}>Chargement des logs...</div>
            ) : !logsContent ? (
              <div className="text-sm opacity-70" style={{ color: getLogsBaseColor(logsTextColor) }}>Aucun log disponible</div>
            ) : (
              <div className="space-y-0.5 text-xs sm:text-sm whitespace-pre min-w-max">
                {logsContent.split('\n')
                  .filter((line) => !logsSearch.trim() || line.toLowerCase().includes(logsSearch.trim().toLowerCase()))
                  .map((line, idx) => {
                    const cleaned = cleanAnsiControlCodes(line);
                    const html = logsAnsiConverter.toHtml(cleaned);
                    return (
                      <div key={idx} className="min-w-max whitespace-pre" dangerouslySetInnerHTML={{ __html: html }} />
                    );
                  })}
                {logsSearch.trim() && logsContent.split('\n').filter((l) => l.toLowerCase().includes(logsSearch.trim().toLowerCase())).length === 0 && (
                  <div className="opacity-70" style={{ color: getLogsBaseColor(logsTextColor) }}>Aucune ligne ne correspond à &quot;{logsSearch}&quot;</div>
                )}
                <div ref={logsEndRef} />
              </div>
            )}
          </div>
        </div>
      </Modal>
    )}
    </>
  );
}
