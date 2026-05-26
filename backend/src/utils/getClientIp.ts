import { Request } from 'express';

/**
 * Vérifie si une IP est localhost
 */
function isLocalhost(ip: string): boolean {
  if (!ip) return false;
  return ip === '::1' || ip === '127.0.0.1' || ip === 'localhost';
}

/**
 * Convertit une IPv6 mappée en IPv4 (format ::ffff:xxx.xxx.xxx.xxx -> xxx.xxx.xxx.xxx)
 * Retourne l'IP telle quelle si ce n'est pas une IPv6 mappée
 */
function convertMappedIpv6(ip: string): string {
  if (!ip) return ip;
  
  // IPv6 mappée en IPv4 (format ::ffff:xxx.xxx.xxx.xxx)
  // Ce format indique qu'une IPv4 est encapsulée dans IPv6
  if (ip.startsWith('::ffff:')) {
    const ipv4 = ip.substring(7); // Retire "::ffff:"
    // Vérifier que c'est bien une IPv4 valide
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ipv4)) {
      return ipv4;
    }
  }
  
  return ip;
}

/**
 * Vérifie si une IP est en format IPv4
 */
function isIpv4(ip: string): boolean {
  return /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip);
}

/**
 * Récupère l'IP réelle du client, en tenant compte des proxies
 * Respecte l'ordre de priorité des headers et préfère IPv4 si disponible
 * Priorité :
 * 1. X-Forwarded-For (première IP de la chaîne, qui est l'IP originale du client)
 * 2. X-Real-IP (header alternatif)
 * 3. CF-Connecting-IP (Cloudflare)
 * 4. req.ip (si Express est configuré avec trust proxy)
 * 5. req.socket.remoteAddress (dernier recours)
 */
export function getClientIp(req: Request): string | null {
  // Fonction helper pour traiter une IP candidate
  const processCandidate = (candidate: string): string | null => {
    if (!candidate || isLocalhost(candidate)) return null;
    
    // Convertir les IPv6 mappées en IPv4 (::ffff:xxx.xxx.xxx.xxx -> xxx.xxx.xxx.xxx)
    const converted = convertMappedIpv6(candidate);
    
    // Retourner l'IP convertie si c'est une IPv4, sinon l'IPv6 originale
    if (isIpv4(converted)) {
      return converted;
    } else if (converted.includes(':')) {
      // C'est une IPv6 pure, la garder telle quelle
      return converted;
    }
    
    return null;
  };

  // 1. X-Forwarded-For (priorité la plus haute - première IP = IP originale du client)
  const xForwardedFor = req.headers['x-forwarded-for'];
  if (xForwardedFor) {
    const headerValue = Array.isArray(xForwardedFor) ? xForwardedFor[0] : xForwardedFor;
    // Prendre la première IP de la chaîne (c'est l'IP originale du client)
    const firstIp = headerValue.split(',')[0].trim();
    const processed = processCandidate(firstIp);
    if (processed) return processed;
  }

  // 2. X-Real-IP (utilisé par Nginx)
  const xRealIp = req.headers['x-real-ip'];
  if (xRealIp) {
    const ip = Array.isArray(xRealIp) ? xRealIp[0] : xRealIp;
    const processed = processCandidate(ip.trim());
    if (processed) return processed;
  }

  // 3. CF-Connecting-IP (Cloudflare)
  const cfConnectingIp = req.headers['cf-connecting-ip'];
  if (cfConnectingIp) {
    const ip = Array.isArray(cfConnectingIp) ? cfConnectingIp[0] : cfConnectingIp;
    const processed = processCandidate(ip.trim());
    if (processed) return processed;
  }

  // 4. req.ip (si Express est configuré avec trust proxy)
  if (req.ip) {
    const processed = processCandidate(req.ip);
    if (processed) return processed;
  }

  // 5. req.socket.remoteAddress (dernier recours)
  if (req.socket.remoteAddress) {
    const processed = processCandidate(req.socket.remoteAddress);
    if (processed) return processed;
  }

  // Si on est en développement local, retourner null
  return null;
}

