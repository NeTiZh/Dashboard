import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

type Mode = 'login' | 'register';

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, logout, checkAuth, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // 🔥 FIX 1 : Redirige automatiquement si déjà connecté
  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
    }
  }, [isAuthenticated, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const success = await login(usernameOrEmail, password, rememberMe);
      if (success) {
        navigate('/');
      } else {
        setError('Identifiants incorrects ou compte non validé');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Identifiants incorrects ou compte non validé');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    if (!usernameOrEmail || !email || !password || !confirmPassword) {
      setError('Tous les champs sont requis');
      setLoading(false);
      return;
    }

    if (usernameOrEmail.length < 3) {
      setError('Le username doit contenir au moins 3 caractères');
      setLoading(false);
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Email invalide');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      setLoading(false);
      return;
    }

    try {
      const response = await api.post('/api/auth/register', {
        username: usernameOrEmail,
        email,
        password
      });

      if (response.data.success) {
        setSuccess('Compte créé avec succès ! En attente de validation par un administrateur.');
        setUsernameOrEmail('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');

        setTimeout(() => {
          setMode('login');
          setSuccess('');
        }, 3000);
      } else {
        setError(response.data.error || 'Erreur lors de la création du compte');
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Erreur lors de la création du compte');
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (isAuthenticated) {
        await logout({ redirect: false });
      }
      const response = await api.post('/api/auth/guest');
      if (response.data.success && response.data.user) {
        await checkAuth();
        navigate('/');
      } else {
        setError('Erreur lors de la connexion démo');
        setLoading(false);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Erreur lors de la connexion démo');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-card-bg transition-colors duration-200 relative p-4">
      <div className="bg-card-bg p-6 sm:p-8 rounded-xl shadow-2xl w-full max-w-md border border-border-default">
        <div className="flex items-center justify-center mb-6">
          <img 
            src="/logo_holden.png" 
            alt="Logo" 
            className="h-16 w-16 object-contain" 
            style={{ filter: 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.5)) brightness(1.2)' }}
          />
        </div>
        <h1 className="text-2xl font-bold text-center text-text-primary mb-6">
          {mode === 'login' ? 'Connexion Dashboard VPS' : 'Créer un compte'}
        </h1>

        <div className="flex mb-6 bg-card-bg/50 rounded-lg p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setSuccess('');
            }}
            className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all ${
              mode === 'login'
                ? 'bg-card-bg text-holden-accent shadow-sm'
                : 'text-text-secondary hover:text-text-primary hover:text-gray-200'
            }`}
          >
            Connexion
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setSuccess('');
            }}
            className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all ${
              mode === 'register'
                ? 'bg-card-bg text-holden-accent shadow-sm'
                : 'text-text-secondary hover:text-text-primary hover:text-gray-200'
            }`}
          >
            Créer un compte
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Pseudo ou Mail
              </label>
              <input
                type="text"
                value={usernameOrEmail}
                onChange={(e) => setUsernameOrEmail(e.target.value)}
                className="w-full min-h-[44px] px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Mot de passe
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] px-4 py-3 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
              />
            </div>
            <div className="flex items-center">
              <input
                id="rememberMe"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 text-holden-accent focus:ring-holden-accent border-border-default rounded"
              />
              <label htmlFor="rememberMe" className="ml-2 block text-sm text-text-secondary">
                Se souvenir de moi (1 semaine)
              </label>
            </div>
            {error && (
              <div className="bg-red-100 bg-red-900/30 border border-red-400 border-red-700 text-red-700 text-red-300 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white font-semibold py-3 px-4 rounded-full transition-all duration-200 disabled:opacity-50 shadow-md hover:shadow-lg"
            >
              {loading ? 'Connexion...' : 'Se connecter'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Pseudo
              </label>
              <input
                type="text"
                value={usernameOrEmail}
                onChange={(e) => setUsernameOrEmail(e.target.value)}
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
                autoFocus
                minLength={3}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Mot de passe
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
                minLength={6}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Confirmer le mot de passe
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-2 border border-border-default rounded-lg focus:ring-2 focus:ring-holden-accent focus:border-holden-accent bg-holden-darker/50 text-white transition-all duration-200"
                required
                minLength={6}
              />
            </div>
            {error && (
              <div className="bg-red-100 bg-red-900/30 border border-red-400 border-red-700 text-red-700 text-red-300 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}
            {success && (
              <div className="bg-green-100 bg-green-900/30 border border-green-400 border-green-700 text-green-700 text-green-300 px-4 py-3 rounded-lg">
                {success}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] bg-blue-500/20 hover:bg-blue-500/30 bg-blue-600/20 hover:bg-blue-600/30 backdrop-blur-sm border border-blue-400/30 border-blue-500/30 text-white font-semibold py-3 px-4 rounded-full transition-all duration-200 disabled:opacity-50 shadow-md hover:shadow-lg"
            >
              {loading ? 'Création...' : 'Créer un compte'}
            </button>
          </form>
        )}

        <div className="mt-4 pt-4 border-t border-border-default">
          <button
            type="button"
            onClick={handleGuest}
            disabled={loading}
            className="w-full min-h-[44px] bg-gray-500/20 hover:bg-gray-500/30 bg-gray-600/20 hover:bg-gray-600/30 backdrop-blur-sm border border-gray-400/30 border-gray-500/30 text-white font-semibold py-3 px-4 rounded-full transition-all duration-200 disabled:opacity-50 shadow-md hover:shadow-lg"
          >
            {loading ? 'Connexion...' : 'Connexion en mode Démo (lecture seule)'}
          </button>
        </div>
      </div>
    </div>
  );
}
