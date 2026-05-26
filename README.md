# Dashboard Monitoring PM2 - Bots Discord

Dashboard web en Node.js pour le suivi et le contrôle des instances PM2 des bots holden_v2 et holden_casino.

## Fonctionnalités

* Contrôle PM2 : Start / Stop / Restart (par bot ou global).
* Métriques en direct : CPU, RAM, Uptime et graphiques dynamiques via Chart.js.
* Flux de logs : Streaming de stdout et stderr via Socket.IO avec option de nettoyage.
* Sécurité : Restriction des accès par session (express-session) et chiffrement des mots de passe (bcrypt).

## Installation et configuration

### 1. Dépendances
Installez les modules nécessaires :
npm install

### 2. Configuration des chemins de logs
Ajustez la constante LOGS_DIR dans app.js avec le chemin absolu de votre répertoire de bots :

const LOGS_DIR = '/home/ubuntu/discord-bots';

Le dashboard requiert la structure de fichiers suivante :
* /home/ubuntu/discord-bots/holden_v2-out.log
* /home/ubuntu/discord-bots/holden_v2-error.log
* /home/ubuntu/discord-bots/holden_casino-out.log
* /home/ubuntu/discord-bots/holden_casino-error.log

### 3. Démarrage
Lancez l'application :
node app.js

Le dashboard écoute par défaut sur le port 3000 (ex: http://127.0.0.1:3000).

## Structure du projet

bot-dashboard/
├── app.js             # Serveur Express, logique PM2 et WebSockets
├── package.json       # Dépendances et scripts
├── views/             # Templates EJS (login, dashboard, logs)
└── public/            # Assets statiques (style.css)

## Dépannage

### Échec de connexion au port 3000 (Timeout)

Si l'interface ne répond pas, validez la configuration du pare-feu sur le VPS :

Avec UFW (Ubuntu) :
sudo ufw allow 3000/tcp && sudo ufw reload

Avec iptables :
sudo iptables -A INPUT -p tcp --dport 3000 -j ACCEPT
sudo iptables-save

Vérification de l'écoute du processus :
sudo ss -tlnp | grep 3000

Note : Si le blocage persiste, vérifiez les règles de sécurité réseau (Security Groups) dans la console de votre hébergeur (OVH, Scaleway, etc.).

### Problèmes d'accès aux logs ou à PM2
* Droits d'accès : Assurez-vous que l'utilisateur qui exécute app.js possède les permissions en lecture/écriture sur le répertoire /home/ubuntu/discord-bots/.
* Contexte PM2 : Vérifiez que PM2 est initialisé et actif sous le même utilisateur système (exécutez pm2 list pour validation).

## Licence
ISC
