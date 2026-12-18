# GameCam

Laser game en réalité augmentée, joué avec un simple téléphone, dans le navigateur. On vise de vrais adversaires à travers sa caméra ; les armes, les dégâts et les points de vie sont virtuels.

React, TypeScript, Tailwind, Three.js, MediaPipe, WebRTC · Node.js, Express, Socket.IO · MongoDB

## Les deux modes

| | Sur place (principal) | À distance |
|---|---|---|
| Joueurs | 2, dans le même lieu | 2 à 4, chacun chez soi |
| À l'écran | Sa propre caméra arrière | La vidéo des adversaires |
| Viser | En bougeant le téléphone, viseur fixe au centre | En cliquant ou touchant la vidéo |
| Se cacher | Au cœur du jeu | -5 HP par seconde après 4 s hors champ |
| Qui détecte | Le téléphone du tireur | L'appareil de la cible |
| Modes | One vs One | One vs One, Free For All, Team Battle |

## Démarrer

Il faut Node.js 22.18 ou plus récent, et MongoDB sur `127.0.0.1:27017` (ou une autre adresse dans `server/.env`).

```bash
npm install
npm run dev:lan
```

Le premier lancement crée `server/.env` et télécharge le modèle de détection (6 Mo).

| Commande | Effet |
|---|---|
| `npm run dev:lan` | API et client en HTTPS, accessibles depuis les téléphones du même Wi-Fi |
| `npm run dev` | Idem en HTTP, sur ce PC seulement : http://localhost:5173 |
| `npm test` | Tests des règles de combat et de l'API (base MongoDB temporaire) |
| `npm run typecheck` | Vérification TypeScript |
| `npm run build` puis `npm start` | Version compilée, servie par Express sur le port 4000 |

### Jouer sur place avec deux téléphones

1. Connectez le PC et les deux téléphones au même Wi-Fi, puis lancez `npm run dev:lan`.
2. Sur chaque téléphone, ouvrez l'adresse `https://192.168.x.x:5173` affichée. S'il y en a plusieurs, prenez celle de la carte Wi-Fi.
3. Acceptez l'avertissement de sécurité : le certificat est auto-signé, et les navigateurs exigent HTTPS pour la caméra.
4. Créez un compte sur chaque téléphone, puis une room « Sur place ». L'autre joueur entre le code.

Si la page ne s'ouvre pas, autorisez Node.js dans le pare-feu Windows pour les réseaux privés.

## Comment un tir est jugé

**Sur place**, au moment où le joueur touche FIRE ([`sight.ts`](client/src/lib/sight.ts)) :

1. Le téléphone analyse l'image de cet instant : d'abord la partie centrale, pour voir loin, puis l'image entière si personne n'y est trouvé.
2. Il regarde si le centre du viseur est dans la silhouette exacte d'une personne. Si deux silhouettes se superposent, la plus grande est touchée.
3. Certitude sous 30 % : tir raté. Entre 30 et 70 % : « cible non identifiée », aucun dégât et aucune munition perdue. Au-delà : touché.
4. Il envoie au serveur la cible et la zone. Le serveur vérifie la cadence, les munitions, la cible et la caméra, puis applique les dégâts.

**À distance**, chaque appareil envoie la position de son propre joueur dix fois par seconde. Le serveur compare le point visé aux positions des 600 dernières millisecondes, pour compenser le retard de la vidéo.

Dans les deux cas, [`match.ts`](server/src/game/match.ts) a le dernier mot. Dégâts de l'arme × 2 à la tête, × 1 au corps, × 0,5 sur un bras ou une jambe : avec le Plasma, 40, 20 et 10 HP.

## Vie privée

- **Aucune image ne passe par le serveur.** Sur place, la vidéo ne quitte pas le téléphone. À distance, elle va directement d'un joueur à l'autre, chiffrée.
- **Pas de reconnaissance faciale.** La détection voit une silhouette, pas une identité.
- **Rien n'est envoyé à Google.** MediaPipe transmet par défaut des statistiques d'usage (sans image). La règle `connect-src` les bloque, d'où un avertissement normal dans la console. Si vous l'assouplissez, vous devrez en informer les joueurs.
- **Sur place, les rooms sont toujours privées.** Le jeu n'organise jamais de rencontre entre inconnus.

## Où trouver quoi

| Fichier | Contenu |
|---|---|
| [`server/src/game/catalog.ts`](server/src/game/catalog.ts) | **Équilibrage** : armes, dégâts par zone, durées, objets, prix, récompenses |
| [`server/src/game/match.ts`](server/src/game/match.ts) | Règles de combat, sans réseau ni base de données |
| [`server/src/rooms.ts`](server/src/rooms.ts) | Rooms, joueurs prêts, déroulement et enregistrement des matchs |
| [`server/src/realtime.ts`](server/src/realtime.ts) | Événements Socket.IO et leur validation |
| [`client/src/lib/sight.ts`](client/src/lib/sight.ts) | Sur place : ce qui se trouve sous le viseur |
| [`client/src/lib/vision.ts`](client/src/lib/vision.ts) | Exécute la détection dans un processus séparé, pour garder l'affichage fluide |
| [`client/src/three/weapons.ts`](client/src/three/weapons.ts) | **Armes en 3D**, modélisées par le code |
| [`client/src/three/stage.ts`](client/src/three/stage.ts) | Arme en main : recul, rechargement, tirs, étincelles |
| [`client/src/lib/sound.ts`](client/src/lib/sound.ts) | Sons synthétisés, sans fichier audio |
| [`client/src/lib/pose.ts`](client/src/lib/pose.ts), [`mesh.ts`](client/src/lib/mesh.ts) | À distance : silhouette du joueur, connexions vidéo |
| [`client/src/pages/room/`](client/src/pages/room/) | Lobby, les deux arènes, interface de combat (`hud.tsx`), résultats |

## Avant une mise en ligne

1. **HTTPS et `NODE_ENV=production`**, derrière un proxy inverse (Caddy, nginx) qui transmet les WebSockets et l'en-tête `Host`.
2. **Un serveur TURN** pour le mode à distance (coturn avec `use-auth-secret`), à renseigner dans `server/.env`. Sans lui, une partie des joueurs en 4G ou derrière un réseau d'entreprise ne se verront pas. Le mode sur place n'en a pas besoin.
3. **La modération.** Les signalements sont enregistrés dans la collection `reports`, mais aucune interface ne permet encore de les traiter.
4. **Les mineurs.** L'âge est déclaratif : 13 ans minimum, rooms privées uniquement avant 18 ans. À faire valider juridiquement.

## Limites connues

- **Sur place, toute personne visée compte comme l'adversaire**, y compris un passant, une affiche ou un écran. Le jeu le rappelle avant chaque partie.
- Un client modifié peut envoyer de faux tirs ou une fausse position. Le serveur impose la cadence et les munitions ; une protection complète demanderait d'analyser la vidéo côté serveur.
- Les iPhone ne vibrent pas : Safari ne le permet pas. Le flash rouge et le son préviennent le joueur touché.
- Les rooms vivent en mémoire : un redémarrage interrompt les parties, et il faudra Redis pour plusieurs instances.
- À distance, chaque joueur envoie sa vidéo à tous les autres. Au-delà de 4, il faudra un serveur vidéo (SFU) comme mediasoup ou LiveKit.

## Pas encore développé

Sur place à 3 joueurs ou plus (identification par couleur), tournois, traitement des signalements, Premium et paiement, Battle Pass, application native (radar UWB), reconnaissance des joueurs par leur apparence (Python).
