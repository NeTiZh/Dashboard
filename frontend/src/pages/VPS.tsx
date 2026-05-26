import { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { usePageReady } from '../contexts/PageReadyContext';
import { useToast } from '../contexts/ToastContext';
import { hasPermission } from '../utils/rolePermissions';
import { metricsService, type DiskAnalysisResponse } from '../services/metricsService';
import { sshService } from '../services/sshService';
import Header from '../components/Header';
import Modal from '../components/Modal';
import { io, Socket } from 'socket.io-client';
import { SOCKET_URL } from '../config/api';
import Convert from 'ansi-to-html';
import { ANSI_COLORS_DARK_THEME } from '../constants/ansiColors';

export default function VPS() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
    return () => cancelAnimationFrame(id);
  }, []);
  usePageReady(ready);
  const [diskAnalysis, setDiskAnalysis] = useState<DiskAnalysisResponse | null>(null);
  const [loadingDiskAnalysis, setLoadingDiskAnalysis] = useState(false);
  const [selectedDirectory, setSelectedDirectory] = useState<string | null>(null);
  const [directoryDetails, setDirectoryDetails] = useState<any>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showDirectoryModal, setShowDirectoryModal] = useState(false);
  const [directoryHistory, setDirectoryHistory] = useState<string[]>([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<{ name: string; path: string; type: 'directory' | 'file' } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState<'file' | 'directory'>('file');
  const [createName, setCreateName] = useState('');
  const [creating, setCreating] = useState(false);
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [itemToRename, setItemToRename] = useState<{ name: string; path: string; type: 'directory' | 'file' } | null>(null);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [fileToEdit, setFileToEdit] = useState<{ name: string; path: string } | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [loadingFileContent, setLoadingFileContent] = useState(false);
  const [saving, setSaving] = useState(false);
  
  // Onglets
  const [activeTab, setActiveTab] = useState<'files' | 'console'>('files');
  
  // Console SSH
  const [showSSHConnectModal, setShowSSHConnectModal] = useState(false);
  const [sshUsername, setSshUsername] = useState('ubuntu');
  const [sshPassword, setSshPassword] = useState('');
  const [sshConnecting, setSshConnecting] = useState(false);
  const [sshConnected, setSshConnected] = useState(false);
  const [sshOutput, setSshOutput] = useState<string[]>([]);
  const [sshCommand, setSshCommand] = useState('');
  const [sshSocket, setSshSocket] = useState<Socket | null>(null);
  const [consoleTextColor, setConsoleTextColor] = useState<'green' | 'white' | 'red' | 'yellow' | 'blue' | 'cyan' | 'magenta'>('white');
  
  // Couleurs correspondantes pour le convertisseur ANSI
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
  
  // Fonction pour nettoyer uniquement les codes ANSI de contrôle problématiques
  // IMPORTANT: Ne JAMAIS supprimer les codes de couleur (finissant par 'm') car ils sont nécessaires pour ansi-to-html
  const cleanAnsiControlCodes = (text: string): string => {
    return text
      // Supprimer uniquement les codes de bracketed paste mode (?2004h, ?2004l, ?20041)
      .replace(/\x1b\[\?2004[hl]/g, '')
      .replace(/\x1b\[\?20041/g, '')
      // Supprimer uniquement les codes de positionnement/contrôle spécifiques (H, f, J, K, etc.)
      // MAIS garder TOUS les codes de couleur (finissant par 'm') - ils sont essentiels pour ansi-to-html
      .replace(/\x1b\[[0-9;]*[HJfABCDEFGIKST]/g, '');
    // Ne PAS supprimer les codes de couleur - ansi-to-html en a besoin pour fonctionner
  };
  
  // Créer le convertisseur avec la couleur actuelle
  const ansiConverter = useMemo(() => {
    return new Convert({
      fg: getBaseColor(consoleTextColor),
      bg: '#000000',
      newline: false,
      escapeXML: true,
      stream: false,
      colors: ANSI_COLORS_DARK_THEME
    });
  }, [consoleTextColor]);
  const consoleContainerRef = useRef<HTMLDivElement>(null);
  const consoleInputRef = useRef<HTMLInputElement>(null);
  const userScrolledUpRef = useRef(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTopRef = useRef(0);

  const loadDiskAnalysis = async () => {
    setLoadingDiskAnalysis(true);
    try {
      const analysis = await metricsService.getDiskAnalysis();
      setDiskAnalysis(analysis);
    } catch (error) {
      console.error('Erreur chargement analyse disque:', error);
    } finally {
      setLoadingDiskAnalysis(false);
    }
  };

  const loadDirectoryDetails = async (dirPath: string, addToHistory: boolean = true) => {
    setSelectedDirectory(dirPath);
    setLoadingDetails(true);
    setShowDirectoryModal(true);
    
    if (addToHistory && selectedDirectory && selectedDirectory !== dirPath) {
      setDirectoryHistory(prev => [...prev, selectedDirectory]);
    }
    
    try {
      const details = await metricsService.getDirectoryDetails(dirPath);
      setDirectoryDetails(details);
    } catch (error: any) {
      console.error('Erreur chargement détails répertoire:', error);
      setDirectoryDetails({ error: error.response?.data?.error || 'Erreur lors du chargement' });
    } finally {
      setLoadingDetails(false);
    }
  };

  const goBackDirectory = () => {
    if (directoryHistory.length > 0) {
      const previousPath = directoryHistory[directoryHistory.length - 1];
      setDirectoryHistory(prev => prev.slice(0, -1));
      loadDirectoryDetails(previousPath, false);
    } else if (selectedDirectory) {
      const parentPath = selectedDirectory.split('/').slice(0, -1).join('/') || '/';
      if (parentPath !== selectedDirectory) {
        loadDirectoryDetails(parentPath, false);
      }
    }
  };

  const handleDeleteClick = (item: { name: string; path: string; type: 'directory' | 'file' }, e: React.MouseEvent) => {
    e.stopPropagation();
    setItemToDelete(item);
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    
    setDeleting(true);
    try {
      const result = await metricsService.deleteItem(itemToDelete.path);
      if (result.success) {
        if (selectedDirectory) {
          await loadDirectoryDetails(selectedDirectory, false);
        }
        setShowDeleteModal(false);
        setItemToDelete(null);
        showToast(`${itemToDelete.type === 'directory' ? 'Dossier' : 'Fichier'} supprimé avec succès`, 'success');
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors de la suppression'}`, 'error');
      }
    } catch (error: any) {
      console.error('Erreur suppression:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors de la suppression'}`, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateClick = () => {
    setCreateName('');
    setCreateType('file');
    setShowCreateModal(true);
  };

  const confirmCreate = async () => {
    if (!createName.trim() || !selectedDirectory) return;
    
    setCreating(true);
    try {
      const result = await metricsService.createItem(selectedDirectory, createName, createType);
      if (result.success) {
        await loadDirectoryDetails(selectedDirectory, false);
        setShowCreateModal(false);
        setCreateName('');
        showToast(`${createType === 'directory' ? 'Dossier' : 'Fichier'} créé avec succès`, 'success');
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors de la création'}`, 'error');
      }
    } catch (error: any) {
      console.error('Erreur création:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors de la création'}`, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameClick = (item: { name: string; path: string; type: 'directory' | 'file' }, e: React.MouseEvent) => {
    e.stopPropagation();
    setItemToRename(item);
    setNewName(item.name);
    setShowRenameModal(true);
  };

  const confirmRename = async () => {
    if (!newName.trim() || !itemToRename) return;
    
    setRenaming(true);
    try {
      const result = await metricsService.renameItem(itemToRename.path, newName.trim());
      if (result.success) {
        if (selectedDirectory) {
          await loadDirectoryDetails(selectedDirectory, false);
        }
        setShowRenameModal(false);
        setItemToRename(null);
        setNewName('');
        showToast('Élément renommé avec succès', 'success');
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors du renommage'}`, 'error');
      }
    } catch (error: any) {
      console.error('Erreur renommage:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors du renommage'}`, 'error');
    } finally {
      setRenaming(false);
    }
  };

  const handleEditClick = async (item: { name: string; path: string }, e: React.MouseEvent) => {
    e.stopPropagation();
    setFileToEdit(item);
    setFileContent('');
    setLoadingFileContent(true);
    setShowEditModal(true);
    
    try {
      const result = await metricsService.getFileContent(item.path);
      if (result.success && result.content !== undefined) {
        setFileContent(result.content);
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors du chargement du fichier'}`, 'error');
        setShowEditModal(false);
      }
    } catch (error: any) {
      console.error('Erreur chargement fichier:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors du chargement du fichier'}`, 'error');
      setShowEditModal(false);
    } finally {
      setLoadingFileContent(false);
    }
  };

  const confirmEdit = async () => {
    if (!fileToEdit) return;
    
    setSaving(true);
    try {
      const result = await metricsService.editFileContent(fileToEdit.path, fileContent);
      if (result.success) {
        if (selectedDirectory) {
          await loadDirectoryDetails(selectedDirectory, false);
        }
        setShowEditModal(false);
        setFileToEdit(null);
        setFileContent('');
        showToast('Fichier sauvegardé avec succès', 'success');
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors de la sauvegarde'}`, 'error');
      }
    } catch (error: any) {
      console.error('Erreur sauvegarde:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors de la sauvegarde'}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Fonctions Console SSH
  const checkSSHStatus = async () => {
    try {
      const status = await sshService.getStatus();
      setSshConnected(status.connected);
      if (status.connected && !sshSocket) {
        connectSSHSocket();
      }
    } catch (error) {
      console.error('Erreur vérification statut SSH:', error);
    }
  };

  const connectSSH = async () => {
    if (!sshUsername || !sshPassword) {
      showToast('Veuillez remplir tous les champs', 'error');
      return;
    }

    setSshConnecting(true);
    try {
      const result = await sshService.connect(sshUsername, sshPassword);
      if (result.success) {
        setSshConnected(true);
        setShowSSHConnectModal(false);
        setSshPassword('');
        showToast('Connexion SSH établie', 'success');
        connectSSHSocket();
      } else {
        showToast(`Erreur: ${result.error || 'Erreur lors de la connexion'}`, 'error');
      }
    } catch (error: any) {
      console.error('Erreur connexion SSH:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors de la connexion'}`, 'error');
    } finally {
      setSshConnecting(false);
    }
  };

  const disconnectSSH = async () => {
    try {
      await sshService.disconnect();
      if (sshSocket) {
        sshSocket.disconnect();
        setSshSocket(null);
      }
      setSshConnected(false);
      setSshOutput([]);
      showToast('Connexion SSH fermée', 'success');
    } catch (error: any) {
      console.error('Erreur déconnexion SSH:', error);
      showToast(`Erreur: ${error.response?.data?.error || error.message || 'Erreur lors de la déconnexion'}`, 'error');
    }
  };

  const connectSSHSocket = () => {
    if (!user?.id) {
      console.error('🔴 [VPS] Cannot connect SSH socket: user.id is missing');
      return;
    }

    console.log('🔌 [VPS] Connexion au socket SSH...', { userId: user.id, SOCKET_URL });
    const socket = io(SOCKET_URL, { withCredentials: true });
    setSshSocket(socket);

    socket.on('connect', () => {
      console.log('✅ [VPS] Socket connecté avec succès, ID:', socket.id);
      console.log('📡 [VPS] Émission de ssh-subscribe avec userId:', user.id.toString());
      socket.emit('ssh-subscribe', { userId: user.id.toString() });
    });

    socket.on('ssh-subscribed', (data: any) => {
      console.log('✅ [VPS] ssh-subscribed reçu:', data);
      addSSHOutput('✅ Connecté à la console SSH');
    });

    socket.on('ssh-output', (data: { data: string }) => {
      console.log('📥 [VPS] ssh-output reçu (', data.data.length, 'chars):', data.data.substring(0, 100));
      addSSHOutput(data.data);
    });

    socket.on('ssh-error', (data: { message: string }) => {
      console.error('❌ [VPS] ssh-error reçu:', data.message);
      addSSHOutput(`❌ Erreur: ${data.message}`);
    });

    socket.on('disconnect', (reason: string) => {
      console.warn('⚠️ [VPS] Socket déconnecté, raison:', reason);
      addSSHOutput('⚠️ Déconnecté du serveur');
    });

    socket.on('connect_error', (error: Error) => {
      console.error('🔴 [VPS] Erreur de connexion socket:', error);
      addSSHOutput(`🔴 Erreur de connexion: ${error.message}`);
    });
  };

  const addSSHOutput = (text: string) => {
    console.log('📝 [VPS] Ajout de texte à la console SSH (', text.length, 'chars)');
    // Nettoyer les codes ANSI de contrôle avant d'ajouter à l'output
    const cleanedText = cleanAnsiControlCodes(text);
    setSshOutput(prev => {
      const newOutput = [...prev, cleanedText];
      console.log('📝 [VPS] Nouveau nombre de lignes dans la console:', newOutput.length);
      return newOutput;
    });
    // Auto-scroll seulement si l'utilisateur n'a pas scrollé vers le haut
    if (!userScrolledUpRef.current && consoleContainerRef.current) {
      setTimeout(() => {
        if (consoleContainerRef.current && !userScrolledUpRef.current) {
          consoleContainerRef.current.scrollTop = consoleContainerRef.current.scrollHeight;
        }
      }, 50);
    }
  };

  const handleConsoleScroll = () => {
    if (!consoleContainerRef.current) return;
    
    const container = consoleContainerRef.current;
    const scrollTop = container.scrollTop;
    const scrollHeight = container.scrollHeight;
    const clientHeight = container.clientHeight;
    
    // Vérifier si l'utilisateur est en bas (avec une marge de 50px)
    const isAtBottom = scrollTop + clientHeight >= scrollHeight - 50;
    
    if (isAtBottom) {
      userScrolledUpRef.current = false;
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
        scrollTimeoutRef.current = null;
      }
    } else if (scrollTop < lastScrollTopRef.current) {
      // L'utilisateur scroll vers le haut
      userScrolledUpRef.current = true;
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
      // Réactiver l'auto-scroll après 8 secondes d'inactivité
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

  const sendSSHCommand = () => {
    if (!sshCommand.trim() || !sshSocket || !user?.id) {
      console.warn('⚠️ [VPS] Cannot send SSH command:', { 
        hasCommand: !!sshCommand.trim(), 
        hasSocket: !!sshSocket, 
        hasUserId: !!user?.id 
      });
      return;
    }

    console.log('📤 [VPS] Envoi de la commande SSH:', sshCommand);
    sshSocket.emit('ssh-command', { userId: user.id.toString(), command: sshCommand + '\n' });
    setSshCommand('');
    console.log('✅ [VPS] Commande envoyée et input réinitialisé');
  };

  const handleSSHKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      sendSSHCommand();
    }
  };

  useEffect(() => {
    if (activeTab === 'console' && hasPermission(user?.role, 'vps', 'console')) {
      checkSSHStatus();
    }
    
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (sshSocket) {
        sshSocket.disconnect();
      }
    };
  }, [sshSocket]);

  if (!user?.role || !hasPermission(user.role, 'vps', 'view')) {
    return (
      <div className="min-h-screen bg-card-bg transition-colors duration-200">
        <Header title="VPS" subtitle="Gestion du serveur" currentPage="vps" />
        <main className="container mx-auto px-4 py-8">
          <div className="bg-card-bg rounded-lg shadow-lg p-6 border border-border-default">
            <p className="text-center text-text-muted">
              Vous n'avez pas la permission d'accéder à cette page.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-card-bg transition-colors duration-200">
      <Header title="VPS" subtitle="Gestionnaire de fichiers et espace disque" currentPage="vps" />
      <main className="w-full max-w-full min-w-0 overflow-x-hidden px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        {/* Onglets */}
        <div className="bg-card-bg rounded-xl shadow-xl p-4 sm:p-6 mb-4 sm:mb-6 border border-border-default min-w-0 overflow-hidden">
          <div className="flex gap-2 border-b border-border-default mb-4 sm:mb-6 overflow-x-auto">
            <button
              onClick={() => setActiveTab('files')}
              className={`flex-1 min-w-0 px-4 sm:px-6 py-3 font-semibold transition-all duration-200 border-b-2 whitespace-nowrap min-h-[44px] ${
                activeTab === 'files'
                  ? 'border-accent text-text-primary'
                  : 'border-transparent text-text-secondary hover:text-text-primary hover:border-accent/50'
              }`}
            >
              📁 Gestionnaire de Fichiers
            </button>
            {hasPermission(user?.role, 'vps', 'console') && (
              <button
                onClick={() => setActiveTab('console')}
                className={`flex-1 min-w-0 px-4 sm:px-6 py-3 font-semibold transition-all duration-200 border-b-2 whitespace-nowrap min-h-[44px] ${
                  activeTab === 'console'
                    ? 'border-accent text-text-primary'
                    : 'border-transparent text-text-secondary hover:text-text-primary hover:border-accent/50'
                }`}
              >
                💻 Console SSH
              </button>
            )}
          </div>

          {/* Contenu selon l'onglet actif */}
          {activeTab === 'files' ? (
            <>
              {/* Analyse Espace Disque */}
              <div className="bg-card-bg rounded-xl shadow-xl p-6 mb-6 border border-border-default transition-all duration-200">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-4 sm:mb-6">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="p-3 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
                </svg>
              </div>
              <div>
                <h2 className="text-2xl font-bold text-text-primary">
                  Gestionnaire de Fichiers VPS
                </h2>
                <p className="text-sm text-text-muted">
                  Explorez, gérez et analysez l'espace disque de votre serveur
                </p>
              </div>
            </div>
            {hasPermission(user.role, 'vps', 'analyze') && (
              <button
                onClick={loadDiskAnalysis}
                disabled={loadingDiskAnalysis}
                className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
              >
                {loadingDiskAnalysis ? (
                  <>
                    <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Analyse en cours...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span>Analyser</span>
                  </>
                )}
              </button>
            )}
          </div>
          
          {diskAnalysis ? (
            <div className="space-y-6">
              {/* Résumé système */}
              <div className="bg-gradient-to-br from-blue-900/20 to-purple-900/20 rounded-xl p-6 border border-blue-500/30">
                <h3 className="text-lg font-semibold text-text-primary mb-4">Résumé du système</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-4">
                  <div className="bg-holden-dark/50 rounded-lg p-4">
                    <p className="text-sm text-text-secondary font-medium mb-1">Total</p>
                    <p className="text-2xl font-bold text-text-primary">{diskAnalysis.system.totalGB.toFixed(2)} Go</p>
                  </div>
                  <div className="bg-holden-dark/50 rounded-lg p-4">
                    <p className="text-sm text-text-secondary font-medium mb-1">Utilisé</p>
                    <p className="text-2xl font-bold text-red-400">{diskAnalysis.system.usedGB.toFixed(2)} Go</p>
                  </div>
                  <div className="bg-holden-dark/50 rounded-lg p-4">
                    <p className="text-sm text-text-secondary font-medium mb-1">Disponible</p>
                    <p className="text-2xl font-bold text-green-400">{diskAnalysis.system.availableGB.toFixed(2)} Go</p>
                  </div>
                  <div className="bg-holden-dark/50 rounded-lg p-4">
                    <p className="text-sm text-text-secondary font-medium mb-1">Utilisation</p>
                    <p className="text-2xl font-bold text-yellow-400">{diskAnalysis.system.usagePercent.toFixed(1)}%</p>
                  </div>
                </div>
                <div className="mt-4">
                  <div className="w-full bg-v2-dark bg-gray-700 rounded-full h-4 overflow-hidden">
                    <div 
                      className={`h-4 rounded-full transition-all duration-500 ${
                        diskAnalysis.system.usagePercent > 90 ? 'bg-gradient-to-r from-red-500 to-red-600' :
                        diskAnalysis.system.usagePercent > 70 ? 'bg-gradient-to-r from-yellow-500 to-yellow-600' :
                        'bg-gradient-to-r from-green-500 to-green-600'
                      }`}
                      style={{ width: `${Math.min(diskAnalysis.system.usagePercent, 100)}%` }}
                    ></div>
                  </div>
                </div>
              </div>

              {/* Répertoires principaux */}
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-semibold text-text-primary">Répertoires Principaux</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {diskAnalysis.directories
                    .filter(dir => dir.exists && dir.sizeGB > 0)
                    .slice(0, 10)
                    .map((dir, idx) => (
                      <div 
                        key={idx}
                        className={`group bg-card-bg/50 rounded-lg p-4 border border-border-default transition-all duration-200 ${
                          hasPermission(user.role, 'vps', 'analyze') 
                            ? 'cursor-pointer hover:bg-card-bg hover:bg-holden-darker hover:shadow-md hover:border-blue-300 hover:border-blue-500' 
                            : ''
                        }`}
                        onClick={() => {
                          if (hasPermission(user.role, 'vps', 'analyze')) {
                            loadDirectoryDetails(dir.path);
                          }
                        }}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center space-x-2 mb-1">
                              <span className="text-xl">📁</span>
                              <p className="font-semibold text-text-primary truncate">{dir.path}</p>
                            </div>
                            {hasPermission(user.role, 'vps', 'analyze') && (
                              <p className="text-xs text-blue-500 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity">
                                Cliquer pour analyser →
                              </p>
                            )}
                          </div>
                          <div className="text-right ml-4 flex-shrink-0">
                            <p className="text-lg font-bold text-text-primary">
                              {dir.sizeGB > 1 
                                ? `${dir.sizeGB.toFixed(2)} Go`
                                : `${dir.sizeMB} Mo`
                              }
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Sous-répertoires de /home/ubuntu */}
              {diskAnalysis.homeUbuntuSubdirs.length > 0 && (
                <div>
                  <h3 className="text-xl font-semibold text-text-primary mb-4">Détails /home/ubuntu</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
                    {diskAnalysis.homeUbuntuSubdirs.map((dir, idx) => (
                      <div 
                        key={idx}
                        className={`group bg-card-bg/50 rounded-lg p-4 border border-border-default transition-all duration-200 ${
                          hasPermission(user.role, 'vps', 'analyze') 
                            ? 'cursor-pointer hover:bg-card-bg hover:bg-holden-darker hover:shadow-md hover:border-blue-300 hover:border-blue-500' 
                            : ''
                        }`}
                        onClick={() => {
                          if (hasPermission(user.role, 'vps', 'analyze')) {
                            loadDirectoryDetails(dir.path);
                          }
                        }}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center space-x-2 mb-1">
                              <span className="text-lg">📁</span>
                              <p className="font-semibold text-text-primary text-sm truncate">{dir.path}</p>
                            </div>
                            {hasPermission(user.role, 'vps', 'analyze') && (
                              <p className="text-xs text-blue-500 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity">
                                Cliquer pour analyser →
                              </p>
                            )}
                          </div>
                          <div className="text-right ml-4 flex-shrink-0">
                            <p className="text-sm font-bold text-text-primary">
                              {dir.sizeGB > 1 
                                ? `${dir.sizeGB.toFixed(2)} Go`
                                : `${dir.sizeMB} Mo`
                              }
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Avertissement si beaucoup d'espace utilisé */}
              {diskAnalysis.system.usagePercent > 70 && (
                <div className={`rounded-xl p-4 border-2 ${
                  diskAnalysis.system.usagePercent > 90 
                    ? 'bg-red-50 bg-red-900/20 border-red-300 border-red-700' 
                    : 'bg-yellow-50 bg-yellow-900/20 border-yellow-300 border-yellow-700'
                }`}>
                  <div className="flex items-start space-x-3">
                    <span className="text-2xl">⚠️</span>
                    <div>
                      <p className={`font-semibold ${
                        diskAnalysis.system.usagePercent > 90 
                          ? 'text-red-800 text-red-300' 
                          : 'text-yellow-800 text-yellow-300'
                      }`}>
                        Attention: Espace disque utilisé à {diskAnalysis.system.usagePercent.toFixed(1)}%
                      </p>
                      {diskAnalysis.system.usagePercent > 90 && (
                        <p className="text-sm text-red-700 text-red-400 mt-1">
                          Il est recommandé de libérer de l'espace rapidement.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12">
              <div className="mb-4">
                <svg className="w-16 h-16 mx-auto text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
                </svg>
              </div>
              <p className="text-text-secondary mb-2 text-lg">
                Cliquez sur "Analyser" pour voir l'utilisation de l'espace disque du VPS
              </p>
              <p className="text-sm text-gray-500">
                Cette analyse vous aidera à identifier les répertoires qui occupent le plus d'espace
              </p>
            </div>
          )}
        </div>
            </>
          ) : activeTab === 'console' ? (
            <div className="bg-card-bg rounded-xl shadow-xl p-4 sm:p-6 border border-border-default min-w-0 overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                <div className="flex items-center space-x-3 min-w-0 flex-shrink-0">
                  <div className="p-3 bg-gradient-to-br from-green-500 to-emerald-600 rounded-lg">
                    <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold text-text-primary">
                      Console SSH
                    </h2>
                    <p className="text-sm text-text-muted">
                      Exécutez des commandes sur votre VPS via SSH
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-2 flex-shrink-0">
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
                  {sshConnected ? (
                    <button
                      onClick={disconnectSSH}
                      className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      <span>Déconnecter</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => setShowSSHConnectModal(true)}
                      className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span>Se connecter</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Console - scroll vertical et horizontal sur mobile */}
              <div
                className="w-full min-w-0 bg-black rounded-lg p-3 sm:p-4 text-xs sm:text-sm min-h-[300px] sm:min-h-[500px] max-h-[50vh] sm:max-h-[600px] flex flex-col overflow-hidden"
                style={{ fontFamily: "'JetBrains Mono', 'Courier New', monospace" }}
              >
                <div
                  ref={consoleContainerRef}
                  onScroll={handleConsoleScroll}
                  className="flex-1 overflow-y-auto overflow-x-auto mb-4 space-y-1 min-w-0"
                  style={{ 
                    scrollbarWidth: 'thin',
                    color: consoleTextColor === 'green' ? '#4ade80' :
                           consoleTextColor === 'white' ? '#ffffff' :
                           consoleTextColor === 'red' ? '#f87171' :
                           consoleTextColor === 'yellow' ? '#facc15' :
                           consoleTextColor === 'blue' ? '#60a5fa' :
                           consoleTextColor === 'cyan' ? '#22d3ee' :
                           '#e879f9' // Couleur de base pour le texte sans ANSI
                  }}
                >
                  {sshOutput.length === 0 ? (
                    <div className="text-gray-500">
                      {sshConnected 
                        ? 'Console prête. Tapez une commande ci-dessous...'
                        : 'Connectez-vous pour commencer à utiliser la console SSH'
                      }
                    </div>
                  ) : (
                    sshOutput.map((line, idx) => {
                      // Nettoyer uniquement les codes ANSI de contrôle problématiques (pas les codes de couleur)
                      const cleanedLine = cleanAnsiControlCodes(line);
                      // Convertir les codes ANSI en HTML avec couleurs
                      // Les codes ANSI prendront le dessus sur la couleur de base
                      // Le convertisseur est recréé à chaque changement de couleur, donc toutes les lignes sont reconverties
                      const htmlContent = ansiConverter.toHtml(cleanedLine);
                      return (
                        <div
                          key={idx}
                          className="whitespace-pre min-w-max"
                          dangerouslySetInnerHTML={{ __html: htmlContent }}
                        />
                      );
                    })
                  )}
                </div>
                <div className={`flex items-center space-x-2 border-t border-gray-700 pt-2 ${
                  consoleTextColor === 'green' ? 'text-green-400' :
                  consoleTextColor === 'white' ? 'text-white' :
                  consoleTextColor === 'red' ? 'text-red-400' :
                  consoleTextColor === 'yellow' ? 'text-yellow-400' :
                  consoleTextColor === 'blue' ? 'text-blue-400' :
                  consoleTextColor === 'cyan' ? 'text-cyan-400' :
                  'text-fuchsia-400'
                }`}>
                  <span>$</span>
                  <input
                    ref={consoleInputRef}
                    type="text"
                    value={sshCommand}
                    onChange={(e) => setSshCommand(e.target.value)}
                    onKeyPress={handleSSHKeyPress}
                    disabled={!sshConnected}
                    placeholder={sshConnected ? 'Tapez une commande...' : 'Connectez-vous d\'abord'}
                    className="flex-1 bg-transparent outline-none disabled:text-gray-600"
                    style={{
                      color: consoleTextColor === 'green' ? '#4ade80' :
                             consoleTextColor === 'white' ? '#ffffff' :
                             consoleTextColor === 'red' ? '#f87171' :
                             consoleTextColor === 'yellow' ? '#facc15' :
                             consoleTextColor === 'blue' ? '#60a5fa' :
                             consoleTextColor === 'cyan' ? '#22d3ee' :
                             '#e879f9'
                    }}
                    autoFocus
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Modal Connexion SSH */}
        <Modal
          isOpen={showSSHConnectModal}
          onClose={() => {
            if (!sshConnecting) {
              setShowSSHConnectModal(false);
              setSshPassword('');
            }
          }}
          title="🔐 Connexion SSH"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Nom d'utilisateur
              </label>
              <input
                type="text"
                value={sshUsername}
                onChange={(e) => setSshUsername(e.target.value)}
                placeholder="ubuntu"
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white transition-all duration-200"
                disabled={sshConnecting}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Mot de passe
              </label>
              <input
                type="password"
                value={sshPassword}
                onChange={(e) => setSshPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white transition-all duration-200"
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && sshUsername && sshPassword && !sshConnecting) {
                    connectSSH();
                  }
                }}
                disabled={sshConnecting}
                autoFocus
              />
            </div>
            <div className="bg-blue-50 bg-blue-900/20 rounded-lg p-3 border border-blue-200 border-blue-800">
              <p className="text-sm text-blue-800 text-blue-300">
                <strong>Note:</strong> Les identifiants sont utilisés uniquement pour établir la connexion SSH. Ils ne sont pas stockés.
              </p>
            </div>
            <div className="flex space-x-3 pt-2">
              <button
                onClick={connectSSH}
                disabled={!sshUsername || !sshPassword || sshConnecting}
                className="flex-1 bg-green-500/20 hover:bg-green-500/30 bg-green-600/20 hover:bg-green-600/30 backdrop-blur-sm border border-green-400/30 border-green-500/30 text-green-700 text-green-300 px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center space-x-2"
              >
                {sshConnecting ? (
                  <>
                    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Connexion...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <span>Se connecter</span>
                  </>
                )}
              </button>
              <button
                onClick={() => {
                  setShowSSHConnectModal(false);
                  setSshPassword('');
                }}
                disabled={sshConnecting}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                Annuler
              </button>
            </div>
          </div>
        </Modal>

        {/* Modal Détails Répertoire */}
        <Modal
          isOpen={showDirectoryModal}
          onClose={() => {
            setShowDirectoryModal(false);
            setSelectedDirectory(null);
            setDirectoryDetails(null);
            setDirectoryHistory([]);
          }}
          title={
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full min-w-0">
              <span className="flex items-center space-x-2 min-w-0 truncate">
                <span className="shrink-0">📁</span>
                <span className="truncate">Contenu de {selectedDirectory || ''}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {hasPermission(user.role, 'vps', 'create') && (
                  <button
                    onClick={handleCreateClick}
                    className="min-h-[44px] px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg font-semibold text-sm transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2 border border-green-400"
                    title="Créer un fichier ou dossier"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Créer</span>
                  </button>
                )}
                {(directoryHistory.length > 0 || (selectedDirectory && selectedDirectory !== '/' && selectedDirectory.split('/').length > 1)) && (
                  <button
                    onClick={goBackDirectory}
                    className="min-h-[44px] px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-semibold text-sm transition-all duration-200 shadow-md hover:shadow-lg flex items-center space-x-2 border border-blue-400"
                    title="Revenir en arrière"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                    </svg>
                    <span>Retour</span>
                  </button>
                )}
              </div>
            </div>
          }
          size="xlarge"
        >
          {loadingDetails ? (
            <div className="text-center py-12">
              <svg className="animate-spin h-8 w-8 mx-auto text-blue-500 mb-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              <p className="text-text-muted">Chargement du contenu...</p>
            </div>
          ) : directoryDetails?.error ? (
            <div className="text-center py-12">
              <p className="text-red-500 text-red-400">{directoryDetails.error}</p>
            </div>
          ) : directoryDetails ? (
            <div className="space-y-4">
              {/* Fil d'Ariane */}
              {selectedDirectory && (
                <div className="bg-card-bg/50 rounded-lg p-3 border border-border-default">
                  <div className="flex items-center space-x-1 text-sm text-text-secondary flex-wrap">
                    <button
                      onClick={() => loadDirectoryDetails('/', false)}
                      className="hover:text-blue-500 hover:text-blue-400 transition-colors font-semibold"
                    >
                      /
                    </button>
                    {selectedDirectory.split('/').filter(Boolean).map((segment, index, array) => {
                      const path = '/' + array.slice(0, index + 1).join('/');
                      const isLast = index === array.length - 1;
                      return (
                        <span key={index} className="flex items-center">
                          <span className="mx-1 text-gray-400">/</span>
                          {isLast ? (
                            <span className="font-semibold text-text-primary">{segment}</span>
                          ) : (
                            <button
                              onClick={() => loadDirectoryDetails(path, false)}
                              className="hover:text-blue-500 hover:text-blue-400 transition-colors"
                            >
                              {segment}
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              
              <div className="bg-gradient-to-r from-blue-500/10 to-purple-500/10 from-blue-600/20 to-purple-600/20 rounded-lg p-4 border border-blue-400/30">
                <p className="text-sm text-text-secondary font-medium mb-1">Taille totale du répertoire</p>
                <p className="text-3xl font-bold text-text-primary">
                  {directoryDetails.totalSize.sizeGB > 1 
                    ? `${directoryDetails.totalSize.sizeGB.toFixed(2)} Go`
                    : `${directoryDetails.totalSize.sizeMB} Mo`
                  }
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-text-secondary mb-3">
                  Contenu ({directoryDetails.items.length} éléments)
                </h3>
                <div className="grid grid-cols-1 gap-3 max-h-96 overflow-y-auto">
                  {directoryDetails.items.map((item: any, idx: number) => (
                    <div
                      key={idx}
                      className={`group bg-card-bg/50 rounded-lg p-4 border border-border-default transition-all duration-200 ${
                        item.type === 'directory' && hasPermission(user.role, 'vps', 'analyze')
                          ? 'cursor-pointer hover:bg-card-bg hover:bg-holden-darker hover:shadow-md hover:border-blue-300 hover:border-blue-500'
                          : ''
                      }`}
                      onClick={() => {
                        if (item.type === 'directory' && hasPermission(user.role, 'vps', 'analyze')) {
                          loadDirectoryDetails(item.path);
                        }
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center space-x-2 mb-1">
                            <span className="text-xl flex-shrink-0">{item.type === 'directory' ? '📁' : '📄'}</span>
                            <p className="font-semibold text-text-primary text-sm truncate">{item.name}</p>
                            {item.type === 'directory' && hasPermission(user.role, 'vps', 'analyze') && (
                              <span className="text-xs text-blue-500 text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline">🔍</span>
                            )}
                          </div>
                          <p className="text-xs text-text-muted mt-1 ml-7 truncate hidden md:block">{item.path}</p>
                        </div>
                        <div className="flex items-center space-x-2 flex-shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-bold text-text-primary">
                              {item.sizeGB > 1 
                                ? `${item.sizeGB.toFixed(2)} Go`
                                : item.sizeMB > 0
                                ? `${item.sizeMB} Mo`
                                : '< 1 Mo'
                              }
                            </p>
                          </div>
                          <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {hasPermission(user.role, 'vps', 'rename') && (
                              <button
                                onClick={(e) => handleRenameClick(item, e)}
                                className="p-2 text-blue-500 hover:text-blue-700 hover:text-blue-400 hover:bg-blue-50 hover:bg-blue-900/20 rounded-lg transition-all duration-200"
                                title={`Renommer ${item.type === 'directory' ? 'le dossier' : 'le fichier'}`}
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                            )}
                            {item.type === 'file' && hasPermission(user.role, 'vps', 'edit') && (
                              <button
                                onClick={(e) => handleEditClick(item, e)}
                                className="p-2 text-green-500 hover:text-green-700 hover:text-green-400 hover:bg-green-50 hover:bg-green-900/20 rounded-lg transition-all duration-200"
                                title="Éditer le fichier"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>
                            )}
                            {hasPermission(user.role, 'vps', 'delete') && (
                              <button
                                onClick={(e) => handleDeleteClick(item, e)}
                                className="p-2 text-red-500 hover:text-red-700 hover:text-red-400 hover:bg-red-50 hover:bg-red-900/20 rounded-lg transition-all duration-200"
                                title={`Supprimer ${item.type === 'directory' ? 'le dossier' : 'le fichier'}`}
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </Modal>

        {/* Modal Création */}
        <Modal
          isOpen={showCreateModal}
          onClose={() => {
            if (!creating) {
              setShowCreateModal(false);
              setCreateName('');
            }
          }}
          title="➕ Créer un nouveau fichier ou dossier"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Type
              </label>
              <div className="flex space-x-3">
                <button
                  onClick={() => setCreateType('file')}
                  className={`flex-1 px-4 py-3 rounded-lg border-2 transition-all ${
                    createType === 'file'
                      ? 'bg-blue-500/20 border-blue-500 text-blue-700 text-blue-300'
                      : 'bg-card-bg/50 border-border-default text-text-secondary'
                  }`}
                >
                  📄 Fichier
                </button>
                <button
                  onClick={() => setCreateType('directory')}
                  className={`flex-1 px-4 py-3 rounded-lg border-2 transition-all ${
                    createType === 'directory'
                      ? 'bg-blue-500/20 border-blue-500 text-blue-700 text-blue-300'
                      : 'bg-card-bg/50 border-border-default text-text-secondary'
                  }`}
                >
                  📁 Dossier
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Nom {createType === 'directory' ? 'du dossier' : 'du fichier'}
              </label>
              <input
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={createType === 'directory' ? 'mon-dossier' : 'mon-fichier.txt'}
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white transition-all duration-200"
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && createName.trim()) {
                    confirmCreate();
                  }
                }}
              />
            </div>

            <div className="bg-blue-50 bg-blue-900/20 rounded-lg p-3 border border-blue-200 border-blue-800">
              <p className="text-sm text-blue-800 text-blue-300">
                <strong>Emplacement:</strong> {selectedDirectory || '/'}
              </p>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={confirmCreate}
                disabled={!createName.trim() || creating}
                className="flex-1 bg-green-500/20 hover:bg-green-500/30 bg-green-600/20 hover:bg-green-600/30 backdrop-blur-sm border border-green-400/30 border-green-500/30 text-green-700 text-green-300 px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center space-x-2"
              >
                {creating ? (
                  <>
                    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Création...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Créer</span>
                  </>
                )}
              </button>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setCreateName('');
                }}
                disabled={creating}
                className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
              >
                Annuler
              </button>
            </div>
          </div>
        </Modal>

        {/* Modal Confirmation Suppression */}
        <Modal
          isOpen={showDeleteModal}
          onClose={() => {
            if (!deleting) {
              setShowDeleteModal(false);
              setItemToDelete(null);
            }
          }}
          title="⚠️ Confirmer la suppression"
        >
          {itemToDelete && (
            <div className="space-y-4">
              <div className="p-4 bg-red-50 bg-red-900/20 rounded-lg border border-red-200 border-red-800">
                <p className="text-sm font-medium text-red-800 text-red-300 mb-2">
                  Attention : Cette action est irréversible !
                </p>
                <p className="text-sm text-red-700 text-red-400">
                  Vous êtes sur le point de supprimer {itemToDelete.type === 'directory' ? 'le dossier' : 'le fichier'} :
                </p>
                <p className="text-base font-bold text-red-900 text-red-200 mt-2">
                  {itemToDelete.name}
                </p>
                <p className="text-xs text-red-600 text-red-400 mt-1 font-mono">
                  {itemToDelete.path}
                </p>
                {itemToDelete.type === 'directory' && (
                  <p className="text-xs text-red-700 text-red-300 mt-2 font-semibold">
                    ⚠️ Tous les fichiers et sous-dossiers contenus dans ce dossier seront également supprimés.
                  </p>
                )}
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  onClick={confirmDelete}
                  disabled={deleting}
                  className="flex-1 bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-red-700 text-red-300 px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center space-x-2"
                >
                  {deleting ? (
                    <>
                      <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span>Suppression...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      <span>Supprimer</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteModal(false);
                    setItemToDelete(null);
                  }}
                  disabled={deleting}
                  className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}
        </Modal>


        {/* Modal Renommage */}
        <Modal
          isOpen={showRenameModal}
          onClose={() => {
            if (!renaming) {
              setShowRenameModal(false);
              setItemToRename(null);
              setNewName('');
            }
          }}
          title="✏️ Renommer"
        >
          {itemToRename && (
            <div className="space-y-4">
              <div className="bg-blue-50 bg-blue-900/20 rounded-lg p-3 border border-blue-200 border-blue-800">
                <p className="text-sm text-blue-800 text-blue-300 mb-1">
                  <strong>Type:</strong> {itemToRename.type === 'directory' ? 'Dossier' : 'Fichier'}
                </p>
                <p className="text-sm text-blue-800 text-blue-300">
                  <strong>Ancien nom:</strong> {itemToRename.name}
                </p>
                <p className="text-xs text-blue-700 text-blue-400 mt-1 font-mono">
                  {itemToRename.path}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Nouveau nom
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={itemToRename.name}
                  className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white transition-all duration-200"
                  onKeyPress={(e) => {
                    if (e.key === 'Enter' && newName.trim()) {
                      confirmRename();
                    }
                  }}
                  autoFocus
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  onClick={confirmRename}
                  disabled={!newName.trim() || renaming || newName.trim() === itemToRename.name}
                  className="flex-1 bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-blue-700 text-blue-300 px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center space-x-2"
                >
                  {renaming ? (
                    <>
                      <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span>Renommage...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span>Renommer</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowRenameModal(false);
                    setItemToRename(null);
                    setNewName('');
                  }}
                  disabled={renaming}
                  className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Modal Édition */}
        <Modal
          isOpen={showEditModal}
          onClose={() => {
            if (!saving && !loadingFileContent) {
              setShowEditModal(false);
              setFileToEdit(null);
              setFileContent('');
            }
          }}
          title="✏️ Éditer le fichier"
          size="xlarge"
        >
          {fileToEdit && (
            <div className="space-y-4">
              <div className="bg-blue-50 bg-blue-900/20 rounded-lg p-3 border border-blue-200 border-blue-800">
                <p className="text-sm text-blue-800 text-blue-300">
                  <strong>Fichier:</strong> {fileToEdit.name}
                </p>
                <p className="text-xs text-blue-700 text-blue-400 mt-1 font-mono">
                  {fileToEdit.path}
                </p>
              </div>

              {loadingFileContent ? (
                <div className="text-center py-12">
                  <svg className="animate-spin h-8 w-8 mx-auto text-blue-500 mb-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <p className="text-text-muted">Chargement du fichier...</p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-2">
                      Contenu du fichier
                    </label>
                    <textarea
                      value={fileContent}
                      onChange={(e) => setFileContent(e.target.value)}
                      className="w-full h-96 px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 bg-holden-darker/50 text-white font-mono text-sm transition-all duration-200 resize-none"
                      placeholder="Contenu du fichier..."
                    />
                  </div>

                  <div className="flex space-x-3 pt-2">
                    <button
                      onClick={confirmEdit}
                      disabled={saving}
                      className="flex-1 bg-green-500/20 hover:bg-green-500/30 bg-green-600/20 hover:bg-green-600/30 backdrop-blur-sm border border-green-400/30 border-green-500/30 text-green-700 text-green-300 px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 flex items-center justify-center space-x-2"
                    >
                      {saving ? (
                        <>
                          <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          <span>Sauvegarde...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          <span>Sauvegarder</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setShowEditModal(false);
                        setFileToEdit(null);
                        setFileContent('');
                      }}
                      disabled={saving}
                      className="flex-1 bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-2 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
                    >
                      Annuler
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </Modal>
      </main>
    </div>
  );
}
