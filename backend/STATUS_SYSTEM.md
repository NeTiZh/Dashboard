# Système de Statuts pour les Serveurs de Jeu

Ce système permet de définir des statuts manuels pour les serveurs de jeu directement dans le fichier `game-servers.config.json`.

## Statuts Disponibles

### Statuts Automatiques (gérés par PM2)
- `online` : Serveur en ligne (détecté automatiquement)
- `offline` : Serveur hors ligne (détecté automatiquement)
- `launching` : Serveur en cours de démarrage (détecté automatiquement)

**Note** : Les statuts automatiques prennent **toujours le dessus** sur les statuts manuels. Si un serveur est réellement en ligne, il affichera "En ligne" même si un statut manuel est défini.

### Statuts Manuels (à définir dans la config)

#### 1. `construction` 🚧
**Utilisation** : Serveur en cours de configuration/setup
```json
{
  "status": "construction"
}
```
- **Couleur** : Jaune
- **Message** : "Serveur en construction"
- **Description** : "Ce serveur est actuellement en cours de configuration. Il sera bientôt disponible."

#### 2. `maintenance` 🔧
**Utilisation** : Serveur en maintenance
```json
{
  "status": "maintenance"
}
```
- **Couleur** : Orange
- **Message** : "Serveur en maintenance"
- **Description** : "Ce serveur est actuellement en maintenance. Il sera de retour sous peu."

#### 3. `planned` 📅
**Utilisation** : Serveur planifié pour le futur
```json
{
  "status": "planned"
}
```
- **Couleur** : Bleu
- **Message** : "Serveur planifié"
- **Description** : "Ce serveur est planifié et sera disponible prochainement."

#### 4. `paused` ⏸️
**Utilisation** : Serveur temporairement en pause
```json
{
  "status": "paused"
}
```
- **Couleur** : Gris
- **Message** : "Serveur en pause"
- **Description** : "Ce serveur est temporairement en pause."

## Comment Utiliser

### Exemple 1 : Serveur en construction (sans PM2)
```json
{
  "id": "server-project-zomboid",
  "name": "Serveur Project Zomboid",
  "type": "project-zomboid",
  "ip": "51.178.53.38",
  "port": 16261,
  "pm2Name": null,
  "status": "construction"
}
```

### Exemple 2 : Serveur en maintenance (avec PM2)
```json
{
  "id": "server-palworld",
  "name": "serveur palworld",
  "type": "palworld",
  "ip": "51.178.53.38",
  "port": 8211,
  "pm2Name": "palworld",
  "status": "maintenance"
}
```
**Note** : Si le serveur est réellement en ligne (détecté par PM2), il affichera "En ligne". Le statut "maintenance" ne s'affichera que si le serveur est offline.

### Exemple 3 : Serveur normal (sans statut manuel)
```json
{
  "id": "server-holden",
  "name": "Serveur de DEV",
  "type": "gmod",
  "ip": "51.178.53.38",
  "port": 33190,
  "pm2Name": "gmod_dev"
}
```
Le statut sera automatiquement détecté par PM2 (online/offline).

## Comportement

**Les statuts manuels prennent TOUJOURS le dessus sur les statuts automatiques.**

1. **Si un statut manuel est défini** :
   - Le statut manuel est **toujours affiché**, même si le serveur est en ligne
   - Les métriques PM2 sont quand même récupérées si le serveur a un `pm2Name`
   - Utile pour indiquer une maintenance planifiée, une construction, etc.

2. **Si aucun statut manuel n'est défini** :
   - Le système utilise les statuts automatiques de PM2 (online/offline/launching)
   - Si le serveur n'a pas de `pm2Name` → Affiche "Arrêté"

## Ajouter un Nouveau Statut

Pour ajouter un nouveau statut, modifiez les fichiers :
- `backend/src/utils/serverStatus.ts`
- `frontend/src/utils/serverStatus.ts`

Ajoutez votre statut dans l'objet `SERVER_STATUS_CONFIGS` :

```typescript
export const SERVER_STATUS_CONFIGS: Record<string, ServerStatusConfig> = {
  // ... statuts existants
  mon_nouveau_statut: {
    label: 'Mon Nouveau Statut',
    icon: '🎮',
    bgColor: 'bg-purple-500',
    badgeColor: 'bg-purple-400',
    badgeTextColor: 'text-purple-900',
    message: 'Message du statut',
    description: 'Description détaillée',
    showMetrics: false // true pour afficher les métriques, false pour un message personnalisé
  }
};
```

Ensuite, utilisez-le dans `game-servers.config.json` :
```json
{
  "status": "mon_nouveau_statut"
}
```

