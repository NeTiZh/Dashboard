/**
 * Utilitaires pour formater les logs en style Putty (strip ANSI, extraction message JSON)
 */

/** Supprime tous les codes couleur/c contrôle ANSI */
export function stripAnsi(text: string): string {
  return text
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
    .replace(/\x1b\[\?[0-9;]*[hl]/g, '')
    .replace(/\[\d+m/g, '');
}

export interface FormatLogLineOptions {
  /** Conserver les codes ANSI pour affichage coloré côté frontend (Dashboard) */
  preserveAnsi?: boolean;
}

/**
 * Si la ligne est un objet JSON, extrait message ou content pour affichage Putty.
 * Sinon retourne la ligne telle quelle.
 * @param preserveAnsi - si true, ne pas supprimer les codes ANSI (pour le Dashboard)
 */
export function formatLogLine(rawLine: string, options?: FormatLogLineOptions): string {
  const preserveAnsi = options?.preserveAnsi ?? false;
  const cleaned = preserveAnsi ? rawLine.trim() : stripAnsi(rawLine.trim());
  if (!cleaned) return '';

  // Si on préserve l'ANSI, pas d'extraction JSON (pour garder les couleurs)
  if (preserveAnsi) return cleaned;

  // Tenter de parser comme JSON
  const trimmed = cleaned.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const obj = JSON.parse(trimmed);
      if (typeof obj === 'object' && obj !== null) {
        const msg = obj.message ?? obj.content ?? obj.msg ?? obj.text ?? obj.log;
        if (typeof msg === 'string') return msg;
        if (msg != null) return String(msg);
        // Fallback: afficher level + message si présents
        const level = obj.level ?? obj.levelname;
        const m = obj.message ?? obj.msg ?? obj.content;
        if (level && m) return `[${level}] ${m}`;
      }
    } catch {
      // Pas du JSON valide, retourner la ligne nettoyée
    }
  }

  return cleaned;
}
