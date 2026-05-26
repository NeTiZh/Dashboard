import { Server as SocketIOServer, Socket } from 'socket.io';
import { sshService } from '../services/sshService';

export function setupSSHSocket(io: SocketIOServer) {
  io.on('connection', (socket: Socket) => {
    console.log('🔌 [SSHSocket] Client connecté pour SSH:', socket.id);

    // S'abonner à la console SSH
    socket.on('ssh-subscribe', async (data: { userId: string }) => {
      console.log('📡 [SSHSocket] ssh-subscribe reçu:', data);
      
      const userId = data.userId;
      const session = sshService.getSession(userId);

      if (!session || !session.connected) {
        console.error('❌ [SSHSocket] Session SSH non active pour userId:', userId);
        socket.emit('ssh-error', { message: 'Session SSH non active. Veuillez vous connecter d\'abord.' });
        return;
      }

      console.log('✅ [SSHSocket] Session SSH trouvée et connectée pour userId:', userId);

      // Configurer les handlers de sortie si pas déjà configuré
      const success = sshService.setupOutputHandlers(
        userId,
        (outputData: string) => {
          console.log('📤 [SSHSocket] Émission ssh-output vers client:', socket.id, '(', outputData.length, 'chars)');
          socket.emit('ssh-output', { data: outputData });
        },
        (error: string) => {
          console.error('❌ [SSHSocket] Erreur SSH:', error);
          socket.emit('ssh-error', { message: error });
        }
      );

      if (!success) {
        console.error('❌ [SSHSocket] Erreur configuration handlers SSH');
        socket.emit('ssh-error', { message: 'Erreur configuration handlers SSH' });
        return;
      }

      console.log('✅ [SSHSocket] Handlers SSH configurés avec succès');
      socket.emit('ssh-subscribed', { message: 'Connecté à la console SSH' });
    });

    // Envoyer une commande
    socket.on('ssh-command', async (data: { userId: string; command: string }) => {
      const { userId, command } = data;
      console.log('📥 [SSHSocket] ssh-command reçu de', socket.id, 'pour userId:', userId, '- commande:', command);
      
      if (!command || !command.trim()) {
        console.log('⚠️ [SSHSocket] Commande vide, ignorée');
        return;
      }

      const success = sshService.sendCommand(userId, command);
      
      if (!success) {
        console.error('❌ [SSHSocket] Échec envoi commande');
        socket.emit('ssh-error', { message: 'Erreur envoi commande. Vérifiez que la session SSH est active.' });
      }
    });

    // Se désabonner
    socket.on('ssh-unsubscribe', () => {
      console.log('🔌 [SSHSocket] ssh-unsubscribe reçu de', socket.id);
      // Pas besoin de nettoyer, la session reste active pour l'utilisateur
    });

    socket.on('disconnect', () => {
      console.log('🔌 [SSHSocket] Client déconnecté:', socket.id);
      // Ne pas fermer la session SSH, elle reste active pour l'utilisateur
      // même si le socket se déconnecte (l'utilisateur peut se reconnecter)
    });
  });
}
