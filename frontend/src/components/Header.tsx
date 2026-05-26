import { Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import PremiumBadge from './PremiumBadge';
import Avatar from './Avatar';
import { getPremiumBadgeRoleFromRole, getRoleDisplayName } from '../utils/getPremiumBadgeRole';
import { hasPermission, canAccessAdmin } from '../utils/rolePermissions';
import { formatUptime } from '../utils/formatUptime';
import api from '../services/api';
import { io } from 'socket.io-client';

// Cache partagé pour l'uptime (affichage immédiat lors du changement de page)
let cachedUptime = 0;

interface HeaderProps {
  title: string;
  subtitle?: string;
  showTime?: boolean;
  showUptime?: boolean;
  serverUptime?: number;
  currentTime?: Date;
  currentPage?: 'dashboard' | 'tickets' | 'admin' | 'profile' | 'palworld' | 'projectzomboid' | 'vps';
}

interface Alert {
  id: string;
  type: 'system' | 'server' | 'bot';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  targetId?: string | null;
  targetName?: string | null;
  resolved: boolean;
  createdAt: string;
  read?: boolean;
}

export default function Header({ 
  title, 
  subtitle, 
  showTime = true,
  showUptime = true,
  serverUptime: serverUptimeProp,
  currentTime: currentTimeProp,
  currentPage
}: HeaderProps) {
  const { user, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [recentAlerts, setRecentAlerts] = useState<Alert[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [internalUptime, setInternalUptime] = useState(cachedUptime);
  const [internalTime, setInternalTime] = useState(new Date());

  const serverUptime = serverUptimeProp ?? internalUptime;
  const currentTime = currentTimeProp ?? internalTime;

  // Mettre à jour le cache quand on a une valeur (props ou fetch)
  useEffect(() => {
    const value = serverUptimeProp ?? internalUptime;
    if (value > 0) cachedUptime = value;
  }, [serverUptimeProp, internalUptime]);

  // Charger les métriques (uptime) pour l'affichage global
  useEffect(() => {
    const loadMetrics = async () => {
      try {
        const response = await api.get('/api/metrics');
        if (response.data?.uptime != null) {
          cachedUptime = response.data.uptime;
          setInternalUptime(response.data.uptime);
        }
      } catch {
        // Silencieux - l'uptime n'est pas critique
      }
    };
    loadMetrics();
    const interval = setInterval(loadMetrics, 10000);
    return () => clearInterval(interval);
  }, []);

  // Mise à jour de l'heure en direct
  useEffect(() => {
    const timer = setInterval(() => setInternalTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Charger le nombre d'alertes non lues
  useEffect(() => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view')) return;

    const loadUnreadCount = async () => {
      try {
        const response = await api.get('/api/alerts/unread-count');
        if (response.data.success) {
          setUnreadCount(response.data.count);
        }
      } catch (error) {
        console.error('Erreur chargement nombre alertes non lues:', error);
      }
    };

    loadUnreadCount();
    const interval = setInterval(loadUnreadCount, 30000); // Rafraîchir toutes les 30 secondes

    return () => clearInterval(interval);
  }, [user?.role]);

  // Charger les alertes récentes pour le dropdown
  useEffect(() => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view') || !showNotifications) return;

    const loadRecentAlerts = async () => {
      try {
        const response = await api.get('/api/alerts?resolved=false&limit=5');
        if (response.data.success) {
          // S'assurer que toutes les alertes ont la propriété read
          setRecentAlerts(response.data.alerts.map((alert: Alert) => ({
            ...alert,
            read: alert.read !== undefined ? alert.read : false
          })));
        }
      } catch (error) {
        console.error('Erreur chargement alertes récentes:', error);
      }
    };

    loadRecentAlerts();
  }, [showNotifications, user?.role]);

  // Connexion Socket.IO pour les notifications en temps réel
  useEffect(() => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view') || !user.id) return;

    const newSocket = io(import.meta.env.VITE_API_URL || 'http://localhost:3000', {
      query: { userId: user.id }
    });

    newSocket.on('alert:new', async (data: { alert: Alert }) => {
      // Recharger le compteur depuis le serveur pour être précis
      try {
        const response = await api.get('/api/alerts/unread-count');
        if (response.data.success) {
          setUnreadCount(response.data.count);
        }
      } catch (error) {
        console.error('Erreur rechargement compteur:', error);
        setUnreadCount(prev => prev + 1);
      }
      
      // Ajouter la nouvelle alerte à la liste si le dropdown est ouvert
      if (showNotifications) {
        setRecentAlerts(prev => [data.alert, ...prev].slice(0, 5));
      } else {
        // Recharger la liste si le dropdown n'est pas ouvert
        const response = await api.get('/api/alerts?resolved=false&limit=5');
        if (response.data.success) {
          setRecentAlerts(response.data.alerts);
        }
      }
    });

    return () => {
      newSocket.close();
    };
  }, [user?.id, user?.role, showNotifications]);

  const handleMarkAsRead = async (alertId: string) => {
    try {
      await api.post(`/api/alerts/${alertId}/read`);
      // Mettre à jour localement immédiatement pour faire disparaître le bouton
      setRecentAlerts(prev => prev.map(a => a.id === alertId ? { ...a, read: true } : a));
      // Recharger le compteur pour être sûr
      const response = await api.get('/api/alerts/unread-count');
      if (response.data.success) {
        setUnreadCount(response.data.count);
      }
    } catch (error) {
      console.error('Erreur marquer comme lu:', error);
    }
  };

  return (
    <header className="bg-header-bg shadow-xl border-b border-border-default">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
        <div className="flex justify-between items-center gap-2">
          {/* Left side - Logo and Title */}
          <div className="flex items-center space-x-2 sm:space-x-4 min-w-0 flex-1">
            <div className="relative flex-shrink-0">
              <img 
                src="/logo_holden.png" 
                alt="Logo" 
                className="h-9 w-9 sm:h-10 sm:w-10 object-contain transition-transform duration-300 hover:scale-110" 
                style={{ filter: 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.5)) brightness(1.2)' }}
              />
              <div className="absolute inset-0 bg-accent/20 rounded-lg blur-xl opacity-0 hover:opacity-100 transition-opacity duration-300"></div>
            </div>
            <div className="flex flex-col group min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold bg-gradient-to-r from-white via-blue-200 to-blue-400 bg-clip-text text-transparent transition-all duration-300 group-hover:from-blue-200 group-hover:via-blue-300 group-hover:to-blue-500 truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-text-secondary font-medium transition-colors duration-300 group-hover:text-text-primary hidden sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Mobile/Tablette: Hamburger + Alert (xl pour éviter empiètement sur logo/nom) */}
          <div className="flex items-center gap-2 flex-shrink-0 xl:hidden">
            {user && user.role && hasPermission(user.role, 'alert', 'view') && (
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative min-h-[44px] min-w-[44px] flex items-center justify-center bg-red-500/20 hover:bg-red-500/30 backdrop-blur-sm border border-red-400/30 text-white rounded-full font-semibold transition-all duration-200"
              >
                <span className="text-xl">🚨</span>
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-xs font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-border-default rounded-lg transition-all"
              aria-label="Menu"
            >
              <svg className="w-6 h-6 text-text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>

          {/* Desktop: Right side - Info and Navigation (xl+ pour éviter empiètement) */}
          <div className="hidden xl:flex items-center flex-wrap gap-2 2xl:gap-4">
            {/* Time and Uptime (optional) */}
            {(showTime || showUptime) && (
              <div className="flex items-center space-x-3">
                {showTime && (
                  <div className="bg-white/10 backdrop-blur-sm rounded-full px-4 py-2 border border-border-default">
                    <div className="flex items-center space-x-2 text-text-primary text-sm">
                      <span className="text-green-400">🕐</span>
                      <span className="font-mono">{currentTime.toLocaleTimeString('fr-FR')}</span>
                    </div>
                  </div>
                )}
                {showUptime && serverUptime > 0 && (
                  <div className="bg-white/10 backdrop-blur-sm rounded-full px-4 py-2 border border-border-default">
                    <div className="flex items-center space-x-2 text-text-primary text-sm">
                      <span className="text-blue-400">⏱</span>
                      <span className="font-mono">{formatUptime(serverUptime)}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Profile */}
            {user && (
              <Link
                to="/profile"
                className="bg-white/10 backdrop-blur-sm rounded-full px-3 py-2 border border-border-default hover:bg-white/20 transition-all duration-200 group"
              >
                <div className="flex items-center space-x-2 text-text-primary text-sm">
                  <Avatar user={user} size="sm" className="ring-2 ring-white/30 group-hover:ring-white/50 transition-all" />
                  <span className="font-medium">{user.username}</span>
                  <PremiumBadge 
                    role={user.role ? getPremiumBadgeRoleFromRole(user.role) : 'INVITE'} 
                    label={user.role ? getRoleDisplayName(user.role) : 'Invité'}
                    showIcon={true}
                    customColor={user.role?.color}
                    customIcon={user.role?.icon || null}
                  />
                </div>
              </Link>
            )}

            {/* Navigation Buttons */}
            {/* Bouton Dashboard - toujours affiché sauf si on est déjà sur le Dashboard */}
            {currentPage !== 'dashboard' && (
              <Link
                to="/"
                className="bg-blue-500/20 hover:bg-blue-500/30 bg-holden-accent/20 hover:bg-holden-accent/30 backdrop-blur-sm border border-blue-400/30 border-holden-accent/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Dashboard
              </Link>
            )}

            {/* Bouton Tickets - affiché si permission ticket:create ou ticket:view_own */}
            {user && user.role && (hasPermission(user.role, 'ticket', 'create') || hasPermission(user.role, 'ticket', 'view_own')) && currentPage !== 'tickets' && (
              <Link
                to="/tickets"
                className="bg-purple-500/20 hover:bg-purple-500/30 bg-purple-600/20 hover:bg-purple-600/30 backdrop-blur-sm border border-purple-400/30 border-purple-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Tickets
              </Link>
            )}

            {/* Bouton VPS - affiché si permission vps:view */}
            {user && user.role && hasPermission(user.role, 'vps', 'view') && currentPage !== 'vps' && (
              <Link
                to="/vps"
                className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105"
              >
                VPS
              </Link>
            )}

            {/* Badge de notification d'alertes (desktop) */}
            {user && user.role && hasPermission(user.role, 'alert', 'view') && (
              <div className="relative">
                <button
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="relative bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 min-h-[44px]"
                >
                  <span className="text-xl">🚨</span>
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Bouton Admin - affiché si permission admin:access */}
            {user && user.role && hasPermission(user.role, 'admin', 'access') && currentPage !== 'admin' && (
              <Link
                to="/admin"
                className="bg-orange-500/20 hover:bg-orange-500/30 bg-orange-600/20 hover:bg-orange-600/30 backdrop-blur-sm border border-orange-400/30 border-orange-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Admin
              </Link>
            )}

            {/* Bouton Profil - affiché si pas sur la page Profil */}
            {currentPage !== 'profile' && (
              <Link
                to="/profile"
                className="bg-accent/20 hover:bg-accent/30 backdrop-blur-sm border border-accent/30 text-text-primary px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Profil
              </Link>
            )}

            <button
              onClick={() => logout()}
              className="bg-red-500/20 hover:bg-red-500/30 backdrop-blur-sm border border-red-400/30 text-text-primary px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 min-h-[44px]"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </div>

      {/* Panneau Alertes - toujours visible quand ouvert (hors nav pour mobile) */}
      {showNotifications && user?.role && hasPermission(user.role, 'alert', 'view') && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
          <div className="fixed inset-4 top-20 bottom-20 xl:inset-auto xl:right-4 xl:top-20 xl:bottom-auto xl:w-96 xl:max-h-[70vh] xl:rounded-xl xl:shadow-2xl bg-card-bg border border-border-default z-50 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-border-default flex-shrink-0">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-text-primary">Alertes</h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-1 bg-red-500 text-white text-xs font-bold rounded-full">
                    {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto min-h-0">
              {recentAlerts.length === 0 ? (
                <div className="p-8 text-center text-text-muted">
                  <p>Aucune alerte</p>
                </div>
              ) : (
                <div className="divide-y divide-border-default">
                  {recentAlerts.map((alert) => {
                    const severityColors = {
                      critical: 'bg-red-100 bg-red-900/30 text-red-800 text-red-200',
                      warning: 'bg-yellow-100 bg-yellow-900/30 text-yellow-800 text-yellow-200',
                      info: 'bg-blue-100 bg-blue-900/30 text-blue-800 text-blue-200'
                    };
                    return (
                      <div key={alert.id} className="p-4 hover:bg-card-bg transition-colors">
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${severityColors[alert.severity]}`}>
                                {alert.severity === 'critical' ? 'Critique' : alert.severity === 'warning' ? 'Avertissement' : 'Info'}
                              </span>
                              <span className="text-xs text-text-muted">
                                {new Date(alert.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-sm text-text-primary font-medium break-words">{alert.message}</p>
                            {alert.targetName && (
                              <p className="text-xs text-text-muted mt-1 truncate">{alert.targetName}</p>
                            )}
                          </div>
                          {!alert.read && (
                            <button
                              onClick={() => handleMarkAsRead(alert.id)}
                              className="ml-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-text-secondary flex-shrink-0"
                              title="Marquer comme lu"
                            >
                              ✓
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="p-4 border-t border-border-default flex-shrink-0">
              <Link
                to="/admin?tab=alerts"
                onClick={() => setShowNotifications(false)}
                className="block w-full text-center px-4 py-3 min-h-[44px] flex items-center justify-center bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-all"
              >
                Voir toutes les alertes
              </Link>
            </div>
          </div>
        </>
      )}

      {/* Mobile Menu Overlay - plein écran (xl:hidden = visible sous 1280px) */}
      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 xl:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-0 z-50 xl:hidden flex flex-col bg-card-bg">
            <div className="p-4 border-b border-border-default">
              <div className="flex justify-between items-center mb-3">
                <h2 className="text-xl font-bold text-text-primary">Menu</h2>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-text-primary rounded-lg"
                aria-label="Fermer"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
              {/* Heure et Uptime dans le menu mobile */}
              {(showTime || showUptime) && (
                <div className="flex gap-3 flex-wrap">
                  {showTime && (
                    <div className="bg-white/10 backdrop-blur-sm rounded-lg px-3 py-2 border border-border-default">
                      <div className="flex items-center gap-2 text-text-primary text-sm">
                        <span className="text-green-400">🕐</span>
                        <span className="font-mono">{currentTime.toLocaleTimeString('fr-FR')}</span>
                      </div>
                    </div>
                  )}
                  {showUptime && serverUptime > 0 && (
                    <div className="bg-white/10 backdrop-blur-sm rounded-lg px-3 py-2 border border-border-default">
                      <div className="flex items-center gap-2 text-text-primary text-sm">
                        <span className="text-blue-400">⏱</span>
                        <span className="font-mono">{formatUptime(serverUptime)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <nav className="flex-1 overflow-y-auto p-4 space-y-2">
              {user && (
                <Link
                  to="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 p-4 bg-white/5 rounded-xl border border-border-default min-h-[52px]"
                >
                  <Avatar user={user} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-text-primary truncate">{user.username}</p>
                    <PremiumBadge role={user.role ? getPremiumBadgeRoleFromRole(user.role) : 'INVITE'} label={user.role ? getRoleDisplayName(user.role) : 'Invité'} showIcon={true} customColor={user.role?.color} customIcon={user.role?.icon || null} />
                  </div>
                </Link>
              )}
              {currentPage !== 'dashboard' && (
                <Link to="/" onClick={() => setMobileMenuOpen(false)} className="block p-4 bg-blue-500/20 border border-blue-400/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center">
                  Dashboard
                </Link>
              )}
              {user && user.role && (hasPermission(user.role, 'ticket', 'create') || hasPermission(user.role, 'ticket', 'view_own')) && currentPage !== 'tickets' && (
                <Link to="/tickets" onClick={() => setMobileMenuOpen(false)} className="block p-4 bg-purple-500/20 border border-purple-400/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center">
                  Tickets
                </Link>
              )}
              {user && user.role && hasPermission(user.role, 'vps', 'view') && currentPage !== 'vps' && (
                <Link to="/vps" onClick={() => setMobileMenuOpen(false)} className="block p-4 bg-gradient-to-r from-blue-500/20 to-purple-600/20 border border-blue-400/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center">
                  VPS
                </Link>
              )}
              {user && user.role && canAccessAdmin(user.role) && currentPage !== 'admin' && (
                <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="block p-4 bg-orange-500/20 border border-orange-400/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center">
                  Admin
                </Link>
              )}
              {currentPage !== 'profile' && (
                <Link to="/profile" onClick={() => setMobileMenuOpen(false)} className="block p-4 bg-accent/20 border border-accent/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center">
                  Profil
                </Link>
              )}
              <button onClick={() => { logout(); setMobileMenuOpen(false); }} className="w-full p-4 bg-red-500/20 border border-red-400/30 rounded-xl font-semibold text-text-primary min-h-[44px] flex items-center text-left">
                Déconnexion
              </button>
            </nav>
          </div>
        </>
      )}
    </header>
  );
}


