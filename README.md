# English Conversation Coach

Application web personnelle d'apprentissage de l'anglais (niveau B1-B2) : conversation en anglais avec l'API Mistral, correction des erreurs en français, sauvegarde locale.

**Phase 2 (socle)** — périmètre de cette version :

- Socle React + TypeScript (Vite), interface responsive.
- Écran Réglages : saisie de la clé API, choix du modèle (`mistral-small-latest` par défaut, `mistral-large-latest` en option), test de connexion.
- Conversation texte fonctionnelle avec l'API Mistral (appel direct depuis le navigateur, CORS validé par spike).
- Réponse JSON structurée : `reply`, `hasError`, `original`, `corrected`, `explanation_fr`.
- Repli propre : si le JSON est invalide ou incomplet, la réponse conversationnelle reste affichée et la correction est signalée « indisponible » avec bouton de redemande manuelle (pas de second appel systématique).
- Affichage des conversations (accueil) et des corrections (panneau latéral + cartes sous les messages).
- Sauvegarde locale (localStorage) et export JSON **sans la clé API** (exclue dans tous les cas, sans option d'inclusion).
- Gestion visible des erreurs réseau et API (bandeaux d'erreur en français).

Non inclus (phases suivantes) : dictée vocale (Web Speech API), synthèse vocale, visualiseur d'onde, thèmes de conversation, import JSON, optimisation mobile avancée.

## Installation

Prérequis : Node.js 18+ (développé et testé avec Node 22) et npm.

```bash
npm install
```

## Lancement

```bash
# Mode développement (http://localhost:5173)
npm run dev

# Build de production + prévisualisation
npm run build
npm run preview

# Tests unitaires
npm test
```

## Configuration

Aucune variable d'environnement n'est requise (voir `.env.example`).

1. Lancez l'application et ouvrez **Réglages**.
2. Collez votre clé API Mistral (créée sur [console.mistral.ai](https://console.mistral.ai)).
3. Choisissez le modèle et cliquez sur **Tester la connexion**, puis **Enregistrer**.

La clé est stockée uniquement dans le `localStorage` de votre navigateur. Elle n'est jamais dans le code source, jamais commitée, jamais incluse dans les exports.

> **Sécurité** : une clé API côté navigateur est extractible par toute personne ayant accès à la page (et par toute XSS). Réservez cette application à un usage personnel. Si vous la déployez sur une URL publique ou la partagez, un backend proxy devient obligatoire.

## Structure du projet

```
src/
├── types.ts                      # Modèle de données (Settings, Conversation, Message, Correction)
├── App.tsx                       # Navigation et état global (réglages, conversations)
├── screens/
│   ├── HomeScreen.tsx            # Liste des conversations, nouvelle conversation
│   ├── ChatScreen.tsx            # Conversation texte + panneau de corrections
│   └── SettingsScreen.tsx        # Clé API, modèle, test, export JSON
├── components/
│   ├── MessageBubble.tsx         # Bulle de message + carte de correction
│   ├── CorrectionCard.tsx        # Correction ou état « indisponible » + redemande
│   └── ErrorBanner.tsx           # Bandeau d'erreur
└── services/
    ├── mistralService.ts         # Appel API, erreurs typées, fenêtre glissante de 20 messages
    ├── correctionParser.ts       # Parsing/validation du JSON structuré (logique pure, testée)
    ├── storageService.ts         # localStorage + export JSON sans clé API
    └── prompts.ts                # Prompt système conversationnel + prompt de redemande
```

## Tests effectués (Phase 2)

- **Spike API (exécuté)** : `POST /v1/chat/completions` en `mistral-small-latest` → 200 ; preflight `OPTIONS` → 200 avec `access-control-allow-origin: *`, `allow-headers: Authorization, Content-Type`, `allow-methods: POST`. L'appel direct navigateur est viable, sans proxy.
- **Spike JSON structuré (exécuté)** : phrase avec erreur → `hasError: true` et correction complète ; phrase correcte → `hasError: false`. Schéma validé tel quel dans `prompts.ts`.
- **Tests unitaires (12 tests, `npm test`)** : parsing du JSON structuré (cas valide avec/sans erreur, JSON invalide, champs incomplets, `reply` absent), parsing de la redemande de correction, export JSON (exclusion de la clé API vérifiée par test, inclusion des conversations et corrections).
- **Typecheck strict + build de production** : `npm run build` (tsc --noEmit + vite build).

## Limites restantes connues

- Le spike API a été exécuté par `curl` depuis un sandbox, pas depuis un navigateur : une confirmation par `fetch` dans le navigateur cible (Chrome/Edge à jour) reste à faire.
- Micro, synthèse vocale et permissions d'iframe Canvas : **non testés** (environnement sans navigateur). La Phase 3 est conditionnée à leur validation manuelle.
- Pas de streaming des réponses (réponse complète puis affichage).
- Pas d'import JSON (export uniquement en Phase 2).
- Pas de thèmes de conversation ni de reprise guidée (Phase ultérieure).
- L'historique envoyé à l'API est limité aux 20 derniers messages.
- Correctif d'un seul type d'erreur par message (choix pédagogique assumé).
- Mobile : interface responsive de base, optimisation avancée reportée.

## Créer le dépôt GitHub et pousser le projet

1. Sur GitHub, créez un dépôt **vide** nommé `english-conversation-coach` (sans README, sans .gitignore, sans licence — pour éviter tout conflit au premier push).
2. Communiquez le nom complet `owner/english-conversation-coach` à l'assistant : le projet étant préparé dans un sandbox, c'est lui qui effectuera le push (vous ne pouvez pas accéder directement aux fichiers du sandbox).

Commandes utilisées pour le push (pour référence) :

```bash
git remote add origin https://github.com/<owner>/english-conversation-coach.git
git push -u origin main
```

## Phase 3 (à lancer après validation)

Dictée vocale (Web Speech API, `en-US`, texte transcrit éditable avant envoi, états micro explicites, repli texte), synthèse vocale (`speechSynthesis`, voix anglaise féminine avec sélection manuelle, vitesse réglable, sous-titres), visualiseur d'onde **simulé et labelisé** (pas d'accès au signal audio via `speechSynthesis`). Prérequis : validation manuelle du micro, de la synthèse vocale et des permissions d'iframe dans le Canvas.
