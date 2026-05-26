import { Client, ConnectConfig, ClientChannel } from 'ssh2';
import { config } from '../config';

export interface SSHSession {
  client: Client;
  stream: ClientChannel;
  userId: string;
  connected: boolean;
  connectedAt: Date;
  outputHandlers: Array<(data: string) => void>;
  errorHandlers: Array<(error: string) => void>;
}

class SSHService {
  private sessions: Map<string, SSHSession> = new Map();

  /**
   * Crée une nouvelle session SSH pour un utilisateur
   */
  async createSession(
    userId: string,
    username: string,
    password: string,
    host?: string,
    port?: number
  ): Promise<{ success: boolean; error?: string; sessionId?: string }> {
    // Fermer la session existante si elle existe
    if (this.sessions.has(userId)) {
      await this.closeSession(userId);
    }

    return new Promise((resolve) => {
      const client = new Client();
      const sessionId = userId;

      // Pour SSH, on veut TOUJOURS se connecter au VPS distant, même en développement
      // Ne JAMAIS utiliser localhost pour SSH - toujours utiliser l'IP du VPS réel
      // Si un host est fourni explicitement, on l'utilise, sinon on force l'IP du VPS
      let sshHost = host; // Host fourni explicitement par l'utilisateur
      
      // Si aucun host n'est fourni, utiliser l'IP du VPS (ignorer VPS_HOST qui peut être localhost en dev)
      if (!sshHost) {
        // Utiliser une variable d'environnement spécifique pour SSH si elle existe
        sshHost = process.env.SSH_HOST || '51.178.53.38';
      }
      
      const sshPort = port || parseInt(process.env.SSH_PORT || process.env.VPS_PORT || '22', 10);

      // Sécurité : empêcher TOUJOURS la connexion à localhost pour SSH
      let finalHost = sshHost;
      if (sshHost === 'localhost' || sshHost === '127.0.0.1' || sshHost === '::1' || !sshHost) {
        finalHost = process.env.SSH_HOST || '51.178.53.38';
      }

      const connectConfig: ConnectConfig = {
        host: finalHost,
        port: sshPort,
        username: username,
        password: password,
        readyTimeout: 20000,
        keepaliveInterval: 30000,
        keepaliveCountMax: 3
      };

      client.on('ready', () => {
        client.shell((err: Error | undefined, stream: ClientChannel | undefined) => {
          if (err || !stream) {
            client.end();
            resolve({ success: false, error: err ? `Erreur création shell: ${err.message}` : 'Erreur création shell: stream non disponible' });
            return;
          }

          const session: SSHSession = {
            client,
            stream,
            userId,
            connected: true,
            connectedAt: new Date(),
            outputHandlers: [],
            errorHandlers: []
          };

          this.sessions.set(sessionId, session);

          // Gérer la déconnexion
          client.on('close', () => {
            const session = this.sessions.get(sessionId);
            if (session) {
              session.connected = false;
            }
          });

          client.on('error', (err: Error) => {
            console.error(`[SSH] Erreur session ${sessionId}:`, err);
            const session = this.sessions.get(sessionId);
            if (session) {
              session.connected = false;
            }
          });

          resolve({ success: true, sessionId });
        });
      });

      client.on('error', (err: Error) => {
        resolve({ success: false, error: `Erreur connexion SSH: ${err.message}` });
      });

      client.connect(connectConfig);
    });
  }

  /**
   * Ferme une session SSH
   */
  async closeSession(userId: string): Promise<void> {
    const session = this.sessions.get(userId);
    if (session) {
      try {
        if (session.stream) {
          session.stream.end();
        }
        if (session.client) {
          session.client.end();
        }
      } catch (err) {
        console.error(`[SSH] Erreur fermeture session ${userId}:`, err);
      }
      this.sessions.delete(userId);
    }
  }

  /**
   * Récupère une session SSH
   */
  getSession(userId: string): SSHSession | undefined {
    return this.sessions.get(userId);
  }

  /**
   * Vérifie si une session existe et est connectée
   */
  isSessionActive(userId: string): boolean {
    const session = this.sessions.get(userId);
    return session?.connected === true;
  }

  /**
   * Envoie une commande à une session SSH
   */
  sendCommand(userId: string, command: string): boolean {
    const session = this.sessions.get(userId);
    if (!session || !session.connected || !session.stream) {
      console.error(`[SSHService] ❌ Cannot send command: session not found or not connected for user ${userId}`);
      return false;
    }

    try {
      console.log(`[SSHService] 📤 Sending command for user ${userId}:`, command);
      
      // Optimisation : assurer qu'il y a un newline à la fin si c'est une commande complète
      // Cela permet un flux plus réactif (pas d'attente ligne par ligne)
      let commandToSend = command;
      if (!command.endsWith('\n') && !command.endsWith('\r')) {
        commandToSend = command + '\n';
      }
      
      session.stream.write(commandToSend);
      console.log(`[SSHService] ✅ Command sent successfully`);
      return true;
    } catch (err) {
      console.error(`[SSHService] ❌ Error sending command for ${userId}:`, err);
      return false;
    }
  }

  /**
   * Configure les handlers de sortie pour une session
   */
  setupOutputHandlers(
    userId: string,
    onData: (data: string) => void,
    onError: (error: string) => void
  ): boolean {
    const session = this.sessions.get(userId);
    if (!session || !session.connected || !session.stream) {
      console.error(`[SSHService] ❌ Session not found or not connected for user ${userId}`);
      return false;
    }

    try {
      console.log(`[SSHService] 📡 Setting up output handlers for user ${userId}`);
      
      // Ajouter les handlers à la liste
      session.outputHandlers.push(onData);
      session.errorHandlers.push(onError);

      // Si c'est le premier handler, configurer les listeners sur le stream
      if (session.outputHandlers.length === 1) {
        console.log(`[SSHService] 🔧 Configuring stream listeners (first handler)`);
        
        // Handler pour les données stdout
        session.stream.on('data', (data: Buffer) => {
          const text = data.toString('utf8');
          console.log(`[SSHService] 📥 Received data (${text.length} chars):`, text.substring(0, 100));
          session.outputHandlers.forEach(handler => {
            try {
              handler(text);
            } catch (err) {
              console.error(`[SSHService] Error in output handler:`, err);
            }
          });
        });

        // Handler pour les erreurs du stream
        session.stream.on('error', (err: Error) => {
          console.error(`[SSHService] ❌ Stream error:`, err);
          session.errorHandlers.forEach(handler => {
            try {
              handler(err.message);
            } catch (handlerErr) {
              console.error(`[SSHService] Error in error handler:`, handlerErr);
            }
          });
        });

        // Handler pour stderr
        if (session.stream.stderr) {
          session.stream.stderr.on('data', (data: Buffer) => {
            const text = data.toString('utf8');
            console.log(`[SSHService] 📥 Received stderr (${text.length} chars):`, text.substring(0, 100));
            session.outputHandlers.forEach(handler => {
              try {
                handler(text);
              } catch (err) {
                console.error(`[SSHService] Error in stderr handler:`, err);
              }
            });
          });
        }
        
        console.log(`[SSHService] ✅ Stream listeners configured successfully`);
      } else {
        console.log(`[SSHService] ℹ️ Stream listeners already configured, just added new handler (total: ${session.outputHandlers.length})`);
      }

      return true;
    } catch (err) {
      console.error(`[SSHService] ❌ Error configuring handlers for ${userId}:`, err);
      return false;
    }
  }

  /**
   * Nettoie toutes les sessions (utile au shutdown)
   */
  async cleanupAll(): Promise<void> {
    const userIds = Array.from(this.sessions.keys());
    await Promise.all(userIds.map(userId => this.closeSession(userId)));
  }
}

export const sshService = new SSHService();
