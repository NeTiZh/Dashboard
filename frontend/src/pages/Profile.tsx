import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePageReady, useIsPreloading } from '../contexts/PageReadyContext';
import { getRouteData, setRouteData } from '../utils/routeDataCache';
import Header from '../components/Header';
import PremiumBadge from '../components/PremiumBadge';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import { getPremiumBadgeRoleFromRole, getRoleDisplayName } from '../utils/getPremiumBadgeRole';
import { hasPermission } from '../utils/rolePermissions';
import api from '../services/api';

export default function Profile() {
  const { user, checkAuth } = useAuth();
  const isPreloading = useIsPreloading();
  const cached = !isPreloading ? getRouteData<any>('/profile') : null;
  const [profileData, setProfileData] = useState<any>(cached ?? null);
  const [loading, setLoading] = useState(isPreloading || !cached);
  usePageReady(!loading);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  
  const [newUsername, setNewUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [usernameSuccess, setUsernameSuccess] = useState('');
  const [changingUsername, setChangingUsername] = useState(false);
  
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarSuccess, setAvatarSuccess] = useState('');
  const [showDeleteAvatarModal, setShowDeleteAvatarModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    if (profileData) {
      setNewUsername(profileData.username || '');
    }
  }, [profileData]);

  const loadProfile = async () => {
    try {
      const response = await api.get('/api/profile/me');
      if (response.data.success) {
        const userData = response.data.user.alertNotificationsEnabled === undefined
          ? { ...response.data.user, alertNotificationsEnabled: true }
          : response.data.user;
        setProfileData(userData);
        setRouteData('/profile', userData);
      }
    } catch (error) {
      console.error('Erreur chargement profil:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Tous les champs sont requis');
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 6 caractères');
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordError('Le nouveau mot de passe doit être différent de l\'ancien mot de passe');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Les mots de passe ne correspondent pas');
      return;
    }

    setChangingPassword(true);
    try {
      const response = await api.post('/api/profile/change-password', {
        currentPassword,
        newPassword
      });

      if (response.data.success) {
        setPasswordSuccess('Mot de passe modifié avec succès');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordError(response.data.error || 'Erreur lors du changement de mot de passe');
      }
    } catch (error: any) {
      setPasswordError(error.response?.data?.error || 'Erreur lors du changement de mot de passe');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Vérifier la taille (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Le fichier est trop volumineux (max 5MB)');
      return;
    }

    // Vérifier le type
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setAvatarError('Format non supporté. Utilisez JPEG, PNG, GIF ou WebP');
      return;
    }

    setUploadingAvatar(true);
    setAvatarError('');
    setAvatarSuccess('');

    const formData = new FormData();
    formData.append('avatar', file);

    try {
      const response = await api.post('/api/profile/upload-avatar', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      if (response.data.success) {
        setAvatarSuccess('Photo de profil mise à jour avec succès');
        await loadProfile();
        await checkAuth(); // Mettre à jour le contexte
      } else {
        setAvatarError(response.data.error || 'Erreur lors de l\'upload');
      }
    } catch (error: any) {
      setAvatarError(error.response?.data?.error || 'Erreur lors de l\'upload de la photo');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDeleteAvatar = async () => {
    setShowDeleteAvatarModal(false);
    setUploadingAvatar(true);
    setAvatarError('');
    setAvatarSuccess('');

    try {
      const response = await api.delete('/api/profile/avatar');

      if (response.data.success) {
        setAvatarSuccess('Photo de profil supprimée avec succès');
        await loadProfile();
        await checkAuth();
      } else {
        setAvatarError(response.data.error || 'Erreur lors de la suppression');
      }
    } catch (error: any) {
      setAvatarError(error.response?.data?.error || 'Erreur lors de la suppression de la photo');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangeUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError('');
    setUsernameSuccess('');

    if (!newUsername || newUsername.trim().length === 0) {
      setUsernameError('Le pseudo ne peut pas être vide');
      return;
    }

    if (newUsername.trim().length < 3) {
      setUsernameError('Le pseudo doit contenir au moins 3 caractères');
      return;
    }

    if (newUsername.trim() === profileData?.username) {
      setUsernameError('Le nouveau pseudo doit être différent de l\'ancien');
      return;
    }

    setChangingUsername(true);
    try {
      const response = await api.post('/api/profile/change-username', {
        newUsername: newUsername.trim()
      });

      if (response.data.success) {
        setUsernameSuccess('Pseudo modifié avec succès');
        await loadProfile();
        // Mettre à jour le contexte d'authentification
        await checkAuth();
      } else {
        setUsernameError(response.data.error || 'Erreur lors du changement de pseudo');
      }
    } catch (error: any) {
      setUsernameError(error.response?.data?.error || 'Erreur lors du changement de pseudo');
    } finally {
      setChangingUsername(false);
    }
  };

  // Validation en temps réel pour le mot de passe
  const validatePassword = (password: string) => {
    if (password.length > 0 && password.length < 6) {
      return 'Le mot de passe doit contenir au moins 6 caractères';
    }
    if (password === currentPassword && currentPassword.length > 0) {
      return 'Le nouveau mot de passe doit être différent de l\'ancien';
    }
    return '';
  };

  // Vérifier les permissions : besoin de la permission profile:view
  // Les invités (guest) peuvent toujours voir leur profil (vérifié côté backend)
  const canViewProfile = !user 
    ? false 
    : user.id === 'guest' 
      ? true 
      : hasPermission(user.role, 'profile', 'view');
  
  if (!user || !canViewProfile) {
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
        title="Mon Profil"
        subtitle="Gestion du compte"
        currentPage="profile"
      />

      <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="bg-card-bg rounded-xl shadow-lg p-4 sm:p-6 border border-border-default">
          {loading && !profileData && (
            <p className="text-text-muted py-4">Chargement...</p>
          )}
          {/* Avatar et informations principales - flex-col sur mobile */}
          {profileData && (
            <div className="mb-6 sm:mb-8 pb-6 sm:pb-8 border-b border-border-default">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
                <div className="relative group">
                  <Avatar user={profileData} size="xl" />
                  {hasPermission(user?.role, 'profile', 'edit') && (
                    <div className="absolute inset-0 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                      <span className="text-white text-sm font-semibold">📷</span>
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/gif,image/webp"
                    onChange={handleAvatarUpload}
                    className="hidden"
                    disabled={uploadingAvatar}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-2xl sm:text-3xl font-bold text-text-primary mb-2">{profileData.username}</h2>
                  {profileData.email && (
                    <p className="text-text-secondary mb-3">{profileData.email}</p>
                  )}
                  {user && (
                    <div className="flex items-center space-x-2">
                      <PremiumBadge 
                        role={user.role ? getPremiumBadgeRoleFromRole(user.role) : 'INVITE'} 
                        label={user.role ? getRoleDisplayName(user.role) : 'Invité'}
                        showIcon={true}
                        customColor={user.role?.color}
                        customIcon={user.role?.icon ?? undefined}
                      />
                    </div>
                  )}
                </div>
              </div>
              
              {/* Messages d'erreur/succès pour l'avatar */}
              {avatarError && (
                <div className="mt-4 bg-red-100 bg-red-900/30 border border-red-400 border-red-700 text-red-700 text-red-300 px-4 py-3 rounded-lg">
                  {avatarError}
                </div>
              )}
              {avatarSuccess && (
                <div className="mt-4 bg-green-100 bg-green-900/30 border border-green-400 border-green-700 text-green-700 text-green-300 px-4 py-3 rounded-lg">
                  {avatarSuccess}
                </div>
              )}
              
              {/* Boutons pour gérer l'avatar */}
              {hasPermission(user?.role, 'profile', 'edit') && (
                <div className="mt-4 flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="min-h-[44px] bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploadingAvatar ? 'Upload...' : profileData.avatar ? 'Changer la photo' : 'Ajouter une photo'}
                  </button>
                  {profileData.avatar && (
                    <button
                      onClick={() => setShowDeleteAvatarModal(true)}
                      disabled={uploadingAvatar}
                      className="min-h-[44px] bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-2 rounded-lg font-semibold transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Supprimer la photo
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <h2 className="text-2xl font-bold text-text-primary mb-6">Informations du compte</h2>

          {profileData && (
            <div className="space-y-4 mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-card-bg rounded-lg">
                <span className="text-text-secondary font-medium">Pseudo:</span>
                <span className="text-text-primary font-semibold">{profileData.username}</span>
              </div>
              {profileData.email && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-card-bg rounded-lg">
                  <span className="text-text-secondary font-medium">Mail:</span>
                  <span className="text-text-primary font-semibold">{profileData.email}</span>
                </div>
              )}
              {user && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-card-bg rounded-lg">
                  <span className="text-text-secondary font-medium">Permission:</span>
                  <div className="flex items-center space-x-2">
                    <PremiumBadge 
                      role={user.role ? getPremiumBadgeRoleFromRole(user.role) : 'INVITE'} 
                      label={user.role ? getRoleDisplayName(user.role) : 'Invité'}
                      showIcon={true}
                      customColor={user.role?.color}
                      customIcon={user.role?.icon ?? undefined}
                    />
                  </div>
                </div>
              )}
              {profileData.createdAt && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-4 bg-card-bg rounded-lg">
                  <span className="text-text-secondary font-medium">Compte créé le:</span>
                  <span className="text-text-primary font-semibold">
                    {new Date(profileData.createdAt).toLocaleDateString('fr-FR')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Préférences de notifications - carte dédiée bien structurée */}
          {user?.role && hasPermission(user.role, 'alert', 'view') && (
            <div className="border-t border-border-default pt-6 mb-6">
              <h3 className="text-xl font-bold text-text-primary mb-4">🔔 Notifications d'alertes</h3>
              <div className="p-4 sm:p-5 bg-card-bg rounded-xl border border-border-default space-y-4">
                <div>
                  <p className="text-text-primary font-medium">Recevoir les notifications d'alertes</p>
                  <p className="text-sm text-text-secondary mt-1">
                    Activer ou désactiver les notifications en temps réel pour les alertes système
                  </p>
                </div>
                <div className="grid grid-cols-[1fr_auto] items-end gap-4 pt-2 border-t border-border-default">
                  <span className="text-sm text-text-secondary">État actuel</span>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0 min-h-[44px] justify-self-end">
                    <input
                      type="checkbox"
                      checked={profileData?.alertNotificationsEnabled !== undefined ? profileData.alertNotificationsEnabled : true}
                      onChange={async (e) => {
                      const newValue = e.target.checked;
                      // Mettre à jour immédiatement l'UI
                      setProfileData({ ...profileData, alertNotificationsEnabled: newValue });
                      try {
                        const response = await api.put('/api/profile/notifications', {
                          alertNotificationsEnabled: newValue
                        });
                        if (response.data.success) {
                          // Recharger le profil pour avoir la valeur exacte du serveur
                          await loadProfile();
                          await checkAuth();
                        } else {
                          // En cas d'erreur, restaurer l'ancienne valeur
                          setProfileData({ ...profileData, alertNotificationsEnabled: !newValue });
                        }
                      } catch (error: any) {
                        console.error('Erreur mise à jour notifications:', error);
                        // En cas d'erreur, restaurer l'ancienne valeur
                        setProfileData({ ...profileData, alertNotificationsEnabled: !newValue });
                      }
                    }}
                      className="sr-only peer"
                    />
                    <div className="relative w-14 h-8 rounded-full overflow-hidden peer bg-gray-700 peer-checked:bg-blue-600 border border-gray-600 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 peer-focus:ring-blue-800 after:content-[''] after:absolute after:top-1 after:left-1 after:h-6 after:w-6 after:rounded-full after:bg-white after:border after:border-gray-300 after:shadow-sm after:transition-transform after:duration-200 peer-checked:after:translate-x-6 peer-checked:after:border-white"></div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {profileData && hasPermission(user?.role, 'profile', 'edit') && (
            <div className="border-t border-border-default pt-6 mb-6">
              <h3 className="text-xl font-bold text-text-primary mb-4">Changer le pseudo</h3>
              
              {usernameError && (
                <div className="bg-red-100 bg-red-900/30 border border-red-400 border-red-700 text-red-700 text-red-300 px-4 py-3 rounded-lg mb-4">
                  {usernameError}
                </div>
              )}

              {usernameSuccess && (
                <div className="bg-green-100 bg-green-900/30 border border-green-400 border-green-700 text-green-700 text-green-300 px-4 py-3 rounded-lg mb-4">
                  {usernameSuccess}
                </div>
              )}

              <form onSubmit={handleChangeUsername} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-2">
                    Nouveau pseudo
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full min-h-[44px] px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white"
                    required
                    minLength={3}
                  />
                  <p className="text-xs text-text-muted mt-1">
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={changingUsername || newUsername.trim() === profileData.username}
                  className="w-full min-h-[44px] bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white font-semibold py-3 px-4 rounded-full transition-all duration-200 disabled:opacity-50 shadow-md hover:shadow-lg"
                >
                  {changingUsername ? 'Modification...' : 'Changer le pseudo'}
                </button>
              </form>
            </div>
          )}

          {hasPermission(user?.role, 'profile', 'change_password') && (
            <div className="border-t border-border-default pt-6">
              <h3 className="text-xl font-bold text-text-primary mb-4">Changer le mot de passe</h3>
            
            {passwordError && (
              <div className="bg-red-100 bg-red-900/30 border border-red-400 border-red-700 text-red-700 text-red-300 px-4 py-3 rounded-lg mb-4">
                {passwordError}
              </div>
            )}

            {passwordSuccess && (
              <div className="bg-green-100 bg-green-900/30 border border-green-400 border-green-700 text-green-700 text-green-300 px-4 py-3 rounded-lg mb-4">
                {passwordSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Mot de passe actuel
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Nouveau mot de passe
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    const validationError = validatePassword(e.target.value);
                    if (validationError && e.target.value.length > 0) {
                      setPasswordError(validationError);
                    } else if (e.target.value.length === 0) {
                      setPasswordError('');
                    }
                  }}
                  onBlur={() => {
                    if (newPassword.length > 0) {
                      const validationError = validatePassword(newPassword);
                      setPasswordError(validationError);
                    }
                  }}
                  className={`w-full min-h-[44px] px-4 py-3 border rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white ${
                    newPassword.length > 0 && newPassword.length < 6
                      ? 'border-red-400 border-red-600'
                      : 'border-border-default'
                  }`}
                  required
                  minLength={6}
                />
                {newPassword.length > 0 && newPassword.length < 6 && (
                  <p className="text-xs text-red-600 text-red-400 mt-1">
                    Le mot de passe doit contenir au moins 6 caractères
                  </p>
                )}
                {newPassword === currentPassword && currentPassword.length > 0 && newPassword.length > 0 && (
                  <p className="text-xs text-red-600 text-red-400 mt-1">
                    Le nouveau mot de passe doit être différent de l'ancien
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Confirmer le nouveau mot de passe
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white"
                  required
                  minLength={6}
                />
              </div>
              <button
                type="submit"
                disabled={changingPassword}
                className="w-full min-h-[44px] bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white font-semibold py-3 px-4 rounded-full transition-all duration-200 disabled:opacity-50 shadow-md hover:shadow-lg"
              >
                {changingPassword ? 'Modification...' : 'Changer le mot de passe'}
              </button>
            </form>
            </div>
          )}
        </div>
      </main>

      {/* Modal de confirmation de suppression de photo de profil */}
      <Modal
        isOpen={showDeleteAvatarModal}
        onClose={() => setShowDeleteAvatarModal(false)}
        title="🗑️ Supprimer la photo de profil"
      >
        <div className="space-y-4">
          <p className="text-text-secondary">
            Êtes-vous sûr de vouloir supprimer votre photo de profil ?
          </p>
          <p className="text-sm text-text-muted">
            Cette action est irréversible. Vous pourrez toujours en ajouter une nouvelle par la suite.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={handleDeleteAvatar}
              disabled={uploadingAvatar}
              className="flex-1 min-h-[44px] bg-red-500/20 hover:bg-red-500/30 bg-red-600/20 hover:bg-red-600/30 backdrop-blur-sm border border-red-400/30 border-red-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-50"
            >
              {uploadingAvatar ? 'Suppression...' : 'Supprimer'}
            </button>
            <button
              onClick={() => setShowDeleteAvatarModal(false)}
              className="flex-1 min-h-[44px] bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white px-4 py-3 rounded-full font-semibold transition-all duration-200 shadow-md hover:shadow-lg"
            >
              Annuler
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

