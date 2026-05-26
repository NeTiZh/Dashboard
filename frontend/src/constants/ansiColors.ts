/**
 * Palette ANSI style PuTTY pour thème sombre (fond noir).
 * Indices 0-15 : couleurs standard (30-37 = normales, 90-97 = vives).
 * Fusionné avec les couleurs par défaut d'ansi-to-html via Object.assign.
 */
export const ANSI_COLORS_DARK_THEME: Record<number, string> = {
  0: '#000000',  // Noir
  1: '#cd0000',  // Rouge
  2: '#00cd00',  // Vert
  3: '#cdcd00',  // Jaune
  4: '#0000ee',  // Bleu
  5: '#cd00cd',  // Magenta
  6: '#00cdcd',  // Cyan
  7: '#e5e5e5',  // Gris clair
  8: '#7f7f7f',  // Gris sombre
  9: '#ff0000',  // Rouge vif
  10: '#00ff00', // Vert vif
  11: '#ffff00', // Jaune vif
  12: '#5c5cff', // Bleu vif
  13: '#ff00ff', // Magenta vif
  14: '#00ffff', // Cyan vif
  15: '#ffffff', // Blanc
};
