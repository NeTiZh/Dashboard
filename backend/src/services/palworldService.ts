import http from 'http';
import { config } from '../config';

interface PalworldConfig {
  apiPort: number;
  apiKey: string;
  adminPassword: string;
  apiHost: string;
}

let palworldConfig: PalworldConfig | null = null;

export function loadPalworldConfig(): PalworldConfig {
  if (palworldConfig) return palworldConfig;

  try {
    const fs = require('fs');
    const path = require('path');
    const configPath = config.palworldConfig;

    if (fs.existsSync(configPath)) {
      const fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      palworldConfig = {
        apiPort: fileConfig.apiPort || 8212,
        apiKey: fileConfig.apiKey || '',
        adminPassword: fileConfig.adminPassword || fileConfig.apiKey || '',
        apiHost: fileConfig.apiHost || 'localhost'
      };
    } else {
      palworldConfig = {
        apiPort: 8212,
        apiKey: '',
        adminPassword: '',
        apiHost: 'localhost'
      };
    }
  } catch (err) {
    console.error('Erreur chargement config Palworld:', err);
    palworldConfig = {
      apiPort: 8212,
      apiKey: '',
      adminPassword: '',
      apiHost: 'localhost'
    };
  }

  return palworldConfig;
}

export function palworldAPIRequest(
  endpoint: string,
  method: string = 'GET',
  body: any = null
): Promise<any> {
  return new Promise((resolve, reject) => {
    const cfg = loadPalworldConfig();
    const headers: any = {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };

    const password = cfg.adminPassword || cfg.apiKey;
    if (password) {
      const authString = Buffer.from(`admin:${password}`).toString('base64');
      headers['Authorization'] = `Basic ${authString}`;
    }

    let bodyString: string | null = null;
    if (body) {
      bodyString = JSON.stringify(body);
      headers['Content-Length'] = Buffer.byteLength(bodyString);
    }

    // Forcer IPv4 si hostname est localhost pour éviter les problèmes de résolution IPv6
    const hostname = cfg.apiHost === 'localhost' ? '127.0.0.1' : cfg.apiHost;
    
    const options = {
      hostname: hostname,
      port: cfg.apiPort,
      path: endpoint,
      method: method,
      headers: headers,
      timeout: 10000,
      family: 4 // Forcer IPv4
    };

    const req = http.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        const contentType = res.headers['content-type'] || '';
        const isJson = contentType.includes('application/json') || contentType.includes('text/json');
        const isHtml = contentType.includes('text/html') || data.trim().startsWith('<!DOCTYPE') || data.trim().startsWith('<html');

        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          if (!data || data.trim() === '') {
            resolve({ success: true, message: 'Commande exécutée avec succès' });
            return;
          }

          if (isHtml) {
            reject(new Error('Erreur d\'authentification: L\'API a retourné du HTML'));
            return;
          }

          if (isJson || data.trim().startsWith('{') || data.trim().startsWith('[')) {
            try {
              resolve(JSON.parse(data));
            } catch (err) {
              resolve({ success: true, message: data.trim() || 'Commande exécutée avec succès' });
            }
          } else {
            resolve({ success: true, message: data.trim() || 'Commande exécutée avec succès' });
          }
        } else {
          let errorMsg = `API Error: ${res.statusCode}`;
          if (data) {
            if (isHtml) {
              errorMsg = `Erreur ${res.statusCode}: Réponse HTML reçue`;
            } else {
              try {
                const errorData = JSON.parse(data);
                errorMsg = errorData.errorMessage || errorData.message || errorData.error || errorMsg;
              } catch {
                errorMsg = `${errorMsg} - ${data.substring(0, 200)}`;
              }
            }
          }
          reject(new Error(errorMsg));
        }
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Request timeout after ${options.timeout}ms`));
    });

    if (bodyString) {
      req.write(bodyString);
    }

    req.end();
  });
}

