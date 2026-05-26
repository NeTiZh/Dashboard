const hasRemoteAPI = !!import.meta.env.VITE_API_URL;
const isProduction = import.meta.env.PROD;

// En développement, utiliser le proxy Vite (URL vide)
// En production, utiliser VITE_API_URL si défini, sinon utiliser l'URL relative (même domaine)
// Si VITE_API_URL est défini en production, l'utiliser directement
export let API_URL = '';
export let SOCKET_URL = '';

if (isProduction) {
  // En production, si VITE_API_URL est défini, l'utiliser
  // Sinon, utiliser des URLs relatives (suppose que le frontend et backend sont sur le même domaine)
  if (hasRemoteAPI) {
    API_URL = import.meta.env.VITE_API_URL || '';
    SOCKET_URL = import.meta.env.VITE_API_URL || '';
  } else {
    // Si pas de VITE_API_URL, utiliser des URLs relatives
    // Cela suppose que le frontend et backend sont servis depuis le même domaine/port
    API_URL = '';
    SOCKET_URL = '';
  }
} else {
  // En développement, toujours utiliser le proxy Vite
  API_URL = '';
  SOCKET_URL = '';
}

if (import.meta.env.DEV) {
  const remoteUrl = import.meta.env.VITE_API_URL;
  console.log('🔧 Configuration API:', { 
    API_URL: API_URL || `(proxy Vite → ${remoteUrl || 'http://127.0.0.1:3000'})`, 
    SOCKET_URL: SOCKET_URL || `(proxy Vite → ${remoteUrl || 'http://127.0.0.1:3000'})`,
    useProxy: !hasRemoteAPI || !isProduction,
    remoteUrl,
    isProduction
  });
}
