import { useState, useEffect, Fragment, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePageReady } from '../contexts/PageReadyContext';
import { SketchPicker } from 'react-color';
import { io } from 'socket.io-client';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import Header from '../components/Header';
import Avatar from '../components/Avatar';
import RoleSelect from '../components/RoleSelect';
import PremiumBadge from '../components/PremiumBadge';
import { rolesService, Role } from '../services/rolesService';
import { ALL_PERMISSIONS, permissionToString } from '../constants/permissions';
import { getPremiumBadgeRoleFromRole, getRoleDisplayName } from '../utils/getPremiumBadgeRole';
import { isFullAdmin, canAccessAdmin, hasPermission, isDemoSession } from '../utils/rolePermissions';
import StatusSelect from '../components/StatusSelect';
import TicketBadge from '../components/TicketBadge';
import Modal from '../components/Modal';
import api from '../services/api';
import { getPageName } from '../utils/pageNames';
import AuditLogTable from '../components/AuditLogTable';
import AdminServersTab from '../components/AdminServersTab';

type Tab = 'users' | 'tickets' | 'validation' | 'monitoring' | 'permissions' | 'audit' | 'alerts' | 'servers';

interface User {
  id: string;
  username: string;
  email: string;
  roleId?: string | null;
  role?: {
    id: string;
    name: string;
    displayName: string;
    color: string;
    icon?: string | null;
    priority: number;
  } | null;
  status: 'pending' | 'active' | 'rejected' | 'banned';
  avatar?: string | null;
  createdAt: string;
}

interface Ticket {
  id: string;
  title: string;
  description: string;
  category?: string;
  status: 'open' | 'in_progress' | 'closed';
  messages: TicketMessage[];
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  user?: {
    id: string;
    username: string;
  };
}

interface TicketMessage {
  id: string;
  content: string;
  authorId: string;
  createdAt: string;
  author?: {
    id: string;
    username: string;
    role?: {
      id: string;
      name: string;
      displayName: string;
      color: string;
      icon?: string | null;
      priority: number;
    } | null;
  };
}

interface Alert {
  id: string;
  type: 'system' | 'server' | 'bot';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  targetId?: string | null;
  targetName?: string | null;
  resolved: boolean;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  resolvedByUser?: {
    id: string;
    username: string;
  } | null;
  createdAt: string;
  read?: boolean;
}

interface AlertThreshold {
  id: string;
  type: 'system' | 'server' | 'bot';
  metric: string;
  warning: number;
  critical: number;
  duration: number;
  enabled: boolean;
}

export default function Admin() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  usePageReady(initialLoadDone);
  const [searchParams, setSearchParams] = useSearchParams();

  // Récupérer l'onglet depuis l'URL ou utiliser la valeur par défaut
  const getInitialTab = (): Tab => {
    const tabFromUrl = searchParams.get('tab') as Tab | null;
    const validTabs: Tab[] = ['users', 'tickets', 'validation', 'monitoring', 'permissions', 'audit', 'alerts', 'servers'];

    if (tabFromUrl && validTabs.includes(tabFromUrl)) {
      if (tabFromUrl === 'users' || tabFromUrl === 'validation' || tabFromUrl === 'monitoring' || tabFromUrl === 'permissions' || tabFromUrl === 'audit') {
        if (user?.role && isFullAdmin(user.role)) return tabFromUrl;
      }
      if (tabFromUrl === 'tickets') {
        if (user?.role && canAccessAdmin(user.role)) return tabFromUrl;
      }
      if (tabFromUrl === 'alerts') {
        if (user?.role && hasPermission(user.role, 'alert', 'view')) return tabFromUrl;
      }
      if (tabFromUrl === 'servers') {
        if (user?.role && hasPermission(user.role, 'server', 'admin_view')) return tabFromUrl;
      }
    }

    // Valeur par défaut selon les permissions
    return (user?.role && isFullAdmin(user.role)) ? 'users' : 'tickets';
  };

  const [activeTab, setActiveTab] = useState<Tab>(getInitialTab());

  // Mettre à jour l'URL quand l'onglet change
  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };
  const [users, setUsers] = useState<User[]>([]);
  const [pendingUsers, setPendingUsers] = useState<User[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [newUser, setNewUser] = useState({ username: '', email: '', password: '', roleId: null as string | null });
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [userToReject, setUserToReject] = useState<User | null>(null);
  const [showBanModal, setShowBanModal] = useState(false);
  const [userToBan, setUserToBan] = useState<User | null>(null);
  const [showUnbanModal, setShowUnbanModal] = useState(false);
  const [userToUnban, setUserToUnban] = useState<User | null>(null);
  const [showDeleteTicketModal, setShowDeleteTicketModal] = useState(false);
  const [ticketToDelete, setTicketToDelete] = useState<Ticket | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // États pour les alertes
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [alertStats, setAlertStats] = useState<any>(null);
  const [alertFilters, setAlertFilters] = useState({ resolved: undefined as boolean | undefined, type: '', severity: '' });
  const [showThresholdModal, setShowThresholdModal] = useState(false);
  const [localThresholds, setLocalThresholds] = useState<AlertThreshold[]>([]);

  // États pour la gestion des rôles
  const [roles, setRoles] = useState<Role[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [showDeleteRoleModal, setShowDeleteRoleModal] = useState(false);
  const [roleToDelete, setRoleToDelete] = useState<Role | null>(null);
  const [showDuplicateRoleModal, setShowDuplicateRoleModal] = useState(false);
  const [roleToDuplicate, setRoleToDuplicate] = useState<Role | null>(null);
  const [newRole, setNewRole] = useState({
    name: '',
    displayName: '',
    description: '',
    color: '#3b82f6',
    icon: '',
    priority: 50,
    permissions: [] as string[]
  });
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(new Set());
  const [showPermissionsPreview, setShowPermissionsPreview] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<Role | null>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);

  useEffect(() => {
    if (!user?.role || !canAccessAdmin(user.role)) {
      setInitialLoadDone(true);
      return;
    }
    setInitialLoadDone(false);
    const run = async () => {
      try {
        const promises: Promise<unknown>[] = [loadTickets()];
        if (hasPermission(user.role!, 'user', 'view') || hasPermission(user.role!, 'user', 'validate')) {
          promises.push(loadRoles().then(() => Promise.all([loadUsers(), loadPendingUsers()])));
        }
        if (hasPermission(user.role!, 'monitoring', 'view')) promises.push(loadStats());
        if (hasPermission(user.role!, 'role', 'view') || hasPermission(user.role!, 'role', 'view_permissions')) {
          promises.push(loadRoles());
        }
        await Promise.allSettled(promises);
      } finally {
        setInitialLoadDone(true);
      }
    };
    loadTicketsErrorShownRef.current = false;
    run();
  }, [user?.id]);

  // Synchroniser l'onglet avec l'URL au chargement
  useEffect(() => {
    const tabFromUrl = searchParams.get('tab') as Tab;
    const validTabs: Tab[] = ['users', 'tickets', 'validation', 'monitoring', 'permissions', 'audit', 'alerts', 'servers'];

    if (tabFromUrl && validTabs.includes(tabFromUrl)) {
      if (tabFromUrl === 'users') {
        if (user?.role && hasPermission(user.role, 'user', 'view')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'validation') {
        if (user?.role && hasPermission(user.role, 'user', 'validate')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'audit') {
        if (user?.role && hasPermission(user.role, 'audit', 'view')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'monitoring') {
        if (user?.role && hasPermission(user.role, 'monitoring', 'view')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'permissions') {
        if (user?.role && hasPermission(user.role, 'role', 'view_permissions')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'tickets') {
        if (user?.role && canAccessAdmin(user.role)) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'alerts') {
        if (user?.role && hasPermission(user.role, 'alert', 'view')) setActiveTab(tabFromUrl);
      } else if (tabFromUrl === 'servers') {
        if (user?.role && hasPermission(user.role, 'server', 'admin_view')) setActiveTab(tabFromUrl);
      }
    }
  }, [searchParams, user?.role, user?.id]);

  useEffect(() => {
    if (activeTab === 'monitoring' && user?.role && hasPermission(user.role, 'monitoring', 'view')) {
      loadStats();
    }
    if (activeTab === 'permissions' && user?.role && (hasPermission(user.role, 'role', 'view') || hasPermission(user.role, 'role', 'view_permissions'))) {
      loadRoles();
    }
  }, [activeTab, user?.role]);

  const loadUsers = async () => {
    if (!user || !user.role || !hasPermission(user.role, 'user', 'view')) return;
    try {
      const response = await api.get('/api/users');
      if (response.data.success) {
        setUsers(response.data.users);
      }
    } catch (error: any) {
      // Ne pas afficher d'erreur si c'est juste une permission insuffisante
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast('Erreur lors du chargement des utilisateurs', 'error');
      }
    }
  };

  const loadPendingUsers = async () => {
    if (!user || !user.role || !hasPermission(user.role, 'user', 'validate')) return;
    try {
      const response = await api.get('/api/users/pending');
      if (response.data.success) {
        setPendingUsers(response.data.users);
      }
    } catch (error: any) {
      // Ne pas afficher d'erreur si c'est juste une permission insuffisante
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast('Erreur lors du chargement des demandes', 'error');
      }
    }
  };

  const loadTicketsErrorShownRef = useRef(false);

  const loadTickets = async () => {
    if (!user?.role || !canAccessAdmin(user.role)) return;
    try {
      // Utiliser /api/tickets/all pour voir tous les tickets dans le panel Admin
      const response = await api.get('/api/tickets/all');
      if (response.data.success) {
        setTickets(response.data.tickets);
      }
    } catch (error: any) {
      // Ne pas afficher d'erreur si c'est juste une permission insuffisante
      if (error.response?.status !== 403 && error.response?.status !== 401 && !loadTicketsErrorShownRef.current) {
        loadTicketsErrorShownRef.current = true;
        const message = error.response?.data?.error || 'Erreur lors du chargement des tickets';
        showToast(message, 'error');
      }
    }
  };

  const loadStats = async () => {
    if (!user || !user.role || !hasPermission(user.role, 'monitoring', 'view')) return;
    setLoadingStats(true);
    try {
      const response = await api.get('/api/stats');
      if (response.data.success) {
        setStats(response.data.stats);
      }
    } catch (error: any) {
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast('Erreur lors du chargement des statistiques', 'error');
      }
    } finally {
      setLoadingStats(false);
    }
  };

  const handleValidateUser = async (userId: string, roleId?: string | null) => {
    setLoading(true);
    try {
      const response = await api.post(`/api/users/${userId}/validate`, { roleId: roleId || null });
      if (response.data.success) {
        showToast('Compte validé avec succès !', 'success');
        loadPendingUsers();
        loadUsers();
      } else {
        showToast(response.data.error || 'Erreur lors de la validation', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la validation', 'error');
    } finally {
      setLoading(false);
    }
  };

  const openRejectModal = (userToReject: User) => {
    setUserToReject(userToReject);
    setShowRejectModal(true);
  };

  const handleRejectUser = async () => {
    if (!userToReject) return;

    setLoading(true);
    try {
      const response = await api.post(`/api/users/${userToReject.id}/reject`);
      if (response.data.success) {
        showToast('Compte rejeté', 'info');
        loadPendingUsers();
        setShowRejectModal(false);
        setUserToReject(null);
      } else {
        showToast(response.data.error || 'Erreur lors du rejet', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors du rejet', 'error');
    } finally {
      setLoading(false);
    }
  };

  // DEPRECATED - La modification de rôle se fait maintenant dans l'onglet Permissions
  // Fonction conservée pour référence mais non utilisée (redirection vers Permissions)

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoSession(user)) {
      showToast('Mode Démo : création d\'utilisateur désactivée', 'error');
      return;
    }
    setLoading(true);

    try {
      // Envoyer roleId au lieu de permission
      const userData = {
        username: newUser.username,
        email: newUser.email,
        password: newUser.password,
        roleId: newUser.roleId || null
      };
      const response = await api.post('/api/users', userData);
      if (response.data.success) {
        showToast('Utilisateur créé avec succès !', 'success');
        setNewUser({ username: '', email: '', password: '', roleId: null });
        setShowCreateUser(false);
        loadUsers();
      } else {
        showToast(response.data.error || 'Erreur lors de la création', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la création', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTicket = async (ticketId: string) => {
    try {
      const response = await api.get(`/api/tickets/${ticketId}`);
      if (response.data.success) {
        setSelectedTicket(response.data.ticket);
      }
    } catch (err) {
      showToast('Impossible de charger le ticket', 'error');
    }
  };

  const handleChangeTicketStatus = async (ticketId: string, status: string) => {
    setLoading(true);
    try {
      const response = await api.patch(`/api/tickets/${ticketId}/status`, { status });
      if (response.data.success) {
        showToast('Statut modifié avec succès !', 'success');
        setSelectedTicket(response.data.ticket);
        loadTickets();
      } else {
        showToast(response.data.error || 'Erreur lors de la modification', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la modification', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !message.trim()) return;

    setLoading(true);
    try {
      const response = await api.post(`/api/tickets/${selectedTicket.id}/messages`, {
        content: message
      });
      if (response.data.success) {
        setMessage('');
        // Recharger le ticket complet avec tous les messages
        await handleSelectTicket(selectedTicket.id);
        loadTickets();
        showToast('Message envoyé !', 'success');
      } else {
        showToast(response.data.error || 'Erreur lors de l\'envoi', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de l\'envoi', 'error');
    } finally {
      setLoading(false);
    }
  };

  const openDeleteTicketModal = (ticket: Ticket) => {
    setTicketToDelete(ticket);
    setShowDeleteTicketModal(true);
  };

  const handleDeleteTicket = async () => {
    if (!ticketToDelete) return;
    setLoading(true);
    try {
      await api.delete(`/api/tickets/${ticketToDelete.id}`);
      showToast('Ticket supprimé avec succès', 'success');
      setShowDeleteTicketModal(false);
      setTicketToDelete(null);
      setSelectedTicket(null);
      loadTickets();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la suppression', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Fonctions pour les alertes
  const loadAlerts = async () => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view')) return;
    setLoadingAlerts(true);
    try {
      const params = new URLSearchParams();
      if (alertFilters.resolved !== undefined) {
        params.append('resolved', alertFilters.resolved.toString());
      }
      if (alertFilters.type) {
        params.append('type', alertFilters.type);
      }
      if (alertFilters.severity) {
        params.append('severity', alertFilters.severity);
      }
      const response = await api.get(`/api/alerts?${params.toString()}`);
      if (response.data.success) {
        setAlerts(response.data.alerts);
      }
    } catch (error: any) {
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast(error.response?.data?.error || 'Erreur lors du chargement des alertes', 'error');
      }
    } finally {
      setLoadingAlerts(false);
    }
  };

  const loadAlertStats = async () => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view')) return;
    try {
      const response = await api.get('/api/alerts/stats');
      if (response.data.success) {
        setAlertStats(response.data.stats);
      }
    } catch (error: any) {
      console.error('Erreur chargement stats alertes:', error);
    }
  };

  const loadThresholds = async () => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'configure')) return;
    try {
      const response = await api.get('/api/alerts/thresholds');
      if (response.data.success) {
        // Initialiser localThresholds avec les seuils chargés
        setLocalThresholds(response.data.thresholds);
      }
    } catch (error: any) {
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast(error.response?.data?.error || 'Erreur lors du chargement des seuils', 'error');
      }
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'resolve')) return;
    setLoadingAlerts(true);
    try {
      const response = await api.post(`/api/alerts/${alertId}/resolve`);
      if (response.data.success) {
        showToast('Alerte résolue avec succès', 'success');
        loadAlerts();
        loadAlertStats();
      } else {
        showToast(response.data.error || 'Erreur lors de la résolution', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la résolution', 'error');
    } finally {
      setLoadingAlerts(false);
    }
  };

  const handleMarkAsRead = async (alertId: string) => {
    try {
      await api.post(`/api/alerts/${alertId}/read`);
      // Mettre à jour localement
      setAlerts(prev => prev.map(a => a.id === alertId ? { ...a, read: true } : a));
      // Recharger le compteur dans le header
      loadAlertStats();
    } catch (error: any) {
      console.error('Erreur marquer comme lu:', error);
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'delete')) return;
    setLoadingAlerts(true);
    try {
      const response = await api.delete(`/api/alerts/${alertId}`);
      if (response.data.success) {
        showToast('Alerte supprimée avec succès', 'success');
        loadAlerts();
        loadAlertStats();
      } else {
        showToast(response.data.error || 'Erreur lors de la suppression', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la suppression', 'error');
    } finally {
      setLoadingAlerts(false);
    }
  };

  const handleUpdateThresholdLocal = (thresholdId: string, updates: Partial<AlertThreshold>) => {
    setLocalThresholds(prev => prev.map(t =>
      t.id === thresholdId ? { ...t, ...updates } : t
    ));
  };

  const handleSaveThresholds = async () => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'configure')) return;
    setLoadingAlerts(true);
    try {
      // Sauvegarder tous les seuils modifiés
      const promises = localThresholds.map(threshold =>
        api.put(`/api/alerts/thresholds/${threshold.id}`, {
          warning: threshold.warning,
          critical: threshold.critical,
          duration: threshold.duration,
          enabled: threshold.enabled
        })
      );

      await Promise.all(promises);
      showToast('Seuils mis à jour avec succès', 'success');
      loadThresholds();
      setShowThresholdModal(false);
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la mise à jour', 'error');
    } finally {
      setLoadingAlerts(false);
    }
  };

  // Charger les alertes quand l'onglet est actif
  useEffect(() => {
    if (activeTab === 'alerts' && user?.role && hasPermission(user.role, 'alert', 'view')) {
      loadAlerts();
      loadAlertStats();
      if (user.role && hasPermission(user.role, 'alert', 'configure') && !isDemoSession(user)) {
        loadThresholds();
      }
    }
  }, [activeTab, alertFilters, user?.id, user?.role]);

  // Écouter les nouvelles alertes via WebSocket
  useEffect(() => {
    if (!user?.role || !hasPermission(user.role, 'alert', 'view') || !user.id || activeTab !== 'alerts') return;

    const socket = io(import.meta.env.VITE_API_URL || 'http://localhost:3000', {
      query: { userId: user.id }
    });

    socket.on('alert:new', async () => {
      // Recharger les alertes et les stats
      await loadAlerts();
      await loadAlertStats();
    });

    return () => {
      socket.close();
    };
  }, [user?.id, user?.role, activeTab]);

  const openDeleteModal = (userToDelete: User) => {
    setUserToDelete(userToDelete);
    setShowDeleteModal(true);
  };

  const openBanModal = (user: User) => {
    setUserToBan(user);
    setShowBanModal(true);
  };

  const openUnbanModal = (user: User) => {
    setUserToUnban(user);
    setShowUnbanModal(true);
  };

  const handleBanUser = async () => {
    if (!userToBan) return;
    setLoading(true);
    try {
      await api.post(`/api/users/${userToBan.id}/ban`);
      showToast('Utilisateur banni avec succès', 'success');
      setShowBanModal(false);
      setUserToBan(null);
      loadUsers();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors du bannissement', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUnbanUser = async () => {
    if (!userToUnban) return;
    setLoading(true);
    try {
      await api.post(`/api/users/${userToUnban.id}/unban`);
      showToast('Utilisateur débanni avec succès', 'success');
      setShowUnbanModal(false);
      setUserToUnban(null);
      loadUsers();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors du débannissement', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;

    setLoading(true);
    try {
      const response = await api.delete(`/api/users/${userToDelete.id}`);
      if (response.data.success) {
        showToast('Utilisateur supprimé avec succès !', 'success');
        setShowDeleteModal(false);
        setUserToDelete(null);
        loadUsers();
      } else {
        showToast(response.data.error || 'Erreur lors de la suppression', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la suppression', 'error');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'open': return 'text-yellow-400 bg-yellow-500/10 border border-yellow-500/30';
      case 'in_progress': return 'text-blue-400 bg-blue-500/10 border border-blue-500/30';
      case 'closed': return 'text-gray-400 bg-gray-500/10 border border-gray-500/30';
      case 'pending': return 'text-yellow-400 bg-yellow-500/10 border border-yellow-500/30';
      case 'active': return 'text-green-400 bg-green-500/10 border border-green-500/30';
      case 'rejected': return 'text-red-400 bg-red-500/10 border border-red-500/30';
      case 'banned': return 'text-orange-400 bg-orange-500/10 border border-orange-500/30';
      default: return 'text-gray-400 bg-gray-500/10 border border-gray-500/30';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'open': return 'Ouvert';
      case 'in_progress': return 'En cours';
      case 'closed': return 'Fermé';
      case 'pending': return 'En attente';
      case 'active': return 'Actif';
      case 'rejected': return 'Rejeté';
      default: return status;
    }
  };

  const getCategoryLabel = (category?: string) => {
    switch (category) {
      case 'bug': return 'Bug';
      case 'question': return 'Question';
      case 'autre': return 'Autre';
      default: return 'Autre';
    }
  };

  // Fonctions pour la gestion des rôles
  const loadRoles = async () => {
    if (!user || !user.role || (!hasPermission(user.role, 'role', 'view') && !hasPermission(user.role, 'role', 'view_permissions'))) return;
    setLoadingRoles(true);
    try {
      const rolesData = await rolesService.getAll();
      setRoles(rolesData);
    } catch (error: any) {
      if (error.response?.status !== 403 && error.response?.status !== 401) {
        showToast(error.response?.data?.error || 'Erreur lors du chargement des rôles', 'error');
      }
    } finally {
      setLoadingRoles(false);
    }
  };

  const handleCreateRole = () => {
    setNewRole({
      name: '',
      displayName: '',
      description: '',
      color: '#3b82f6',
      icon: '',
      priority: 50,
      permissions: []
    });
    setSelectedPermissions(new Set());
    setShowRoleModal(true);
  };

  const handleEditRole = async (role: Role) => {
    try {
      const fullRole = await rolesService.getById(role.id);
      setSelectedRole(fullRole);
      if (fullRole.hasAllPermissions) {
        setSelectedPermissions(new Set(['*:*']));
      } else if (fullRole.permissions) {
        const permSet = new Set<string>();
        fullRole.permissions.forEach(p => {
          if (p.targetId) {
            permSet.add(`${p.resource}:${p.action}:${p.targetId}`);
          } else {
            permSet.add(`${p.resource}:${p.action}`);
          }
        });
        setSelectedPermissions(permSet);
      }
      setNewRole({
        name: fullRole.name,
        displayName: fullRole.displayName,
        description: fullRole.description || '',
        color: fullRole.color,
        icon: fullRole.icon || '',
        priority: fullRole.priority,
        permissions: []
      });
      setShowRoleModal(true);
    } catch (error: any) {
      showToast(error.message || 'Erreur lors du chargement du rôle', 'error');
    }
  };

  const handleSaveRole = async () => {
    if (!newRole.name || !newRole.displayName) {
      showToast('Le nom et le nom d\'affichage sont requis', 'error');
      return;
    }

    setLoadingRoles(true);
    try {
      const permissions = Array.from(selectedPermissions);

      if (selectedRole) {
        // Modification
        await rolesService.update(selectedRole.id, {
          displayName: newRole.displayName,
          description: newRole.description || undefined,
          color: newRole.color,
          icon: newRole.icon || undefined,
          priority: newRole.priority,
          permissions
        });
        showToast('Rôle modifié avec succès !', 'success');
      } else {
        // Création
        await rolesService.create({
          name: newRole.name,
          displayName: newRole.displayName,
          description: newRole.description || undefined,
          color: newRole.color,
          icon: newRole.icon || undefined,
          priority: newRole.priority,
          permissions
        });
        showToast('Rôle créé avec succès !', 'success');
      }

      setShowRoleModal(false);
      setSelectedRole(null);
      setShowColorPicker(false);
      loadRoles();
    } catch (error: any) {
      showToast(error.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setLoadingRoles(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!roleToDelete) return;

    setLoadingRoles(true);
    try {
      await rolesService.delete(roleToDelete.id);
      showToast('Rôle supprimé avec succès !', 'success');
      setShowDeleteRoleModal(false);
      setRoleToDelete(null);
      loadRoles();
    } catch (error: any) {
      showToast(error.message || 'Erreur lors de la suppression', 'error');
    } finally {
      setLoadingRoles(false);
    }
  };

  const handleDuplicateRole = async () => {
    if (!roleToDuplicate) return;

    setLoadingRoles(true);
    try {
      const newName = `${roleToDuplicate.name}_copy`;
      const newDisplayName = `${roleToDuplicate.displayName} (Copie)`;
      await rolesService.duplicate(roleToDuplicate.id, newName, newDisplayName);
      showToast('Rôle dupliqué avec succès !', 'success');
      setShowDuplicateRoleModal(false);
      setRoleToDuplicate(null);
      loadRoles();
    } catch (error: any) {
      showToast(error.message || 'Erreur lors de la duplication', 'error');
    } finally {
      setLoadingRoles(false);
    }
  };

  const togglePermission = (permissionKey: string) => {
    const newSet = new Set(selectedPermissions);
    if (newSet.has(permissionKey)) {
      newSet.delete(permissionKey);
    } else {
      newSet.add(permissionKey);
    }
    setSelectedPermissions(newSet);
  };

  const toggleAllPermissions = () => {
    if (selectedPermissions.has('*:*')) {
      setSelectedPermissions(new Set());
    } else {
      setSelectedPermissions(new Set(['*:*']));
    }
  };

  const toggleGroupPermissions = (resource: string) => {
    const group = ALL_PERMISSIONS.find(g => g.resource === resource);
    if (!group) return;

    const groupPerms = group.permissions.map(p => permissionToString(p));
    const allSelected = groupPerms.every(p => selectedPermissions.has(p));

    const newSet = new Set(selectedPermissions);
    if (allSelected) {
      groupPerms.forEach(p => newSet.delete(p));
    } else {
      groupPerms.forEach(p => newSet.add(p));
    }
    setSelectedPermissions(newSet);
  };

  if (!user?.role || !canAccessAdmin(user.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-card-bg">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-4">Accès refusé</h1>
          <p className="text-text-secondary">Vous n'avez pas les permissions nécessaires.</p>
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
        title="Administration"
        subtitle="Gestion du système"
        currentPage="admin"
      />

      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        {/* Tabs Navigation - scroll horizontal sur mobile */}
        <div className="mb-4 sm:mb-8">
          <div className="bg-card-bg rounded-xl shadow-lg border border-border-default p-2">
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 scrollbar-thin">
              {(user.role && hasPermission(user.role, 'user', 'view')) && (
                <button
                  onClick={() => handleTabChange('users')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'users'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>👥</span>
                  <span>Utilisateurs</span>
                  <span className={`ml-auto px-2 py-0.5 rounded-full text-xs ${
                    activeTab === 'users'
                      ? 'bg-accent/20 text-accent'
                      : 'bg-card-bg text-text-muted'
                  }`}>
                    {users.length}
                  </span>
                </button>
              )}
              {(user.role && hasPermission(user.role, 'user', 'validate')) && (
                <button
                  onClick={() => handleTabChange('validation')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'validation'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>✅</span>
                  <span>Validation</span>
                  {pendingUsers.length > 0 && (
                    <span className={`ml-auto px-2 py-0.5 rounded-full text-xs ${
                      activeTab === 'validation'
                        ? 'bg-red-500/20 text-red-400'
                        : 'bg-red-500 text-white animate-pulse'
                    }`}>
                      {pendingUsers.length}
                    </span>
                  )}
                </button>
              )}
              {user.role && canAccessAdmin(user.role) && (
                <button
                  onClick={() => handleTabChange('tickets')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'tickets'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>🎫</span>
                  <span>Tickets</span>
                  <span className={`ml-auto px-2 py-0.5 rounded-full text-xs ${
                    activeTab === 'tickets'
                      ? 'bg-accent/20 text-accent'
                      : 'bg-card-bg text-text-muted'
                  }`}>
                    {tickets.length}
                  </span>
                </button>
              )}
              {(user.role && hasPermission(user.role, 'monitoring', 'view')) && (
                <button
                  onClick={() => handleTabChange('monitoring')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'monitoring'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>📊</span>
                  <span>Monitoring</span>
                </button>
              )}
              {(user.role && hasPermission(user.role, 'role', 'view_permissions')) && (
                <button
                  onClick={() => handleTabChange('permissions')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'permissions'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>🔐</span>
                  <span>Permissions</span>
                </button>
              )}
              {(user.role && hasPermission(user.role, 'audit', 'view')) && (
                <button
                  onClick={() => handleTabChange('audit')}
                    className={`px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-3 border-b-2 ${
                      activeTab === 'audit'
                        ? 'bg-[#1C2128] border-accent text-text-primary'
                        : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                    }`}
                  >
                    <span>📋</span>
                    <span>Audit Log</span>
                  </button>
              )}
              {user.role && hasPermission(user.role, 'server', 'admin_view') && (
                <button
                  onClick={() => handleTabChange('servers')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'servers'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>🖥️</span>
                  <span>Serveurs</span>
                </button>
              )}
              {user.role && hasPermission(user.role, 'alert', 'view') && (
                <button
                  onClick={() => handleTabChange('alerts')}
                  className={`flex-shrink-0 min-h-[44px] px-4 sm:px-5 py-3 rounded-lg font-medium transition-all duration-300 flex items-center space-x-2 sm:space-x-3 border-b-2 ${
                    activeTab === 'alerts'
                      ? 'bg-[#1C2128] border-accent text-text-primary'
                      : 'bg-transparent border-transparent text-text-secondary hover:bg-[#1C2128] hover:border-accent/50'
                  }`}
                >
                  <span>🚨</span>
                  <span>Alertes</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'users' && user.role && hasPermission(user.role, 'user', 'view') && (
          <div className="space-y-6">
            {/* Statistiques rapides */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-card-bg border border-border-default rounded-xl shadow-lg p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-text-secondary text-sm font-medium">Total utilisateurs</p>
                    <p className="text-3xl font-bold mt-2 text-text-primary">{users.length}</p>
                  </div>
                  <div className="text-4xl">👥</div>
                </div>
              </div>
              <div className="bg-card-bg border border-border-default rounded-xl shadow-lg p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-text-secondary text-sm font-medium">Actifs</p>
                    <p className="text-3xl font-bold mt-2 text-green-400">{users.filter(u => u.status === 'active').length}</p>
                  </div>
                  <div className="text-4xl">✅</div>
                </div>
              </div>
              <div className="bg-card-bg border border-border-default rounded-xl shadow-lg p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-text-secondary text-sm font-medium">En attente</p>
                    <p className="text-3xl font-bold mt-2 text-yellow-400">{pendingUsers.length}</p>
                  </div>
                  <div className="text-4xl">⏳</div>
                </div>
              </div>
              <div className="bg-card-bg border border-border-default rounded-xl shadow-lg p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-text-secondary text-sm font-medium">Staff</p>
                    <p className="text-3xl font-bold mt-2 text-purple-400">{users.filter(u => u.role && canAccessAdmin(u.role)).length}</p>
                  </div>
                  <div className="text-4xl">👑</div>
                </div>
              </div>
            </div>

            {/* Section principale */}
            <div className="bg-card-bg rounded-xl shadow-lg border border-border-default overflow-hidden">
              {/* Header */}
              <div className="bg-card-bg border-b border-border-default px-6 py-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h2 className="text-2xl font-bold text-text-primary">Gestion des utilisateurs</h2>
                    <p className="text-text-secondary text-sm mt-1">Gérez les comptes et permissions</p>
                  </div>
                  {!showCreateUser && !isDemoSession(user) && hasPermission(user.role, 'user', 'create') && (
                    <button
                      onClick={() => setShowCreateUser(true)}
                      className="bg-accent/10 hover:bg-accent/20 border border-accent/30 hover:border-accent/50 text-accent px-5 py-2.5 rounded-lg transition-all duration-200 flex items-center space-x-2"
                    >
                      <span>+</span>
                      <span>Nouvel utilisateur</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Formulaire de création */}
              {showCreateUser && (
                <div className="p-6 bg-gradient-to-br from-gray-50 to-gray-100 from-holden-darker to-holden-dark border-b border-border-default">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xl font-bold text-text-primary">Créer un nouvel utilisateur</h3>
                    <button
                      onClick={() => {
                        setShowCreateUser(false);
                        setNewUser({ username: '', email: '', password: '', roleId: null });
                      }}
                      className="text-text-muted hover:text-text-secondary"
                    >
                      ✕
                    </button>
                  </div>
                  <form onSubmit={handleCreateUser} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">Pseudo</label>
                        <input
                          type="text"
                          value={newUser.username}
                          onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                          className="w-full px-4 py-3 border-2 border-border-default rounded-lg bg-holden-darker/50 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                          placeholder="Nom d'utilisateur"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">Email</label>
                        <input
                          type="email"
                          value={newUser.email}
                          onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                          className="w-full px-4 py-3 border-2 border-border-default rounded-lg bg-holden-darker/50 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                          placeholder="email@exemple.com"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">Mot de passe</label>
                        <input
                          type="password"
                          value={newUser.password}
                          onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                          className="w-full px-4 py-3 border-2 border-border-default rounded-lg bg-holden-darker/50 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                          placeholder="••••••••"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">Rôle</label>
                        <RoleSelect
                          value={newUser.roleId}
                          roles={roles}
                          onChange={(roleId) => setNewUser({ ...newUser, roleId })}
                          placeholder="Sélectionner un rôle..."
                          currentUserRole={user?.role ? {
                            id: user.role.id,
                            name: user.role.name,
                            priority: user.role.priority
                          } : null}
                          className="w-full"
                        />
                      </div>
                    </div>
                    <div className="flex space-x-3 pt-2">
                      <button
                        type="submit"
                        disabled={loading}
                        className="bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                      >
                        <span>{loading ? '⏳' : '✓'}</span>
                        <span>{loading ? 'Création...' : 'Créer l\'utilisateur'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateUser(false);
                          setNewUser({ username: '', email: '', password: '', roleId: null });
                        }}
                        className="bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 px-6 py-3 rounded-lg font-semibold transition-all duration-200"
                      >
                        Annuler
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Tableau des utilisateurs - overflow-x-auto pour mobile */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px]">
                  <thead className="bg-card-bg">
                    <tr>
                      <th className="text-left py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Utilisateur</th>
                      <th className="text-left py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Email</th>
                      <th className="text-left py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Rôle</th>
                      <th className="text-left py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Statut</th>
                      <th className="text-left py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Inscription</th>
                      <th className="text-right py-4 px-6 text-xs font-bold text-text-secondary uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-text-muted">
                          <div className="text-4xl mb-2">👥</div>
                          <p>Aucun utilisateur enregistré</p>
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id} className="hover:bg-card-bg transition-colors">
                          <td className="py-4 px-6">
                            <div className="flex items-center space-x-3">
                              <Avatar user={u} size="md" />
                              <div>
                                <div className="font-semibold text-text-primary">{u.username}</div>
                                {u.id === user?.id && (
                                  <span className="text-xs text-blue-600 text-blue-400 font-medium">(Vous)</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            <div className="text-text-secondary">{u.email}</div>
                          </td>
                          <td className="py-4 px-6">
                            <RoleSelect
                              value={u.roleId || null}
                              roles={roles}
                              onChange={async (roleId) => {
                                try {
                                  if (roleId) {
                                    await rolesService.assignToUser(roleId, u.id);
                                    showToast('Rôle modifié avec succès', 'success');
                                    loadUsers();
                                  }
                                } catch (error: any) {
                                  showToast(error.response?.data?.error || 'Erreur lors de la modification du rôle', 'error');
                                }
                              }}
                              disabled={loading || u.id === user?.id}
                              currentUserRole={user?.role ? {
                                id: user.role.id,
                                name: user.role.name,
                                priority: user.role.priority
                              } : null}
                              className="w-48"
                            />
                          </td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(u.status)}`}>
                              {getStatusLabel(u.status)}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-text-secondary text-sm">
                            {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="py-4 px-6 text-right">
                            {u.id !== user.id && (
                              <div className="flex items-center justify-end gap-2">
                                {u.status === 'banned' ? (
                                  <button
                                    onClick={() => openUnbanModal(u)}
                                    disabled={loading}
                                    className="bg-green-500/10 hover:bg-green-500/20 bg-green-600/20 hover:bg-green-600/30 border border-green-400/30 border-green-500/30 text-green-600 text-green-400 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Débannir
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => openBanModal(u)}
                                    disabled={loading}
                                    className="bg-orange-500/10 hover:bg-orange-500/20 bg-orange-600/20 hover:bg-orange-600/30 border border-orange-400/30 border-orange-500/30 text-orange-600 text-orange-400 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Bannir
                                  </button>
                                )}
                                <button
                                  onClick={() => openDeleteModal(u)}
                                  disabled={loading}
                                  className="bg-red-500/10 hover:bg-red-500/20 bg-red-600/20 hover:bg-red-600/30 border border-red-400/30 border-red-500/30 text-red-600 text-red-400 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  Supprimer
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'validation' && user.role && hasPermission(user.role, 'user', 'validate') && (
          <div className="space-y-6">
            {/* Header avec statistiques */}
            <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold">Validation des comptes</h2>
                  <p className="text-green-100 text-sm mt-1">
                    {pendingUsers.length === 0
                      ? 'Aucune demande en attente'
                      : `${pendingUsers.length} demande${pendingUsers.length > 1 ? 's' : ''} en attente`}
                  </p>
                </div>
                {pendingUsers.length > 0 && (
                  <div className="bg-white/20 backdrop-blur-sm rounded-full px-6 py-3 border border-white/30">
                    <div className="text-3xl font-bold">{pendingUsers.length}</div>
                  </div>
                )}
              </div>
            </div>

            {/* Liste des demandes */}
            {pendingUsers.length === 0 ? (
              <div className="bg-card-bg rounded-xl shadow-lg border border-border-default p-12">
                <div className="text-center">
                  <div className="text-6xl mb-4">✅</div>
                  <h3 className="text-xl font-bold text-text-primary mb-2">Aucune demande en attente</h3>
                  <p className="text-text-muted">Tous les comptes ont été traités</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingUsers.map((u) => (
                  <div key={u.id} className="bg-card-bg rounded-xl shadow-lg border-2 border-yellow-200 border-yellow-800/30 p-6 hover:shadow-xl transition-all">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center space-x-4">
                        <Avatar user={u} size="lg" className="bg-gradient-to-br from-yellow-400 to-yellow-600" />
                        <div>
                          <h3 className="font-bold text-lg text-text-primary">{u.username}</h3>
                          <p className="text-sm text-text-secondary mt-1">{u.email}</p>
                        </div>
                      </div>
                      <span className="px-3 py-1 bg-yellow-100 bg-yellow-900/30 text-yellow-800 text-yellow-300 rounded-full text-xs font-semibold">
                        En attente
                      </span>
                    </div>
                    <div className="flex items-center text-xs text-text-muted mb-4">
                      <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      Demandé le {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </div>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-2">Valider avec rôle :</label>
                        <RoleSelect
                          value={null}
                          roles={roles}
                          onChange={(roleId) => roleId && handleValidateUser(u.id, roleId)}
                          placeholder="Sélectionner un rôle..."
                          currentUserRole={user?.role ? {
                            id: user.role.id,
                            name: user.role.name,
                            priority: user.role.priority
                          } : null}
                          className="w-full"
                        />
                      </div>
                      <div className="flex space-x-3">
                        <button
                          onClick={() => handleValidateUser(u.id, null)}
                          disabled={loading}
                          className="flex-1 bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white px-4 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                        >
                          <span>✓</span>
                          <span>Valider avec rôle par défaut</span>
                        </button>
                        <button
                          onClick={() => openRejectModal(u)}
                          disabled={loading}
                          className="flex-1 bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white px-4 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                        >
                          <span>✕</span>
                          <span>Rejeter</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'tickets' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1">
              <div className="bg-card-bg rounded-xl shadow-lg border border-border-default">
                <div className="p-4 border-b border-border-default">
                  <h3 className="text-lg font-bold text-text-primary">Tous les tickets</h3>
                  <p className="text-sm text-text-muted mt-1">{tickets.length} ticket{tickets.length > 1 ? 's' : ''}</p>
                </div>
                <div className="max-h-[calc(100vh-250px)] overflow-y-auto">
                  {tickets.length === 0 ? (
                    <div className="p-8 text-center">
                      <svg className="w-16 h-16 mx-auto text-text-secondary mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <p className="text-text-muted">Aucun ticket pour le moment</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border-default">
                      {tickets.map((ticket) => (
                        <div
                          key={ticket.id}
                          onClick={() => handleSelectTicket(ticket.id)}
                          className={`p-4 cursor-pointer transition-all hover:bg-card-bg ${
                            selectedTicket?.id === ticket.id
                              ? 'bg-blue-50 bg-blue-900/20 border-l-4 border-blue-500'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <span className={`px-2 py-1 rounded text-xs font-semibold ${
                                  ticket.category === 'bug' ? 'bg-red-100 bg-red-900/30 text-red-700 text-red-300' :
                                  ticket.category === 'question' ? 'bg-blue-100 bg-blue-900/30 text-blue-700 text-blue-300' :
                                  'bg-card-bg bg-gray-700 text-text-secondary'
                                }`}>
                                  {getCategoryLabel(ticket.category)}
                                </span>
                                <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusColor(ticket.status)}`}>
                                  {getStatusLabel(ticket.status)}
                                </span>
                              </div>
                              <h4 className="font-bold text-text-primary text-sm mb-2 truncate">
                                {ticket.title}
                              </h4>
                            </div>
                          </div>
                          <p className="text-xs text-text-secondary line-clamp-2 mb-2">
                            {ticket.description}
                          </p>
                          <div className="flex items-center justify-between text-xs text-text-muted">
                            <span>Créé par: <strong className="text-text-secondary">{ticket.user ? ticket.user.username : 'Utilisateur supprimé'}</strong></span>
                            <span>{new Date(ticket.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2">
              {selectedTicket ? (
                <div className="bg-card-bg rounded-xl shadow-lg border border-border-default">
                  {/* En-tête du ticket */}
                  <div className="p-6 border-b border-border-default">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-3 flex-wrap">
                          <span className={`px-3 py-1 rounded-full text-sm font-semibold ${getStatusColor(selectedTicket.status)}`}>
                            {getStatusLabel(selectedTicket.status)}
                          </span>
                          <StatusSelect
                            value={selectedTicket.status as 'open' | 'in_progress' | 'closed'}
                            onChange={(status) => handleChangeTicketStatus(selectedTicket.id, status)}
                            disabled={loading}
                          />
                          {selectedTicket.category && (
                            <span className={`px-3 py-1 rounded text-sm font-medium ${
                              selectedTicket.category === 'bug' ? 'bg-red-100 bg-red-900/30 text-red-700 text-red-300' :
                              selectedTicket.category === 'question' ? 'bg-blue-100 bg-blue-900/30 text-blue-700 text-blue-300' :
                              'bg-card-bg bg-gray-700 text-text-secondary'
                            }`}>
                              {getCategoryLabel(selectedTicket.category)}
                            </span>
                          )}
                          {user?.role && hasPermission(user.role, 'ticket', 'delete') && (
                            <button
                              onClick={() => openDeleteTicketModal(selectedTicket)}
                              className="ml-auto px-4 py-2 bg-red-600 hover:bg-red-700 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg flex items-center gap-2"
                              disabled={loading}
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              Supprimer
                            </button>
                          )}
                        </div>
                        <h2 className="text-2xl font-bold text-text-primary mb-3">{selectedTicket.title}</h2>
                        <div className="flex items-center gap-4 text-sm text-text-secondary">
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            <span>Créé par: <strong className="text-text-primary text-gray-200">{selectedTicket.user ? selectedTicket.user.username : 'Utilisateur supprimé'}</strong></span>
                          </div>
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <span>{new Date(selectedTicket.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div className="p-6 border-b border-border-default">
                    <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-3">Description</h3>
                    <p className="text-text-secondary whitespace-pre-wrap leading-relaxed">{selectedTicket.description}</p>
                  </div>

                  {/* Messages */}
                  <div className="p-6">
                    <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-4">
                      Messages ({selectedTicket.messages.length})
                    </h3>
                    <div className="space-y-4 max-h-[400px] overflow-y-auto mb-6 pr-2">
                      {selectedTicket.messages.length === 0 ? (
                        <div className="text-center py-8 text-text-muted">
                          <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                          </svg>
                          <p>Aucun message pour le moment</p>
                        </div>
                      ) : (
                        selectedTicket.messages.map((msg) => {
                          const isCreator = selectedTicket.createdBy && msg.authorId === selectedTicket.createdBy;
                          const isStaff = msg.author && msg.author.role && canAccessAdmin(msg.author.role) && !isCreator; // Staff mais pas créateur
                          const authorName = msg.author?.username || 'Utilisateur inconnu';

                          return (
                            <div key={msg.id} className={`p-4 rounded-lg ${
                              isCreator
                                ? 'bg-green-50 bg-green-900/20 border-l-4 border-green-500'
                                : isStaff
                                ? 'bg-blue-50 bg-blue-900/20 border-l-4 border-blue-500'
                                : 'bg-card-bg border-l-4 border-border-default border-gray-600'
                            }`}>
                              <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                  <span className={`font-semibold text-sm ${
                                    isCreator
                                      ? 'text-green-700 text-green-300'
                                      : isStaff
                                      ? 'text-blue-700 text-blue-300'
                                      : 'text-text-secondary'
                                  }`}>
                                    {authorName}
                                  </span>
                                  {isCreator && <TicketBadge type="CREATEUR" />}
                                  {isStaff && <TicketBadge type="STAFF" />}
                                </div>
                                <span className="text-xs text-text-muted">
                                  {new Date(msg.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <p className="text-text-secondary whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Formulaire d'envoi de message */}
                    {selectedTicket && selectedTicket.status === 'closed' ? (
                      <div className="bg-card-bg rounded-lg p-4 text-center border border-border-default">
                        <svg className="w-8 h-8 mx-auto text-text-secondary mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                        <p className="text-text-secondary font-medium">Ce ticket est fermé. Aucun message ne peut être ajouté.</p>
                      </div>
                    ) : (
                      <form onSubmit={handleSendMessage} className="space-y-3">
                        <textarea
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          placeholder="Répondre au ticket..."
                          className="w-full px-4 py-3 border-2 border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-holden-darker/50 text-white transition-all resize-none"
                          rows={4}
                          required
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={loading || !message.trim()}
                            className="bg-blue-600 hover:bg-blue-700 bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                          >
                            {loading ? (
                              <>
                                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                Envoi...
                              </>
                            ) : (
                              <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                                </svg>
                                Envoyer
                              </>
                            )}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-card-bg rounded-xl shadow-lg border border-border-default p-12 text-center">
                  <svg className="w-20 h-20 mx-auto text-text-secondary mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-text-muted text-lg">Sélectionnez un ticket pour voir les détails</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal de confirmation de suppression de ticket */}
        {showDeleteTicketModal && ticketToDelete && (
          <Modal
            isOpen={showDeleteTicketModal}
            onClose={() => {
              setShowDeleteTicketModal(false);
              setTicketToDelete(null);
            }}
            title="🗑️ Supprimer un ticket"
          >
            <div className="space-y-4">
              <p className="text-text-secondary">
                Êtes-vous sûr de vouloir supprimer définitivement le ticket <strong>"{ticketToDelete.title}"</strong> ?
              </p>
              <p className="text-sm text-red-600 text-red-400 font-medium">
                ⚠️ Cette action est irréversible. Tous les messages associés seront également supprimés.
              </p>
              <div className="flex space-x-3 pt-4">
                <button
                  onClick={handleDeleteTicket}
                  disabled={loading}
                  className="flex-1 bg-red-600 hover:bg-red-700 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? 'Suppression...' : 'Supprimer'}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteTicketModal(false);
                    setTicketToDelete(null);
                  }}
                  className="bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 px-4 py-2 rounded-lg font-semibold transition-all duration-200"
                >
                  Annuler
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Modal de configuration des seuils d'alerte */}
        {showThresholdModal && (
          <Modal
            isOpen={showThresholdModal}
            onClose={() => {
              setShowThresholdModal(false);
            }}
            title="⚙️ Configuration des Seuils d'Alerte"
            size="large"
          >
            <div className="space-y-4">
              {localThresholds.length === 0 ? (
                <p className="text-text-secondary">Chargement des seuils...</p>
              ) : (
                <div className="space-y-4 max-h-96 overflow-y-auto">
                  {localThresholds.map((threshold) => (
                    <div key={threshold.id} className="border border-border-default rounded-lg p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <h4 className="font-semibold text-text-primary">
                            {threshold.type === 'system' ? 'Système' : threshold.type === 'server' ? 'Serveur' : 'Bot'} - {threshold.metric}
                          </h4>
                          <p className="text-sm text-text-muted">
                            {threshold.metric === 'cpu' && 'Utilisation CPU (%)'}
                            {threshold.metric === 'memory' && 'Utilisation RAM (%)'}
                            {threshold.metric === 'disk' && 'Utilisation Disque (%)'}
                            {threshold.metric === 'offline_duration' && 'Durée hors ligne (secondes)'}
                            {threshold.metric === 'restart_count' && 'Nombre de redémarrages'}
                          </p>
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={threshold.enabled}
                            onChange={(e) => handleUpdateThresholdLocal(threshold.id, { enabled: e.target.checked })}
                            className="w-5 h-5 text-indigo-600 rounded"
                          />
                          <span className="text-sm text-text-secondary">Activé</span>
                        </label>
                      </div>
                      {threshold.enabled && (
                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-text-secondary mb-1">
                              Seuil Warning
                            </label>
                            <input
                              type="number"
                              value={threshold.warning}
                              onChange={(e) => handleUpdateThresholdLocal(threshold.id, { warning: parseFloat(e.target.value) })}
                              className="w-full px-3 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                              step="0.1"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-text-secondary mb-1">
                              Seuil Critical
                            </label>
                            <input
                              type="number"
                              value={threshold.critical}
                              onChange={(e) => handleUpdateThresholdLocal(threshold.id, { critical: parseFloat(e.target.value) })}
                              className="w-full px-3 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                              step="0.1"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-text-secondary mb-1">
                              Durée (secondes)
                            </label>
                            <input
                              type="number"
                              value={threshold.duration}
                              onChange={(e) => handleUpdateThresholdLocal(threshold.id, { duration: parseInt(e.target.value) })}
                              className="w-full px-3 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-3 pt-4 border-t border-border-default">
                <button
                  onClick={() => {
                    setLocalThresholds([]);
                    setShowThresholdModal(false);
                  }}
                  className="px-6 py-2 bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 rounded-lg font-semibold transition-all"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSaveThresholds}
                  disabled={loadingAlerts}
                  className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg font-semibold transition-all disabled:opacity-50"
                >
                  {loadingAlerts ? 'Sauvegarde...' : 'Valider'}
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Tab Content: Audit Log */}
        {activeTab === 'audit' && user.role && hasPermission(user.role, 'audit', 'view') && (
          <div className="space-y-6">
            {/* Header */}
            <div className="bg-gradient-to-r from-amber-500 to-amber-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold">Journal d'Audit</h2>
                  <p className="text-amber-100 text-sm mt-1">
                    Consultez toutes les actions effectuées dans le système
                  </p>
                </div>
              </div>
            </div>

            {/* Audit Log Table */}
            <AuditLogTable />
          </div>
        )}

        {/* Tab Content: Alertes */}
        {activeTab === 'alerts' && user?.role && hasPermission(user.role, 'alert', 'view') && (
          <div className="space-y-6">
            {/* Header */}
            <div className="bg-gradient-to-r from-red-500 to-red-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold">Système d'Alertes</h2>
                  <p className="text-red-100 text-sm mt-1">
                    Surveillez les problèmes critiques du système
                  </p>
                </div>
                {alertStats && (
                  <div className="flex gap-4">
                    <div className="bg-white/20 backdrop-blur-sm rounded-lg px-4 py-2 border border-white/30">
                      <div className="text-xs text-red-100">Non résolues</div>
                      <div className="text-2xl font-bold">{alertStats.unresolved}</div>
                    </div>
                    <div className="bg-white/20 backdrop-blur-sm rounded-lg px-4 py-2 border border-white/30">
                      <div className="text-xs text-red-100">Critiques</div>
                      <div className="text-2xl font-bold">{alertStats.critical}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Filtres */}
            <div className="bg-card-bg rounded-xl shadow-lg border border-border-default p-4">
              <div className="flex flex-wrap gap-4 items-center">
                <select
                  value={alertFilters.resolved === undefined ? '' : alertFilters.resolved.toString()}
                  onChange={(e) => setAlertFilters({ ...alertFilters, resolved: e.target.value === '' ? undefined : e.target.value === 'true' })}
                  className="px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                >
                  <option value="">Toutes les alertes</option>
                  <option value="false">Non résolues</option>
                  <option value="true">Résolues</option>
                </select>
                <select
                  value={alertFilters.type}
                  onChange={(e) => setAlertFilters({ ...alertFilters, type: e.target.value })}
                  className="px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                >
                  <option value="">Tous les types</option>
                  <option value="system">Système</option>
                  <option value="server">Serveur</option>
                  <option value="bot">Bot</option>
                </select>
                <select
                  value={alertFilters.severity}
                  onChange={(e) => setAlertFilters({ ...alertFilters, severity: e.target.value })}
                  className="px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                >
                  <option value="">Toutes les sévérités</option>
                  <option value="critical">Critique</option>
                  <option value="warning">Avertissement</option>
                  <option value="info">Info</option>
                </select>
                {user.role && hasPermission(user.role, 'alert', 'configure') && !isDemoSession(user) && (
                  <button
                    onClick={async () => {
                      await loadThresholds();
                      setShowThresholdModal(true);
                    }}
                    className="ml-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg font-semibold transition-all"
                  >
                    ⚙️ Configurer les seuils
                  </button>
                )}
              </div>
            </div>

            {/* Liste des alertes */}
            <div className="bg-card-bg rounded-xl shadow-lg border border-border-default">
              {loadingAlerts ? (
                <div className="p-12 text-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-500 mx-auto"></div>
                  <p className="mt-4 text-text-secondary">Chargement des alertes...</p>
                </div>
              ) : alerts.length === 0 ? (
                <div className="p-12 text-center">
                  <svg className="w-20 h-20 mx-auto text-text-secondary mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-text-muted text-lg">Aucune alerte</p>
                </div>
              ) : (
                <div className="divide-y divide-border-default">
                  {alerts.map((alert) => {
                    const severityColors = {
                      critical: 'bg-red-100 bg-red-900/30 border-red-500 text-red-800 text-red-200',
                      warning: 'bg-yellow-100 bg-yellow-900/30 border-yellow-500 text-yellow-800 text-yellow-200',
                      info: 'bg-blue-100 bg-blue-900/30 border-blue-500 text-blue-800 text-blue-200'
                    };
                    const severityIcons = {
                      critical: '🔴',
                      warning: '⚠️',
                      info: 'ℹ️'
                    };
                    return (
                      <div
                        key={alert.id}
                        className={`p-6 hover:bg-card-bg transition-colors ${
                          !alert.read ? 'bg-blue-50 bg-blue-900/10' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <span className="text-2xl">{severityIcons[alert.severity]}</span>
                              <span className={`px-3 py-1 rounded-full text-sm font-semibold border-2 ${severityColors[alert.severity]}`}>
                                {alert.severity === 'critical' ? 'Critique' : alert.severity === 'warning' ? 'Avertissement' : 'Info'}
                              </span>
                              <span className="px-3 py-1 rounded text-sm bg-card-bg text-text-secondary">
                                {alert.type === 'system' ? 'Système' : alert.type === 'server' ? 'Serveur' : 'Bot'}
                              </span>
                              {alert.targetName && (
                                <span className="px-3 py-1 rounded text-sm bg-purple-100 bg-purple-900/30 text-purple-700 text-purple-300">
                                  {alert.targetName}
                                </span>
                              )}
                              {alert.resolved && (
                                <span className="px-3 py-1 rounded-full text-sm bg-green-100 bg-green-900/30 text-green-700 text-green-300">
                                  ✓ Résolu
                                </span>
                              )}
                              {!alert.read && (
                                <span className="px-2 py-1 rounded-full text-xs bg-blue-500 text-white">
                                  Nouveau
                                </span>
                              )}
                            </div>
                            <p className="text-text-primary text-gray-200 font-medium mb-2">{alert.message}</p>
                            <div className="flex items-center gap-4 text-sm text-text-muted">
                              <span>{new Date(alert.createdAt).toLocaleString('fr-FR')}</span>
                              {alert.resolved && alert.resolvedByUser && (
                                <span>Résolu par {alert.resolvedByUser.username}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-2 ml-4">
                            {!alert.read && (
                              <button
                                onClick={() => handleMarkAsRead(alert.id)}
                                className="px-3 py-1 text-sm bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-secondary rounded-lg transition-all"
                              >
                                Marquer comme lu
                              </button>
                            )}
                            {!alert.resolved && user?.role && hasPermission(user.role, 'alert', 'resolve') && (
                              <button
                                onClick={() => handleResolveAlert(alert.id)}
                                disabled={loadingAlerts}
                                className="px-4 py-2 bg-green-600 hover:bg-green-700 bg-green-500 hover:bg-green-600 text-white rounded-lg font-semibold transition-all disabled:opacity-50"
                              >
                                Résoudre
                              </button>
                            )}
                            {alert.resolved && user?.role && hasPermission(user.role, 'alert', 'delete') && (
                              <button
                                onClick={() => handleDeleteAlert(alert.id)}
                                disabled={loadingAlerts}
                                className="px-4 py-2 bg-red-600 hover:bg-red-700 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-all disabled:opacity-50"
                                title="Supprimer définitivement"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab Content: Serveurs */}
        {activeTab === 'servers' && user?.role && hasPermission(user.role, 'server', 'admin_view') && (
          <AdminServersTab user={user} showToast={showToast} />
        )}

        {/* Tab Content: Permissions */}
        {activeTab === 'permissions' && user.role && hasPermission(user.role, 'role', 'view_permissions') && (
          <div className="space-y-6">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-500 to-indigo-600 rounded-xl shadow-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold">Gestion des Rôles</h2>
                  <p className="text-indigo-100 text-sm mt-1">
                    Créez et gérez les rôles avec des permissions granulaires
                  </p>
                </div>
                <button
                  onClick={handleCreateRole}
                  disabled={loadingRoles}
                  className="bg-white/20 hover:bg-white/30 backdrop-blur-sm border border-white/30 text-white px-5 py-2.5 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 flex items-center space-x-2 disabled:opacity-50"
                >
                  <span>+</span>
                  <span>Nouveau rôle</span>
                </button>
              </div>
            </div>

            {/* Liste des rôles */}
            {loadingRoles ? (
              <div className="bg-card-bg rounded-xl shadow-lg p-12 text-center">
                <div className="text-4xl mb-4">⏳</div>
                <p className="text-text-secondary">Chargement des rôles...</p>
              </div>
            ) : roles.length === 0 ? (
              <div className="bg-card-bg rounded-xl shadow-lg p-12 text-center">
                <div className="text-6xl mb-4">🔐</div>
                <h3 className="text-xl font-bold text-text-primary mb-2">Aucun rôle</h3>
                <p className="text-text-muted mb-6">Créez votre premier rôle pour commencer</p>
                <button
                  onClick={handleCreateRole}
                  className="bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105"
                >
                  Créer un rôle
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {roles.map((role) => (
                  <div
                    key={role.id}
                    className="bg-card-bg rounded-xl shadow-lg border border-border-default p-6 hover:shadow-xl transition-all duration-200"
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center space-x-3">
                        {role.icon && <span className="text-2xl">{role.icon}</span>}
                        <div>
                          <h3 className="text-lg font-bold text-text-primary">{role.displayName}</h3>
                          <p className="text-xs text-text-muted">Rang: {role.priority}</p>
                        </div>
                      </div>
                      {role.isSystem && (
                        <span className="px-2 py-1 bg-blue-100 bg-blue-900/30 text-blue-800 text-blue-300 text-xs font-semibold rounded">
                          Système
                        </span>
                      )}
                    </div>

                    {role.description && (
                      <p className="text-sm text-text-secondary mb-4">{role.description}</p>
                    )}

                    <div className="flex items-center space-x-2 mb-4">
                      <PremiumBadge
                        role={getPremiumBadgeRoleFromRole(role)}
                        label={getRoleDisplayName(role)}
                        showIcon={true}
                        customColor={role.color}
                        customIcon={role.icon || null}
                      />
                      <span className="text-xs text-text-muted">
                        {role.userCount || 0} utilisateur{role.userCount !== 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-4 border-t border-border-default">
                      <button
                        onClick={async () => {
                          setShowPermissionsPreview(role.id);
                          try {
                            const fullRole = await rolesService.getById(role.id);
                            setPreviewRole(fullRole);
                          } catch (error) {
                            console.error('Erreur lors du chargement des permissions:', error);
                            setPreviewRole(role);
                          }
                        }}
                        className="text-blue-600 text-blue-400 hover:text-blue-700 hover:text-blue-300 text-sm font-medium"
                      >
                        Voir permissions
                      </button>
                      <div className="flex space-x-2">
                        {role.name !== 'founder' && (
                          <>
                            {/* Seul le Fondateur peut modifier le rôle Démo */}
                            {(role.name === 'guest' || role.name === 'demo') && user?.role?.name !== 'founder' ? (
                              <span className="text-xs text-text-muted italic">Réservé au Fondateur</span>
                            ) : (
                              <button
                                onClick={() => handleEditRole(role)}
                                disabled={loadingRoles}
                                className="text-indigo-600 text-indigo-400 hover:text-indigo-700 hover:text-indigo-300 text-sm font-medium disabled:opacity-50"
                              >
                                Modifier
                              </button>
                            )}
                            {role.name !== 'guest' && role.name !== 'demo' && (
                              <button
                                onClick={() => {
                                  setRoleToDuplicate(role);
                                  setShowDuplicateRoleModal(true);
                                }}
                                disabled={loadingRoles}
                                className="text-green-600 text-green-400 hover:text-green-700 hover:text-green-300 text-sm font-medium disabled:opacity-50"
                              >
                                Dupliquer
                              </button>
                            )}
                            {role.name !== 'guest' && role.name !== 'demo' && !role.isSystem && (
                              <button
                                onClick={() => {
                                  setRoleToDelete(role);
                                  setShowDeleteRoleModal(true);
                                }}
                                disabled={loadingRoles || (role.userCount ? role.userCount > 0 : false)}
                                className="text-red-600 text-red-400 hover:text-red-700 hover:text-red-300 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                                title={role.userCount && role.userCount > 0 ? 'Des utilisateurs utilisent ce rôle' : undefined}
                              >
                                Supprimer
                              </button>
                            )}
                          </>
                        )}
                        {role.name === 'founder' && (
                          <span className="text-xs text-text-muted italic">Non modifiable</span>
                        )}
                        {(role.name === 'guest' || role.name === 'demo') && user?.role?.name === 'founder' && (
                          <span className="text-xs text-text-muted italic">Non supprimable</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Modal de création/édition de rôle */}
            {showRoleModal && (
              <Modal
                isOpen={showRoleModal}
                onClose={() => {
                  setShowRoleModal(false);
                  setSelectedRole(null);
                  setShowColorPicker(false);
                  setNewRole({
                    name: '',
                    displayName: '',
                    description: '',
                    color: '#3b82f6',
                    icon: '',
                    priority: 50,
                    permissions: []
                  });
                  setSelectedPermissions(new Set());
                }}
                title={selectedRole ? 'Modifier le rôle' : 'Créer un nouveau rôle'}
                size="xlarge"
              >
                <div className="space-y-6">
                  {/* Informations de base */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-bold text-text-primary">Informations de base</h3>

                    {!selectedRole && (
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">
                          Nom technique (unique) *
                        </label>
                        <input
                          type="text"
                          value={newRole.name}
                          onChange={(e) => setNewRole({ ...newRole, name: e.target.value.toLowerCase().replace(/\s+/g, '-') })}
                          className="w-full px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                          placeholder="ex: support-manager"
                          required
                        />
                        <p className="text-xs text-text-muted mt-1">
                          Identifiant unique (minuscules, tirets autorisés)
                        </p>
                      </div>
                    )}

                    <div>
                      <label className="block text-sm font-semibold text-text-secondary mb-2">
                        Nom d'affichage *
                      </label>
                      <input
                        type="text"
                        value={newRole.displayName}
                        onChange={(e) => setNewRole({ ...newRole, displayName: e.target.value })}
                        className="w-full px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                        placeholder="ex: Gestionnaire Support"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-text-secondary mb-2">
                        Description
                      </label>
                      <textarea
                        value={newRole.description}
                        onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
                        className="w-full px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                        rows={2}
                        placeholder="Description du rôle..."
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">
                          Couleur
                        </label>
                        <div className="flex items-center space-x-2">
                          <div className="relative">
                            <div
                              onClick={() => setShowColorPicker(!showColorPicker)}
                              className="h-12 w-20 rounded-lg border-2 border-border-default cursor-pointer shadow-md hover:shadow-lg transition-shadow"
                              style={{ backgroundColor: newRole.color }}
                            />
                            {showColorPicker && (
                              <div className="absolute top-14 left-0 z-50">
                                <div className="fixed inset-0 -z-10" onClick={() => setShowColorPicker(false)} />
                                <SketchPicker
                                  color={newRole.color}
                                  onChange={(color) => setNewRole({ ...newRole, color: color.hex })}
                                  disableAlpha
                                />
                              </div>
                            )}
                          </div>
                          <input
                            type="text"
                            value={newRole.color}
                            onChange={(e) => setNewRole({ ...newRole, color: e.target.value })}
                            className="flex-1 px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white font-mono"
                            placeholder="#3b82f6"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-text-secondary mb-2">
                          Icône (emoji)
                        </label>
                        <input
                          type="text"
                          value={newRole.icon}
                          onChange={(e) => setNewRole({ ...newRole, icon: e.target.value })}
                          className="w-full px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                          placeholder="👤"
                          maxLength={2}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-text-secondary mb-2">
                        Priorité (Rang)
                      </label>
                      <input
                        type="number"
                        value={newRole.priority}
                        onChange={(e) => setNewRole({ ...newRole, priority: parseInt(e.target.value) || 50 })}
                        className="w-full px-4 py-2 border border-border-default rounded-lg bg-holden-darker/50 text-white"
                        min="1"
                        max="99"
                        required
                      />
                      <p className="text-xs text-text-muted mt-1">
                        Plus le nombre est élevé, plus le rôle est important (1-99)
                      </p>
                    </div>
                  </div>

                  {/* Permissions */}
                  <div className="space-y-4 bg-card-bg/30 rounded-xl p-6 border border-border-default">
                    <h3 className="text-xl font-bold text-text-primary border-b border-border-default pb-3 mb-4">Permissions</h3>
                    <div className="bg-gradient-to-r from-indigo-50 to-purple-50 from-indigo-900/20 to-purple-900/20 rounded-lg p-4 border border-indigo-200 border-indigo-800">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={toggleAllPermissions}
                          className="px-4 py-2 bg-indigo-500 hover:bg-indigo-600 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
                        >
                          {selectedPermissions.has('*:*') ? '✓ Tout décocher' : 'Tout cocher (*:*)'}
                        </button>
                      </div>
                      {selectedPermissions.has('*:*') && (
                        <div className="mt-3 p-3 bg-green-50 bg-green-900/20 border border-green-200 border-green-800 rounded-lg">
                          <p className="text-sm text-green-800 text-green-300">
                            ✓ <strong>Toutes les permissions</strong> - Ce rôle a accès à tout
                          </p>
                        </div>
                      )}
                    </div>

                    {!selectedPermissions.has('*:*') && (
                      <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                        {ALL_PERMISSIONS.map((group) => {
                          const groupPerms = group.permissions.map(p => permissionToString(p));
                          const allSelected = groupPerms.every(p => selectedPermissions.has(p));
                          const someSelected = groupPerms.some(p => selectedPermissions.has(p));

                          return (
                            <div key={group.resource} className="border-2 border-border-default rounded-xl p-5 bg-card-bg/50 hover:border-indigo-300 hover:border-indigo-600 transition-colors">
                              <div className="flex items-center justify-between mb-4 pb-3 border-b border-border-default">
                                <label className="flex items-center space-x-3 cursor-pointer group">
                                  <input
                                    type="checkbox"
                                    checked={allSelected}
                                    ref={(input) => {
                                      if (input) input.indeterminate = someSelected && !allSelected;
                                    }}
                                    onChange={() => toggleGroupPermissions(group.resource)}
                                    className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500 focus:ring-2 cursor-pointer"
                                  />
                                  <span className="font-bold text-lg text-text-primary group-hover:text-indigo-600 group-hover:text-indigo-400 transition-colors">{group.label}</span>
                                </label>
                                <span className="px-3 py-1 bg-indigo-100 bg-indigo-900/30 text-indigo-700 text-indigo-300 rounded-full text-xs font-semibold">
                                  {groupPerms.filter(p => selectedPermissions.has(p)).length}/{groupPerms.length}
                                </span>
                              </div>
                              <div className="ml-8 space-y-2">
                                {group.permissions.map((perm) => {
                                  const permKey = permissionToString(perm);
                                  const isSelected = selectedPermissions.has(permKey);

                                  return (
                                    <label key={permKey} className="flex items-start space-x-3 cursor-pointer hover:bg-card-bg p-3 rounded-lg border border-transparent hover:border-indigo-200 hover:border-indigo-800 transition-all group">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => togglePermission(permKey)}
                                        className="w-5 h-5 text-indigo-600 rounded focus:ring-indigo-500 focus:ring-2 cursor-pointer mt-0.5"
                                      />
                                      <div className="flex-1">
                                        <span className="text-sm font-medium text-text-secondary group-hover:text-indigo-600 group-hover:text-indigo-400 transition-colors">{perm.label}</span>
                                        {perm.description && (
                                          <p className="text-xs text-text-muted mt-1">{perm.description}</p>
                                        )}
                                      </div>
                                      {isSelected && (
                                        <span className="text-green-500 text-sm">✓</span>
                                      )}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Boutons */}
                  <div className="flex space-x-3 pt-4 border-t border-border-default">
                    <button
                      onClick={handleSaveRole}
                      disabled={loadingRoles || !newRole.name || !newRole.displayName}
                      className="flex-1 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {loadingRoles ? 'Sauvegarde...' : selectedRole ? 'Modifier le rôle' : 'Créer le rôle'}
                    </button>
                    <button
                      onClick={() => {
                        setShowRoleModal(false);
                        setSelectedRole(null);
                        setNewRole({
                          name: '',
                          displayName: '',
                          description: '',
                          color: '#3b82f6',
                          icon: '',
                          priority: 50,
                          permissions: []
                        });
                        setSelectedPermissions(new Set());
                      }}
                      className="bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 px-6 py-3 rounded-lg font-semibold transition-all duration-200"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              </Modal>
            )}

            {/* Modal de prévisualisation des permissions */}
            {showPermissionsPreview && (
              <Modal
                isOpen={!!showPermissionsPreview}
                onClose={() => {
                  setShowPermissionsPreview(null);
                  setPreviewRole(null);
                }}
                title="Permissions du rôle"
              >
                {previewRole ? (
                  previewRole.hasAllPermissions ? (
                    <div className="p-4 bg-green-50 bg-green-900/20 border border-green-200 border-green-800 rounded-lg">
                      <p className="text-sm text-green-800 text-green-300">
                        ✓ <strong>Toutes les permissions (*:*)</strong>
                      </p>
                    </div>
                  ) : previewRole.permissions && previewRole.permissions.length > 0 ? (
                    <div className="space-y-4 max-h-96 overflow-y-auto">
                      {ALL_PERMISSIONS.map((group) => {
                        const groupPerms = previewRole.permissions?.filter(p => {
                          const permKey = p.targetId ? `${p.resource}:${p.action}:${p.targetId}` : `${p.resource}:${p.action}`;
                          return group.permissions.some(gp => {
                            const gpKey = permissionToString(gp);
                            return gpKey === permKey;
                          });
                        }) || [];

                        if (groupPerms.length === 0) return null;

                        return (
                          <div key={group.resource} className="border border-border-default rounded-lg p-4">
                            <h4 className="font-semibold text-text-primary mb-2">{group.label}</h4>
                            <ul className="space-y-1">
                              {groupPerms.map((perm) => {
                                const permKey = perm.targetId ? `${perm.resource}:${perm.action}:${perm.targetId}` : `${perm.resource}:${perm.action}`;
                                const permData = group.permissions.find(p => permissionToString(p) === permKey);
                                return (
                                  <li key={perm.id} className="text-sm text-text-secondary flex items-center space-x-2">
                                    <span className="text-green-500">✓</span>
                                    <span>{permData?.label || `${perm.resource}:${perm.action}`}</span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-text-muted">
                      <p>Aucune permission configurée pour ce rôle</p>
                    </div>
                  )
                ) : (
                  <div className="p-4 text-center text-text-muted">
                    <p>Rôle non trouvé</p>
                  </div>
                )}
              </Modal>
            )}

            {/* Modal de confirmation de suppression */}
            {showDeleteRoleModal && roleToDelete && (
              <Modal
                isOpen={showDeleteRoleModal}
                onClose={() => {
                  setShowDeleteRoleModal(false);
                  setRoleToDelete(null);
                }}
                title="Supprimer le rôle"
              >
                <div className="space-y-4">
                  <p className="text-text-secondary">
                    Êtes-vous sûr de vouloir supprimer le rôle <strong>{roleToDelete.displayName}</strong> ?
                  </p>
                  <p className="text-sm text-text-muted">
                    Aucun utilisateur n’est assigné à ce rôle. Vous pouvez le supprimer en toute sécurité.
                  </p>
                  <div className="flex space-x-3">
                    <button
                      onClick={handleDeleteRole}
                      disabled={loadingRoles || (roleToDelete.userCount ? roleToDelete.userCount > 0 : false)}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Supprimer
                    </button>
                    <button
                      onClick={() => {
                        setShowDeleteRoleModal(false);
                        setRoleToDelete(null);
                      }}
                      className="bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 px-4 py-2 rounded-lg font-semibold transition-all duration-200"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              </Modal>
            )}

            {/* Modal de duplication */}
            {showDuplicateRoleModal && roleToDuplicate && (
              <Modal
                isOpen={showDuplicateRoleModal}
                onClose={() => {
                  setShowDuplicateRoleModal(false);
                  setRoleToDuplicate(null);
                }}
                title="Dupliquer le rôle"
              >
                <div className="space-y-4">
                  <p className="text-text-secondary">
                    Le rôle <strong>{roleToDuplicate.displayName}</strong> sera dupliqué avec un nouveau nom.
                  </p>
                  <div className="flex space-x-3">
                    <button
                      onClick={handleDuplicateRole}
                      disabled={loadingRoles}
                      className="flex-1 bg-green-500 hover:bg-green-600 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 disabled:opacity-50"
                    >
                      {loadingRoles ? 'Duplication...' : 'Dupliquer'}
                    </button>
                    <button
                      onClick={() => {
                        setShowDuplicateRoleModal(false);
                        setRoleToDuplicate(null);
                      }}
                      className="bg-v2-dark hover:bg-holden-light/20 hover:bg-holden-light/30 text-text-primary text-gray-200 px-4 py-2 rounded-lg font-semibold transition-all duration-200"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              </Modal>
            )}
          </div>
        )}

        {/* Tab Content: Monitoring */}
        {activeTab === 'monitoring' && user.role && hasPermission(user.role, 'monitoring', 'view') && (
          <div className="space-y-6">
            {loadingStats ? (
              <div
                key="loading"
                className="bg-card-bg rounded-xl shadow-lg border border-border-default p-12 text-center"
              >
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-holden-accent mx-auto"></div>
                <p className="mt-4 text-text-secondary">Chargement des statistiques...</p>
              </div>
            ) : stats ? (
              <Fragment key="stats">
                {/* Statistiques générales */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-lg p-6 text-white hover:shadow-xl transition-all transform hover:scale-105">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-blue-100 text-sm font-medium">Total visites</p>
                        <p className="text-3xl font-bold mt-2">{stats.visits.total.toLocaleString()}</p>
                      </div>
                      <div className="text-5xl opacity-80">📊</div>
                    </div>
                  </div>
                  <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl shadow-lg p-6 text-white hover:shadow-xl transition-all transform hover:scale-105">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-purple-100 text-sm font-medium">Visiteurs uniques</p>
                        <p className="text-3xl font-bold mt-2">{stats.visitors.totalUnique.toLocaleString()}</p>
                      </div>
                      <div className="text-5xl opacity-80">👥</div>
                    </div>
                  </div>
                  <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl shadow-lg p-6 text-white hover:shadow-xl transition-all transform hover:scale-105">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-green-100 text-sm font-medium">Utilisateurs totaux</p>
                        <p className="text-3xl font-bold mt-2">{stats.users.total}</p>
                      </div>
                      <div className="text-5xl opacity-80">👤</div>
                    </div>
                  </div>
                  <div className="bg-gradient-to-br from-cyan-500 to-cyan-600 rounded-xl shadow-lg p-6 text-white hover:shadow-xl transition-all transform hover:scale-105">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-cyan-100 text-sm font-medium">Utilisateurs actifs</p>
                        <p className="text-3xl font-bold mt-2">{stats.users.active}</p>
                      </div>
                      <div className="text-5xl opacity-80">✅</div>
                    </div>
                  </div>
                </div>

                {/* Statistiques par période */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-card-bg rounded-xl shadow-lg border-2 border-yellow-200 border-yellow-800/30 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-text-primary">Aujourd'hui</h3>
                      <span className="text-2xl">📅</span>
                    </div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visites</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visits.today}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visiteurs uniques</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visitors.uniqueToday}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Nouveaux comptes</span>
                        <span className="font-bold text-xl text-text-primary">{stats.users.registrationsToday}</span>
                      </div>
                    </div>
                  </div>
                  <div className="bg-card-bg rounded-xl shadow-lg border-2 border-blue-200 border-blue-800/30 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-text-primary">Cette semaine</h3>
                      <span className="text-2xl">📆</span>
                    </div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visites</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visits.week}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visiteurs uniques</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visitors.uniqueWeek}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Nouveaux comptes</span>
                        <span className="font-bold text-xl text-text-primary">{stats.users.registrationsWeek}</span>
                      </div>
                    </div>
                  </div>
                  <div className="bg-card-bg rounded-xl shadow-lg border-2 border-green-200 border-green-800/30 p-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-bold text-text-primary">Ce mois</h3>
                      <span className="text-2xl">🗓️</span>
                    </div>
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visites</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visits.month}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Visiteurs uniques</span>
                        <span className="font-bold text-xl text-text-primary">{stats.visitors.uniqueMonth}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 bg-card-bg rounded-lg">
                        <span className="text-text-secondary font-medium">Nouveaux comptes</span>
                        <span className="font-bold text-xl text-text-primary">{stats.users.registrationsMonth}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Histogramme des visites par jour - Axe Y gradué, lignes de rappel */}
                <div className="bg-card-bg rounded-xl shadow-lg p-6 border-2 border-border-default">
                  <h3 className="text-lg font-bold text-text-primary mb-4">Visites par jour (7 derniers jours)</h3>
                  {(() => {
                    const byDay = stats.visits.byDay || [];
                    if (byDay.length === 0) {
                      return <p className="text-text-muted text-sm">Aucune donnée disponible</p>;
                    }
                    const peak = Math.max(...byDay.map((d: any) => d.count), 1);
                    const niceMax = Math.ceil((peak * 1.05) / 50) * 50 || 50;
                    const step = Math.max(1, Math.round(niceMax / 4));
                    const ticks: number[] = [];
                    for (let i = 0; i <= niceMax; i += step) ticks.push(i);
                    if (ticks[ticks.length - 1] !== niceMax) ticks.push(niceMax);
                    const now = new Date();
                    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    const dayNames = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
                    const formatDayLabel = (dateStr: string) => {
                      const d = new Date(dateStr + 'T00:00:00Z');
                      const dayName = dayNames[d.getUTCDay()];
                      const day = String(d.getUTCDate()).padStart(2, '0');
                      const month = String(d.getUTCMonth() + 1).padStart(2, '0');
                      return { dayName, date: `${day}/${month}` };
                    };
                    const chartHeight = 180;
                    return (
                      <div className="flex gap-3">
                        <div className="flex flex-col justify-between shrink-0" style={{ width: '36px', height: `${chartHeight}px` }}>
                          <span className="text-[10px] text-gray-500 text-text-muted font-medium">Vues</span>
                          <div className="flex-1 flex flex-col justify-between py-0.5">
                            {[...ticks].reverse().map((t) => (
                              <span key={t} className="text-[10px] text-gray-500 text-text-muted tabular-nums leading-none">{t}</span>
                            ))}
                          </div>
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col">
                          <div className="relative flex-shrink-0" style={{ height: `${chartHeight}px` }}>
                            {ticks.filter((t) => t > 0).map((t) => (
                              <div
                                key={t}
                                className="absolute left-0 right-0 border-t border-gray-500/10 dark:border-gray-400/10"
                                style={{ bottom: `${(t / niceMax) * 100}%` }}
                              />
                            ))}
                            <div className="absolute inset-0 flex items-end justify-between gap-2 pb-5">
                            {byDay.map((day: any, index: number) => {
                              const heightPct = niceMax > 0 ? (day.count / niceMax) * 100 : 0;
                              const isToday = day.date === todayStr;
                              return (
                                <div key={index} className="flex-1 flex flex-col items-center min-w-0 h-full">
                                  <div className="flex-1 w-full flex flex-col justify-end min-h-0">
                                    <div
                                      className={`w-full rounded-t transition-all duration-500 ${
                                        isToday ? 'shadow-[0_0_16px_rgba(59,130,246,0.7)]' : ''
                                      }`}
                                      style={{
                                        height: `${Math.max(heightPct, 0.5)}%`,
                                        background: 'linear-gradient(180deg, #93c5fd 0%, #60a5fa 50%, #3b82f6 100%)'
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                            </div>
                          </div>
                          <div className="flex justify-between gap-2 pt-2 flex-shrink-0">
                            {byDay.map((day: any, index: number) => {
                              const { dayName, date } = formatDayLabel(day.date);
                              return (
                                <div key={index} className="flex-1 flex flex-col items-center min-w-0 gap-0.5">
                                  <div className="flex flex-col items-center">
                                    <span className="text-[10px] font-semibold text-text-secondary text-center leading-tight">{dayName}</span>
                                    <span className="text-[10px] font-semibold text-text-secondary text-center leading-tight">{date}</span>
                                  </div>
                                  <span className="text-xs font-bold text-text-primary tabular-nums">{day.count}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                    {/* Top pages visitées */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-card-bg rounded-xl shadow-lg p-6 border-2 border-border-default">
                    <h3 className="text-lg font-bold text-text-primary mb-4">Pages les plus visitées</h3>
                    <div className="space-y-2">
                      {stats.visits.byPath && stats.visits.byPath.length > 0 ? (
                        [...stats.visits.byPath]
                          .sort((a: any, b: any) => b.count - a.count)
                          .map((item: any, index: number) => (
                            <div key={index} className="flex justify-between items-center p-2 bg-card-bg rounded">
                              <span className="text-sm text-text-secondary">{getPageName(item.path)}</span>
                              <span className="text-sm font-semibold text-text-primary">{item.count}</span>
                            </div>
                          ))
                      ) : (
                        <p className="text-text-muted text-sm">Aucune donnée disponible</p>
                      )}
                    </div>
                  </div>

                      {/* Top utilisateurs */}
                      <div className="bg-card-bg rounded-xl shadow-lg p-6 border-2 border-border-default">
                    <h3 className="text-lg font-bold text-text-primary mb-4">Top utilisateurs (visites)</h3>
                    <div className="space-y-2">
                      {stats.visitors.topUsers && stats.visitors.topUsers.length > 0 ? (
                        [...stats.visitors.topUsers]
                          .sort((a: any, b: any) => b.visits - a.visits)
                          .map((item: any, index: number) => (
                            <div key={index} className="flex justify-between items-center p-2 bg-card-bg rounded">
                              <span className="text-sm text-text-secondary">{item.user.username}</span>
                              <span className="text-sm font-semibold text-text-primary">{item.visits}</span>
                            </div>
                          ))
                      ) : (
                        <p className="text-text-muted text-sm">Aucune donnée disponible</p>
                      )}
                    </div>
                  </div>
                </div>
              </Fragment>
            ) : (
              <div
                key="no-stats"
                className="bg-card-bg rounded-lg shadow-lg p-12 text-center"
              >
                <p className="text-text-muted">Aucune statistique disponible</p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal de confirmation de bannissement */}
      <Modal
        isOpen={showBanModal}
        onClose={() => {
          setShowBanModal(false);
          setUserToBan(null);
        }}
        title="🔨 Bannir un utilisateur"
      >
        {userToBan && (
          <div className="space-y-4">
            <div className="p-3 bg-orange-50 bg-orange-900/20 rounded-lg border border-orange-200 border-orange-800">
              <p className="text-sm font-medium text-orange-700 text-orange-300 mb-2">Attention !</p>
              <p className="text-sm text-orange-600 text-orange-400">
                Vous êtes sur le point de bannir l'utilisateur <strong>{userToBan.username}</strong> ({userToBan.email}).
              </p>
              <p className="text-xs text-orange-500 text-orange-500 mt-2">
                L'utilisateur ne pourra plus se connecter jusqu'à ce qu'il soit débanni par un administrateur.
              </p>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={handleBanUser}
                disabled={loading}
                className="flex-1 bg-orange-500/20 hover:bg-orange-500/30 bg-orange-600/20 hover:bg-orange-600/30 backdrop-blur-sm border border-orange-400/30 border-orange-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50"
              >
                {loading ? 'Bannissement...' : 'Confirmer le bannissement'}
              </button>
              <button
                onClick={() => {
                  setShowBanModal(false);
                  setUserToBan(null);
                }}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de confirmation de débannissement */}
      <Modal
        isOpen={showUnbanModal}
        onClose={() => {
          setShowUnbanModal(false);
          setUserToUnban(null);
        }}
        title="✅ Débannir un utilisateur"
      >
        {userToUnban && (
          <div className="space-y-4">
            <div className="p-3 bg-green-50 bg-green-900/20 rounded-lg border border-green-200 border-green-800">
              <p className="text-sm font-medium text-green-700 text-green-300 mb-2">Confirmation</p>
              <p className="text-sm text-green-600 text-green-400">
                Vous êtes sur le point de débannir l'utilisateur <strong>{userToUnban.username}</strong> ({userToUnban.email}).
              </p>
              <p className="text-xs text-green-500 text-green-500 mt-2">
                L'utilisateur pourra à nouveau se connecter après cette action.
              </p>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={handleUnbanUser}
                disabled={loading}
                className="flex-1 bg-green-500/20 hover:bg-green-500/30 bg-green-600/20 hover:bg-green-600/30 backdrop-blur-sm border border-green-400/30 border-green-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50"
              >
                {loading ? 'Débannissement...' : 'Confirmer le débannissement'}
              </button>
              <button
                onClick={() => {
                  setShowUnbanModal(false);
                  setUserToUnban(null);
                }}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de confirmation de suppression */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setUserToDelete(null);
        }}
        title="🗑️ Supprimer un utilisateur"
      >
        {userToDelete && (
          <div className="space-y-4">
            <div className="p-3 bg-red-50 bg-red-900/20 rounded-lg border border-red-200 border-red-800">
              <p className="text-sm font-medium text-red-700 text-red-300 mb-2">Attention !</p>
              <p className="text-sm text-red-600 text-red-400">
                Vous êtes sur le point de supprimer définitivement le compte de <strong>{userToDelete.username}</strong> ({userToDelete.email}).
              </p>
              <p className="text-xs text-red-500 text-red-500 mt-2">
                Cette action est irréversible. Tous les tickets associés à cet utilisateur seront également supprimés.
              </p>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={handleDeleteUser}
                disabled={loading}
                className="flex-1 bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50"
              >
                {loading ? 'Suppression...' : 'Confirmer la suppression'}
              </button>
              <button
                onClick={() => {
                  setShowDeleteModal(false);
                  setUserToDelete(null);
                }}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de confirmation de rejet */}
      <Modal
        isOpen={showRejectModal}
        onClose={() => {
          setShowRejectModal(false);
          setUserToReject(null);
        }}
        title="🚫 Rejeter un compte"
      >
        {userToReject && (
          <div>
            <p className="text-text-secondary mb-4">
              Vous êtes sur le point de rejeter définitivement le compte de <strong>{userToReject.username}</strong> ({userToReject.email}).
            </p>
            <p className="text-sm text-text-secondary mb-6">
              Cette action est irréversible. Le compte sera supprimé et l'utilisateur ne pourra plus se connecter.
            </p>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={handleRejectUser}
                disabled={loading}
                className="flex-1 bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50"
              >
                {loading ? 'Rejet...' : 'Confirmer le rejet'}
              </button>
              <button
                onClick={() => {
                  setShowRejectModal(false);
                  setUserToReject(null);
                }}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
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
