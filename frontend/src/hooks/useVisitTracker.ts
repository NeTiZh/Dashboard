import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

// Hook pour tracker les visites depuis le frontend
export function useVisitTracker() {
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    // Ne pas tracker les routes API ou les assets
    if (location.pathname.startsWith('/api/') || 
        location.pathname.includes('.') ||
        location.pathname === '/login') {
      return;
    }

    // Tracker la visite de manière asynchrone (ne pas bloquer le rendu)
    const trackVisit = async () => {
      try {
        await api.post('/api/stats/track', {
          path: location.pathname
        });
      } catch (error) {
        // Ignorer les erreurs de tracking pour ne pas perturber l'utilisateur
        // Les erreurs sont déjà loggées côté serveur
      }
    };

    // Délai pour éviter de tracker trop rapidement lors de la navigation
    const timeoutId = setTimeout(trackVisit, 100);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [location.pathname, user]);
}

