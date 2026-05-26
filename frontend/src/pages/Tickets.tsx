import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePageReady, useIsPreloading } from '../contexts/PageReadyContext';
import { getRouteData, setRouteData } from '../utils/routeDataCache';
import { hasPermission } from '../utils/rolePermissions';
import { useToast } from '../contexts/ToastContext';
import Header from '../components/Header';
import TicketBadge from '../components/TicketBadge';
import api from '../services/api';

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

export default function Tickets() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const isPreloading = useIsPreloading();
  const cached = !isPreloading ? getRouteData<Ticket[]>('/tickets') : null;
  const [tickets, setTickets] = useState<Ticket[]>(cached ?? []);
  const [initialLoadDone, setInitialLoadDone] = useState(!!cached);
  usePageReady(initialLoadDone);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [newTicket, setNewTicket] = useState({ title: '', description: '', category: 'autre' });

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const loadTicketsErrorShownRef = useRef(false);

  const canViewTickets = user?.role && (
    hasPermission(user.role, 'ticket', 'view_own') ||
    hasPermission(user.role, 'ticket', 'view_all')
  );

  useEffect(() => {
    if (!canViewTickets) {
      navigate('/');
      return;
    }
    if (!cached) {
      setTickets([]);
      setSelectedTicket(null);
      setMessage('');
      setInitialLoadDone(false);
    } else {
      setInitialLoadDone(true);
    }
    loadTicketsErrorShownRef.current = false;
    loadTickets();
  }, [user?.id, navigate, canViewTickets]);

  const loadTickets = async () => {
    if (!canViewTickets) return;
    try {
      const response = await api.get('/api/tickets');
      if (response.data.success) {
        const list = response.data.tickets;
        setTickets(list);
        setRouteData('/tickets', list);
      }
    } catch (error: any) {
      // Ne pas afficher d'erreur si c'est juste une permission insuffisante
      if (error.response?.status !== 403 && error.response?.status !== 401 && !loadTicketsErrorShownRef.current) {
        loadTicketsErrorShownRef.current = true;
        showToast('Erreur lors du chargement des tickets', 'error');
      }
    } finally {
      setInitialLoadDone(true);
    }
  };

  const handleSelectTicket = async (ticketId: string) => {
    try {
      const response = await api.get(`/api/tickets/${ticketId}`);
      if (response.data.success) {
        setSelectedTicket(response.data.ticket);
        setTimeout(() => {
          scrollChatToBottom();
        }, 0);
      }
    } catch (err) {
      showToast('Impossible de charger le ticket', 'error');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await api.post('/api/tickets', newTicket);
      if (response.data.success) {
        showToast('Ticket créé avec succès !', 'success');
        setNewTicket({ title: '', description: '', category: 'autre' });
        setShowCreateForm(false);
        await loadTickets();
        // Sélectionner automatiquement le ticket créé
        if (response.data.ticket) {
          await handleSelectTicket(response.data.ticket.id);
        }
      } else {
        showToast(response.data.error || 'Erreur lors de la création du ticket', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de la création du ticket', 'error');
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
        setTimeout(() => {
          scrollChatToBottom();
        }, 0);
        setSelectedTicket(response.data.ticket);
        loadTickets();
        showToast('Message envoyé !', 'success');
      } else {
        showToast(response.data.error || 'Erreur lors de l\'envoi du message', 'error');
      }
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Erreur lors de l\'envoi du message', 'error');
    } finally {
      setLoading(false);
    }
  };

  const scrollChatToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'open': return 'bg-yellow-500';
      case 'in_progress': return 'bg-blue-500';
      case 'closed': return 'bg-gray-500';
      default: return 'bg-gray-500';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'open': return 'Ouvert';
      case 'in_progress': return 'En cours';
      case 'closed': return 'Fermé';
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

  return (
    <div className="min-h-screen bg-card-bg transition-colors duration-200">
      <Header 
        title="Tickets"
        subtitle="Support & Assistance"
        currentPage="tickets"
      />

      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        {/* Mode création : afficher uniquement le formulaire */}
        {showCreateForm ? (
          <div className="max-w-3xl mx-auto">
            <div className="bg-card-bg rounded-xl shadow-2xl p-8 border border-border-default">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-3xl font-bold text-text-primary">Créer un nouveau ticket</h2>
                <button
                  onClick={() => {
                    setShowCreateForm(false);
                    setNewTicket({ title: '', description: '', category: 'autre' });
                  }}
                  className="text-text-muted hover:text-text-secondary transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <form onSubmit={handleCreateTicket} className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-text-secondary mb-2">
                    Catégorie
                  </label>
                  <select
                    value={newTicket.category}
                    onChange={(e) => setNewTicket({ ...newTicket, category: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-holden-darker/50 text-white transition-all"
                    required
                  >
                    <option value="bug">🐛 Bug</option>
                    <option value="question">❓ Question</option>
                    <option value="autre">📝 Autre</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-text-secondary mb-2">
                    Titre
                  </label>
                  <input
                    type="text"
                    value={newTicket.title}
                    onChange={(e) => setNewTicket({ ...newTicket, title: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-holden-darker/50 text-white transition-all"
                    placeholder="Résumez votre demande en quelques mots..."
                    required
                    minLength={3}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-text-secondary mb-2">
                    Description
                  </label>
                  <textarea
                    value={newTicket.description}
                    onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })}
                    className="w-full px-4 py-3 border-2 border-border-default rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-holden-darker/50 text-white transition-all resize-none"
                    rows={6}
                    placeholder="Décrivez votre problème ou votre question en détail..."
                    required
                    minLength={10}
                  />
                </div>
                <div className="flex space-x-4 pt-4">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white px-6 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? 'Création en cours...' : 'Créer le ticket'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      setNewTicket({ title: '', description: '', category: 'autre' });
                    }}
                    className="bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-6 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg hover:scale-105"
                  >
                    Annuler
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
              <h2 className="text-2xl sm:text-3xl font-bold text-text-primary">Mes Tickets</h2>
              {user?.id !== 'guest' && hasPermission(user?.role, 'ticket', 'create') && (
              <button
                onClick={() => setShowCreateForm(true)}
                className="w-full sm:w-auto min-h-[44px] bg-blue-500 hover:bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-200 shadow-lg hover:shadow-xl flex items-center justify-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Créer un ticket
              </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
              {/* Liste des tickets - cachée sur mobile quand un ticket est sélectionné */}
              <div className={`lg:col-span-1 ${selectedTicket ? 'hidden lg:block' : ''}`}>
                <div className="bg-card-bg rounded-xl shadow-lg border border-border-default">
                  <div className="p-4 border-b border-border-default">
                    <h3 className="text-lg font-bold text-text-primary">Mes Tickets</h3>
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
                            className={`p-4 cursor-pointer transition-all hover:bg-card-bg min-h-[44px] flex flex-col justify-center ${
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
                                  <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusColor(ticket.status)} text-white`}>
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

              {/* Détails du ticket - vue unique sur mobile quand sélectionné */}
              <div className="lg:col-span-2">
                {selectedTicket ? (
                  <div className="bg-card-bg rounded-xl shadow-lg border border-border-default">
                    {/* Bouton retour - visible uniquement sur mobile */}
                    <div className="lg:hidden p-4 border-b border-border-default">
                      <button
                        onClick={() => setSelectedTicket(null)}
                        className="flex items-center gap-2 text-blue-400 hover:text-blue-300 min-h-[44px] font-semibold"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        Retour à la liste
                      </button>
                    </div>
                    {/* En-tête du ticket */}
                    <div className="p-4 sm:p-6 border-b border-border-default">
                      <div className="flex items-start justify-between mb-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-3">
                            <span className={`px-3 py-1 rounded-full text-sm font-semibold ${getStatusColor(selectedTicket.status)} text-white`}>
                              {getStatusLabel(selectedTicket.status)}
                            </span>
                            <span className={`px-3 py-1 rounded text-sm font-medium ${
                              selectedTicket.category === 'bug' ? 'bg-red-100 bg-red-900/30 text-red-700 text-red-300' :
                              selectedTicket.category === 'question' ? 'bg-blue-100 bg-blue-900/30 text-blue-700 text-blue-300' :
                              'bg-card-bg bg-gray-700 text-text-secondary'
                            }`}>
                              {getCategoryLabel(selectedTicket.category)}
                            </span>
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
                      <div ref={messagesContainerRef} className="space-y-4 max-h-[400px] overflow-y-auto mb-6 pr-2">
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
                            const isStaff = msg.author?.role && hasPermission(msg.author.role, 'ticket', 'view_all') && !isCreator;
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
                      {selectedTicket.status === 'closed' ? (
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
                            placeholder="Écrire un message..."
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
          </>
        )}
      </main>
    </div>
  );
}
