import { useState, useEffect, useRef, useMemo } from 'react';
import Convert from 'ansi-to-html';
import { ANSI_COLORS_DARK_THEME } from '../constants/ansiColors';
import { io } from 'socket.io-client';
import Modal from './Modal';
import { formatUptime } from '../utils/formatUptime';
import { hasPermission } from '../utils/rolePermissions';
import { User } from '../contexts/AuthContext';
import { SOCKET_URL } from '../config/api';

interface Bot {
  id?: string;
  name: string;
  status: string;
  cpu: number;
  memory: number;
  maxRam?: number;
  diskUsed?: number;
  diskTotal?: number;
  uptime: number;
  restarts: number;
}

interface BotCardProps {
  bot: Bot;
  user: User | null;
  cpuCount?: number;
  onBotAction: (botName: string, action: 'start' | 'stop' | 'restart') => void;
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

export default function BotCard({ bot, user, cpuCount = 1, onBotAction }: BotCardProps) {
  // online, launching, starting = actif (vert ou orange). launching/starting = en cours de démarrage
  const isOnline = ['online', 'launching', 'starting'].includes(bot.status);
  const isLaunching = bot.status === 'launching' || bot.status === 'starting';
  const maxCpu = cpuCount * 100;
  const cpuDisplay = Math.min((bot.cpu / maxCpu) * 100, 100);
  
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

  const canViewLogs = user?.role && (hasPermission(user.role, 'bot', 'view_logs') || hasPermission(user.role, 'bot', 'manage'));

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
    const entityId = bot.id || bot.name;
    const socket = io(SOCKET_URL, { withCredentials: true });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('subscribe-entity-logs', { entityId, userId: user?.id });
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
  }, [showLogsModal, canViewLogs, bot.id, bot.name, user?.id, logsRefreshTrigger]);

  // Auto-scroll vers le bas à chaque nouvelle ligne
  useEffect(() => {
    if (showLogsModal && logsContent) {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [showLogsModal, logsContent]);

  // Mettre à jour l'historique à chaque changement des métriques du bot
  useEffect(() => {
    if (!isInitialized.current) {
      isInitialized.current = true;
      return;
    }

    setHistory(prev => {
      const ramPercentage = bot.maxRam ? (bot.memory / bot.maxRam) * 100 : 0;
      
      return {
        cpu: [...prev.cpu, bot.cpu].slice(-20),  // Garder les 20 dernières valeurs
        ram: [...prev.ram, ramPercentage].slice(-20)
      };
    });
  }, [bot.cpu, bot.memory, bot.maxRam]);

  // Détection d'alerte (CPU ou RAM > 90%)
  const ramPercentage = bot.maxRam ? (bot.memory / bot.maxRam) * 100 : 0;
  const isHighCPU = cpuDisplay > 90;
  const isHighRAM = ramPercentage > 90;
  const isAlert = isHighCPU || isHighRAM;

  // Classes dynamiques pour la carte en alerte
  const cardClasses = `bg-[#151921] border rounded-xl p-5 shadow-2xl shadow-black/50 transition-all duration-300 ${
    isAlert 
      ? 'border-red-500 animate-pulse bg-red-500/5' 
      : 'border-[#2D333B] hover:border-blue-500/50'
  }`;

  // Icône Discord Bot
  const getBotIcon = () => {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" className="text-indigo-400">
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z"/>
      </svg>
    );
  };

  return (
    <>
    <div className={cardClasses}>
      {/* Header - Icône, Nom & LED */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          {/* Icône Discord Bot */}
          {getBotIcon()}
          <h3 className="text-xl font-bold text-white">{bot.name}</h3>
        </div>
        <div className="flex items-center gap-3">
          {/* LED : vert = online, orange = launching/starting, rouge = offline */}
          <div
            className={`w-3 h-3 rounded-full ${
              isLaunching
                ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.8)] animate-pulse'
                : isOnline
                  ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.8)] animate-pulse'
                  : 'bg-red-500/20 border border-red-500/50'
            }`}
          />
        </div>
      </div>

      {/* Stats - RAM/DISQUE - Style Épais (SANS Sparklines) */}
      <div className="space-y-4 mb-6">
        {/* CPU */}
        <div>
          <div className="flex justify-between mb-2">
            <span className="text-sm text-gray-400 font-semibold">CPU</span>
            <span className={`text-sm font-bold ${isHighCPU ? 'text-red-400 animate-pulse' : 'text-white'}`}>
              {bot.cpu.toFixed(0)}% ({cpuDisplay.toFixed(1)}%)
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
              {bot.memory} MB{bot.maxRam ? ` / ${bot.maxRam} MB` : ''}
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
              {bot.diskUsed ? `${(bot.diskUsed / 1024).toFixed(2)} GB` : '0 GB'} / {bot.diskTotal ? `${(bot.diskTotal / 1024).toFixed(2)} GB` : '0 GB'}
            </span>
          </div>
          <div className="h-4 bg-[#0B0E14] rounded-full overflow-hidden border border-[#2D333B]">
            <div 
              className="h-full bg-gradient-to-r from-[#F59E0B] to-[#D97706] rounded-full transition-all duration-500"
              style={{ width: `${bot.diskTotal && bot.diskUsed ? Math.min((bot.diskUsed / bot.diskTotal) * 100, 100) : 0}%` }}
            ></div>
          </div>
        </div>
      </div>

      {/* Infos supplémentaires */}
      <div className="flex justify-between text-xs text-gray-500 mb-4 pb-4 border-b border-[#2D333B]">
        <span>⏱ {formatUptime(bot.uptime)}</span>
        <span>🔄 {bot.restarts} redémarrages</span>
      </div>

      {/* Boutons d'Action */}
      <div className="flex flex-wrap gap-3 justify-end items-center">
          {/* Logs: bot:view_logs ou bot:manage */}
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
          {/* Bouton Diagnostic */}
          {user && user.role && (hasPermission(user.role, 'bot', 'manage') || hasPermission(user.role, 'bot', 'start') || hasPermission(user.role, 'bot', 'stop') || hasPermission(user.role, 'bot', 'restart')) && (
            <>
              <button
                onClick={() => setShowDiagnosticModal(true)}
                className="w-10 h-10 rounded-full flex items-center justify-center bg-indigo-500/10 border border-indigo-500/40 text-indigo-500 hover:bg-indigo-500 hover:text-white transition-all duration-300"
                title="Diagnostic"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
                </svg>
              </button>

              {isOnline ? (
                <>
                  <button 
                    onClick={() => onBotAction(bot.name, 'restart')}
                    className="w-10 h-10 rounded-full flex items-center justify-center bg-blue-500/10 border border-blue-500/40 text-blue-500 hover:bg-blue-500 hover:text-white transition-all duration-300"
                    title="Redémarrer"
                  >
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                    </svg>
                  </button>
                  <button 
                    onClick={() => onBotAction(bot.name, 'stop')}
                    className="w-10 h-10 rounded-full flex items-center justify-center bg-red-500/10 border border-red-500/40 text-red-500 hover:bg-red-500 hover:text-white transition-all duration-300"
                    title="Arrêter"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                      <rect x="6" y="6" width="12" height="12" rx="1"/>
                    </svg>
                  </button>
                </>
              ) : (
                <button 
                  onClick={() => onBotAction(bot.name, 'start')}
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-green-500/10 border border-green-500/40 text-green-500 hover:bg-green-500 hover:text-white transition-all duration-300 shadow-[0_0_15px_rgba(34,197,94,0.2)]"
                  title="Démarrer"
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                    <path d="M8 5v14l11-7z"/>
                  </svg>
                </button>
              )}
            </>
          )}
      </div>
    </div>

    {/* Modal Logs */}
    {showLogsModal && (
      <Modal
        isOpen={showLogsModal}
        onClose={closeLogsModal}
        title={`Logs - ${bot.name}`}
        size="large"
      >
        <div className="flex flex-col gap-3 min-w-0">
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

    {/* Modal de Diagnostic */}
    {showDiagnosticModal && (
      <div 
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
        onClick={() => setShowDiagnosticModal(false)}
      >
        <div 
          className="bg-[#151921] border border-[#2D333B] rounded-xl p-6 max-w-2xl w-full mx-4 shadow-2xl shadow-black/50"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-3">
              {getBotIcon()}
              <div>
                <h3 className="text-xl font-bold text-white">{bot.name}</h3>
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
                  {bot.cpu.toFixed(0)}% ({cpuDisplay.toFixed(1)}%)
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
                  {ramPercentage.toFixed(1)}% ({bot.memory > 1024 ? `${(bot.memory / 1024).toFixed(2)} GB` : `${bot.memory} MB`})
                </span>
              </div>
              {history.ram.length > 1 ? (
                <DiagnosticChart 
                  data={history.ram} 
                  color={isHighRAM ? '#ef4444' : '#a855f7'} 
                  maxValue={100}
                  totalRamGB={bot.maxRam ? bot.maxRam / 1024 : undefined}
                  chartHeight={80}
                />
              ) : (
                <p className="text-center text-gray-500 text-sm py-8">En attente de données...</p>
              )}
            </div>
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
    </>
  );
}
