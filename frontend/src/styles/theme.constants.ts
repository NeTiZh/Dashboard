/**
 * 🎨 THÈME DARK PREMIUM - RÉFÉRENCE UNIQUE
 * ========================================
 * Toutes les couleurs de l'application proviennent de ce fichier.
 * Ne JAMAIS utiliser de valeurs hexadécimales en dur dans les composants.
 */

export const THEME = {
  // Fonds
  APP_BG: '#0B0E14',          // Fond principal de l'application
  CARD_BG: '#151921',         // Cartes, Tableaux, Panels
  SIDEBAR_BG: '#0D1117',      // Navigation latérale
  HEADER_BG: '#0B0E14',       // En-tête global
  
  // Bordures
  BORDER: '#2D333B',          // Bordures standard
  BORDER_HOVER: '#3D434B',    // Bordures au survol
  
  // Textes
  TEXT_PRIMARY: '#FFFFFF',    // Texte principal
  TEXT_SECONDARY: '#8B949E',  // Texte secondaire / désactivé
  TEXT_MUTED: '#6E7681',      // Texte très atténué
  
  // Accent & Actions
  ACCENT: '#3B82F6',          // Bleu principal (boutons, liens)
  ACCENT_HOVER: '#2563EB',    // Bleu au survol
  SUCCESS: '#10B981',         // Vert (succès, online)
  WARNING: '#F59E0B',         // Orange (attention)
  ERROR: '#EF4444',           // Rouge (erreur, offline)
  INFO: '#06B6D4',            // Cyan (information)
  
  // Statuts serveurs
  STATUS_ONLINE: '#10B981',   // Vert
  STATUS_OFFLINE: '#EF4444',  // Rouge
  STATUS_STARTING: '#F59E0B', // Orange
  STATUS_UNKNOWN: '#6E7681',  // Gris
  
  // Gradients (pour barres de progression)
  GRADIENT: {
    CPU: 'linear-gradient(90deg, #06B6D4 0%, #3B82F6 100%)',     // Cyan → Bleu
    RAM: 'linear-gradient(90deg, #A855F7 0%, #7C3AED 100%)',     // Purple → Violet
    DISK: 'linear-gradient(90deg, #F59E0B 0%, #EAB308 100%)',    // Orange → Yellow
    SUCCESS: 'linear-gradient(90deg, #10B981 0%, #059669 100%)', // Green
  },
  
  // Effets visuels
  GLOW: {
    SUCCESS: '0 0 8px rgba(16, 185, 129, 0.5)',
    ERROR: '0 0 8px rgba(239, 68, 68, 0.5)',
    WARNING: '0 0 8px rgba(245, 158, 11, 0.5)',
    INFO: '0 0 8px rgba(6, 182, 212, 0.5)',
    ACCENT: '0 0 8px rgba(59, 130, 246, 0.5)',
  },
  
  // Overlays & Modals
  OVERLAY: 'rgba(0, 0, 0, 0.75)',
  MODAL_BG: '#151921',
  
  // Transparences
  HOVER_OVERLAY: 'rgba(255, 255, 255, 0.05)',
  ACTIVE_OVERLAY: 'rgba(255, 255, 255, 0.1)',
} as const;