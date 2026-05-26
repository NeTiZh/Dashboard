import axios from 'axios';
import { API_URL } from '../config/api';

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

api.interceptors.request.use(
  (config) => {
    if (import.meta.env.DEV) {
      console.log('📤 Requête API:', config.method?.toUpperCase(), config.url, '→', config.baseURL);
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (import.meta.env.DEV) {
      console.error('❌ Erreur API:', error.message, error.response?.status, error.config?.url);
    }
    return Promise.reject(error);
  }
);

export default api;
