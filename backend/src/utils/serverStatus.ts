/**
 * Utilitaires pour gérer les statuts des serveurs
 */

// Type des statuts manuels
export type ManualStatus = 'running' | 'maintenance' | 'planned' | 'paused';

/**
 * Vérifie si un statut est un statut manuel valide
 */
export function isManualStatus(status: string): status is ManualStatus {
  return ['running', 'maintenance', 'planned', 'paused'].includes(status);
}
