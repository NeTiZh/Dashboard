import Docker from 'dockerode';
import type { DockerServerConfig } from '../types/gameServer';
import fs from 'fs';
import path from 'path';

/**
 * Service pour gérer les conteneurs Docker
 */
export class DockerService {
  private static docker: Docker | null = null;
  private static initialized = false;
  public static isAvailable = false;

  /**
   * Initialise la connexion Docker
   * Ne lance pas d'erreur si Docker n'est pas disponible, juste logue l'erreur
   */
  static async initialize(): Promise<void> {
    if (this.initialized && this.docker) {
      return;
    }

    try {
      // Dockerode se connecte automatiquement via le socket Unix ou TCP
      // Par défaut, il utilise /var/run/docker.sock
      this.docker = new Docker();
      
      // Tester la connexion
      await this.docker.ping();
      this.initialized = true;
      this.isAvailable = true;
      console.log('✅ Docker connecté avec succès');
    } catch (error: any) {
      console.error('❌ Erreur connexion Docker:', error.message || error);
      this.isAvailable = false;
      this.initialized = false;
      this.docker = null;
      // Ne pas relancer l'erreur, juste logger
    }
  }

  /**
   * Vérifie si Docker est disponible
   * @deprecated Utiliser isAvailable directement
   */
  static isAvailableMethod(): boolean {
    return this.isAvailable;
  }

  /**
   * Récupère un conteneur par son nom
   */
  static async getContainer(containerName: string): Promise<Docker.Container | null> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        return null;
      }
    }

    try {
      const containers = await this.docker.listContainers({ all: true });
      const containerInfo = containers.find(c => 
        c.Names.some(name => name.includes(containerName))
      );

      if (containerInfo && this.docker) {
        return this.docker.getContainer(containerInfo.Id);
      }
      return null;
    } catch (err: any) {
      console.error(`Erreur récupération conteneur ${containerName}:`, err);
      return null;
    }
  }

  /**
   * Crée le répertoire de volumes s'il n'existe pas
   */
  private static ensureVolumePath(volumesPath: string): void {
    if (!fs.existsSync(volumesPath)) {
      fs.mkdirSync(volumesPath, { recursive: true });
      console.log(`📁 Répertoire de volumes créé: ${volumesPath}`);
    }
  }

  /**
   * Démarre un serveur Docker
   * Crée le conteneur s'il n'existe pas, ou le relance s'il est arrêté
   */
  static async startServer(server: DockerServerConfig): Promise<void> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        throw new Error('Docker n\'est pas disponible sur le VPS');
      }
    }

    try {
      // S'assurer que le répertoire de volumes existe
      this.ensureVolumePath(server.volumesPath);

      // Vérifier si le conteneur existe déjà
      let container = await this.getContainer(server.containerName);

      if (container) {
        // Le conteneur existe, vérifier son statut
        const containerInfo = await container.inspect();
        
        if (containerInfo.State.Running) {
          console.log(`✅ Conteneur ${server.containerName} déjà en cours d'exécution`);
          return;
        } else {
          // Redémarrer le conteneur existant
          console.log(`🔄 Redémarrage du conteneur ${server.containerName}...`);
          await container.start();
          console.log(`✅ Conteneur ${server.containerName} redémarré avec succès`);
          return;
        }
      }

      // Le conteneur n'existe pas, le créer
      console.log(`🚀 Création et démarrage du conteneur ${server.containerName}...`);

      // Préparer les variables d'environnement
      const envVars: string[] = [];
      if (server.env) {
        Object.entries(server.env).forEach(([key, value]) => {
          envVars.push(`${key}=${value}`);
        });
      }

      // Pour Minecraft, ajouter EULA=TRUE si non défini (obligatoire)
      if (server.type === 'minecraft') {
        if (!envVars.some(e => e.startsWith('EULA='))) {
          envVars.push('EULA=TRUE');
        }
      }

      // Configuration du conteneur
      const containerConfig: Docker.ContainerCreateOptions = {
        Image: server.image,
        name: server.containerName,
        Env: envVars,
        HostConfig: {
          Binds: [
            `${server.volumesPath}:/data`
          ],
          PortBindings: {
            [`${server.port}/tcp`]: [{ HostPort: server.port.toString() }]
          },
          RestartPolicy: {
            Name: 'unless-stopped'
          }
        },
        ExposedPorts: {
          [`${server.port}/tcp`]: {}
        }
      };

      // Créer le conteneur
      if (!this.docker) {
        throw new Error('Docker n\'est pas disponible');
      }
      container = await this.docker.createContainer(containerConfig);
      
      // Démarrer le conteneur
      await container.start();
      
      console.log(`✅ Conteneur ${server.containerName} créé et démarré avec succès`);
    } catch (err: any) {
      console.error(`❌ Erreur démarrage serveur Docker ${server.containerName}:`, err);
      throw new Error(`Erreur démarrage conteneur: ${err.message}`);
    }
  }

  /**
   * Arrête un serveur Docker
   */
  static async stopServer(server: DockerServerConfig): Promise<void> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        throw new Error('Docker n\'est pas disponible sur le VPS');
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        throw new Error(`Conteneur ${server.containerName} non trouvé`);
      }

      const containerInfo = await container.inspect();
      
      if (!containerInfo.State.Running) {
        console.log(`⚠️ Conteneur ${server.containerName} déjà arrêté`);
        return;
      }

      console.log(`🛑 Arrêt du conteneur ${server.containerName}...`);
      await container.stop();
      console.log(`✅ Conteneur ${server.containerName} arrêté avec succès`);
    } catch (err: any) {
      console.error(`❌ Erreur arrêt serveur Docker ${server.containerName}:`, err);
      throw new Error(`Erreur arrêt conteneur: ${err.message}`);
    }
  }

  /**
   * Redémarre un serveur Docker
   */
  static async restartServer(server: DockerServerConfig): Promise<void> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        throw new Error('Docker n\'est pas disponible sur le VPS');
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        // Si le conteneur n'existe pas, le créer et le démarrer
        await this.startServer(server);
        return;
      }

      const containerInfo = await container.inspect();
      
      if (containerInfo.State.Running) {
        console.log(`🔄 Redémarrage du conteneur ${server.containerName}...`);
        await container.restart();
        console.log(`✅ Conteneur ${server.containerName} redémarré avec succès`);
      } else {
        // Si le conteneur est arrêté, le démarrer
        console.log(`🚀 Démarrage du conteneur ${server.containerName}...`);
        await container.start();
        console.log(`✅ Conteneur ${server.containerName} démarré avec succès`);
      }
    } catch (err: any) {
      console.error(`❌ Erreur redémarrage serveur Docker ${server.containerName}:`, err);
      throw new Error(`Erreur redémarrage conteneur: ${err.message}`);
    }
  }

  /**
   * Récupère les statistiques CPU/RAM d'un conteneur Docker
   */
  static async getStats(server: DockerServerConfig): Promise<{
    cpu: number; // Pourcentage CPU
    memory: number; // Mémoire utilisée en MB
    memoryLimit: number; // Limite mémoire en MB
    pid: number | null;
    status: 'running' | 'stopped' | 'not_found';
  }> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        return {
          cpu: 0,
          memory: 0,
          memoryLimit: 0,
          pid: null,
          status: 'not_found'
        };
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        return {
          cpu: 0,
          memory: 0,
          memoryLimit: 0,
          pid: null,
          status: 'not_found'
        };
      }

      const containerInfo = await container.inspect();
      
      if (!containerInfo.State.Running) {
        return {
          cpu: 0,
          memory: 0,
          memoryLimit: 0,
          pid: containerInfo.State.Pid || null,
          status: 'stopped'
        };
      }

      // Récupérer les stats en temps réel
      const stats = await new Promise<any>((resolve, reject) => {
        container.stats({ stream: false }, (err, data) => {
          if (err) reject(err);
          else resolve(data);
        });
      });

      // Calculer le CPU en pourcentage
      // Docker stats fournit cpu_stats et precpu_stats
      const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - (stats.precpu_stats?.cpu_usage?.total_usage || 0);
      const systemDelta = stats.cpu_stats.system_cpu_usage - (stats.precpu_stats?.system_cpu_usage || 0);
      const numCpus = stats.cpu_stats.online_cpus || 1;
      
      let cpuPercent = 0;
      if (systemDelta > 0 && cpuDelta > 0) {
        cpuPercent = (cpuDelta / systemDelta) * numCpus * 100;
      }

      // Mémoire en bytes -> MB
      const memoryBytes = stats.memory_stats.usage || 0;
      const memoryMB = Math.round(memoryBytes / 1024 / 1024);
      
      // Limite mémoire en bytes -> MB
      const memoryLimitBytes = stats.memory_stats.limit || 0;
      const memoryLimitMB = Math.round(memoryLimitBytes / 1024 / 1024);

      return {
        cpu: Math.round(cpuPercent * 100) / 100, // Arrondir à 2 décimales
        memory: memoryMB,
        memoryLimit: memoryLimitMB,
        pid: containerInfo.State.Pid || null,
        status: 'running'
      };
    } catch (err: any) {
      console.error(`❌ Erreur récupération stats Docker ${server.containerName}:`, err);
      return {
        cpu: 0,
        memory: 0,
        memoryLimit: 0,
        pid: null,
        status: 'not_found'
      };
    }
  }

  /**
   * Récupère le statut d'un conteneur
   */
  static async getStatus(server: DockerServerConfig): Promise<'running' | 'stopped' | 'not_found'> {
    if (!this.isAvailable) {
      return 'not_found';
    }
    
    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        return 'not_found';
      }

      const containerInfo = await container.inspect();
      return containerInfo.State.Running ? 'running' : 'stopped';
    } catch (err) {
      return 'not_found';
    }
  }

  /**
   * Récupère les logs d'un conteneur (historique)
   */
  static async getLogs(server: DockerServerConfig, options: { tail?: number; since?: string } = {}): Promise<string> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        throw new Error('Docker n\'est pas disponible sur le VPS');
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        throw new Error(`Conteneur ${server.containerName} non trouvé`);
      }

      const logs = await new Promise<Buffer>((resolve, reject) => {
        const opts: Docker.ContainerLogsOptions & { follow?: false } = {
          stdout: true,
          stderr: true,
          follow: false, // Pas de follow pour récupérer l'historique
          tail: options.tail || 100,
          timestamps: false
        };
        
        if (options.since) {
          opts.since = options.since;
        }

        container.logs(opts, (err: Error | null, stream: Buffer | undefined) => {
          if (err) {
            reject(err);
            return;
          }

          if (!stream) {
            resolve(Buffer.from(''));
            return;
          }

          // Avec follow: false, on reçoit directement un Buffer
          resolve(Buffer.isBuffer(stream) ? stream : Buffer.from(''));
        });
      });

      return logs.toString('utf8');
    } catch (err: any) {
      console.error(`❌ Erreur récupération logs Docker ${server.containerName}:`, err);
      throw new Error(`Erreur récupération logs: ${err.message}`);
    }
  }

  /**
   * Crée un stream de logs en temps réel pour un conteneur
   * Retourne un EventEmitter qui émet des événements 'data' avec les lignes de logs
   */
  static async getLogsStream(server: DockerServerConfig, callback: (line: string, isError: boolean) => void): Promise<() => void> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        callback('❌ Docker n\'est pas disponible sur le VPS', true);
        return () => {}; // Fonction de nettoyage vide
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        throw new Error(`Conteneur ${server.containerName} non trouvé`);
      }

      const containerInfo = await container.inspect();
      if (!containerInfo.State.Running) {
        callback('⚠️ Conteneur arrêté. Les logs apparaîtront ici une fois le conteneur démarré.', false);
        return () => {}; // Fonction de nettoyage vide
      }

      // Récupérer les logs historiques d'abord
      try {
        const history = await this.getLogs(server, { tail: 100 });
        const lines = history.split('\n').filter(line => line.trim());
        lines.forEach(line => {
          // Docker logs combine stdout et stderr, on essaie de détecter les erreurs
          const isError = line.toLowerCase().includes('error') || line.toLowerCase().includes('exception');
          callback(line, isError);
        });
      } catch (err) {
        // Ignorer si pas de logs historiques
      }

      // Créer le stream en temps réel
      const opts: Docker.ContainerLogsOptions & { follow: true } = {
        stdout: true,
        stderr: true,
        follow: true, // Stream en temps réel
        tail: 0, // Ne pas inclure les logs historiques (déjà envoyés)
        timestamps: false
      };

      const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => {
        container.logs(opts, (err: Error | null, logStream: NodeJS.ReadableStream | undefined) => {
          if (err) {
            reject(err);
            return;
          }
          if (!logStream) {
            reject(new Error('Stream non disponible'));
            return;
          }
          resolve(logStream);
        });
      });

      let buffer = '';
      
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || ''; // Garder la dernière ligne incomplète dans le buffer
        
        lines.forEach(line => {
          if (line.trim()) {
            const isError = line.toLowerCase().includes('error') || line.toLowerCase().includes('exception');
            callback(line, isError);
          }
        });
      });

      stream.on('error', (err: Error) => {
        console.error(`Erreur stream logs Docker ${server.containerName}:`, err);
        callback(`❌ Erreur stream logs: ${err.message}`, true);
      });

      stream.on('end', () => {
        callback('⚠️ Stream de logs terminé', false);
      });

      // Retourner une fonction de nettoyage
      return () => {
        try {
          if ('destroy' in stream && typeof stream.destroy === 'function') {
            stream.destroy();
          } else if ('end' in stream && typeof stream.end === 'function') {
            stream.end();
          }
        } catch (e) {
          // Ignorer
        }
      };
    } catch (err: any) {
      console.error(`❌ Erreur création stream logs Docker ${server.containerName}:`, err);
      callback(`❌ Erreur: ${err.message}`, true);
      return () => {}; // Fonction de nettoyage vide
    }
  }

  /**
   * Envoie une commande au conteneur (console interactive)
   * Pour Minecraft, utilise l'API RCON ou exec directement dans le conteneur
   */
  static async sendCommand(server: DockerServerConfig, command: string): Promise<string> {
    if (!this.docker || !this.isAvailable) {
      await this.initialize();
      if (!this.isAvailable || !this.docker) {
        throw new Error('Docker n\'est pas disponible sur le VPS');
      }
    }

    try {
      const container = await this.getContainer(server.containerName);
      
      if (!container) {
        throw new Error(`Conteneur ${server.containerName} non trouvé`);
      }

      const containerInfo = await container.inspect();
      if (!containerInfo.State.Running) {
        throw new Error('Conteneur arrêté');
      }

      // Pour Minecraft, on peut utiliser exec pour exécuter des commandes dans le conteneur
      // La plupart des images Minecraft supportent l'envoi de commandes via stdin
      const exec = await container.exec({
        Cmd: ['rcon-cli'], // Certaines images ont rcon-cli
        AttachStdout: true,
        AttachStdin: true,
        AttachStderr: true,
        Tty: false
      });

      // Alternative : utiliser exec avec la commande directement
      // Pour itzg/minecraft-server, on peut utiliser mc-send-to-console ou directement echo vers /proc/pid/fd/0
      // Mais la méthode la plus simple est d'utiliser exec avec la commande complète
      
      // Pour les serveurs Minecraft, on peut aussi utiliser l'API REST si disponible
      // ou envoyer directement la commande via exec
      
      // Méthode générique : exécuter la commande dans le conteneur
      const execInstance = await container.exec({
        Cmd: ['sh', '-c', `echo "${command}" > /proc/1/fd/0`],
        AttachStdout: true,
        AttachStderr: true,
        Tty: false
      });

      // Pour itzg/minecraft-server, utiliser mc-send-to-console si disponible
      // Sinon, utiliser l'API REST du serveur Minecraft
      const result = await new Promise<string>((resolve, reject) => {
        execInstance.start({ hijack: true, stdin: false }, (err, stream) => {
          if (err) {
            reject(err);
            return;
          }

          let output = '';
          stream?.on('data', (chunk: Buffer) => {
            output += chunk.toString('utf8');
          });
          stream?.on('end', () => {
            resolve(output);
          });
          stream?.on('error', (err) => {
            reject(err);
          });
        });
      });

      return result;
    } catch (err: any) {
      // Si la méthode directe échoue, essayer avec rcon-cli ou mc-send-to-console
      try {
        const container = await this.getContainer(server.containerName);
        if (!container) {
          throw new Error(`Conteneur ${server.containerName} non trouvé`);
        }

        // Pour itzg/minecraft-server, utiliser mc-send-to-console
        const execInstance = await container.exec({
          Cmd: ['mc-send-to-console', command],
          AttachStdout: true,
          AttachStderr: true,
          Tty: false
        });

        const result = await new Promise<string>((resolve, reject) => {
          execInstance.start({ hijack: true, stdin: false }, (err, stream) => {
            if (err) {
              reject(err);
              return;
            }

            let output = '';
            stream?.on('data', (chunk: Buffer) => {
              output += chunk.toString('utf8');
            });
            stream?.on('end', () => {
              resolve(output);
            });
            stream?.on('error', (err) => {
              reject(err);
            });
          });
        });

        return result;
      } catch (secondErr: any) {
        console.error(`❌ Erreur envoi commande Docker ${server.containerName}:`, secondErr);
        // Pour l'instant, retourner un message indiquant que la commande a été envoyée
        // même si on ne peut pas récupérer la réponse
        return `Commande "${command}" envoyée au conteneur (réponse non disponible)`;
      }
    }
  }
}

