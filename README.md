# English Conversation Coach

Application web personnelle d'apprentissage de l'anglais (niveau B1-B2) : conversation en anglais avec l'API Mistral (texte et voix), correction des erreurs en français, lecture audio des réponses, sauvegarde locale.

## Périmètre actuel (Phases 2 et 3)

**Phase 2 — socle :** React + TypeScript (Vite), Réglages (clé API, modèle `mistral-small-latest` / `mistral-large-latest`, test de connexion), conversation texte avec l'API Mistral, réponse JSON structurée (`reply`, `hasError`, `original`, `corrected`, `explanation_fr`), repli propre si JSON invalide (réponse affichée, correction « indisponible » avec redemande manuelle), affichage des conversations et corrections, sauvegarde localStorage, export JSON **sans la clé API**, gestion visible des erreurs réseau/API.

**Phase 3 — voix :**

- **Dictée vocale en mode continu** (Web Speech API, `en-US`, `continuous = true`, résultats intermédiaires affichés en direct) : le micro reste actif pendant les hésitations et les pauses ; **seul le clic sur « ⏹️ Arrêter » désactive l'écoute**. Si Chrome termine malgré tout la session (`onend` après un silence), l'application la **relance automatiquement** (court délai, garde-fous anti-double-instance et anti-boucle, coupe-circuit après 5 relances en 10 s). Indicateur visible « Écoute continue active » et notice en cas de relance. La transcription finale est cumulée et **survit aux redémarrages** (résultats traités à partir de `resultIndex`, intermédiaire affiché séparément, préfixe du champ préservé) ; elle reste **modifiable** et n'est envoyée qu'après clic sur « Envoyer ». Erreurs gérées : micro refusé, absence de parole (non fatale), réseau, reconnaissance indisponible, `InvalidStateError`. Arrêt propre de la reconnaissance (arrêt volontaire, changement d'écran, destruction du composant). Le mode texte reste toujours disponible en repli.

> **RISQUE CONNU — micro ouvert pendant la lecture de l'IA** : désormais, **à chaque envoi le micro est suspendu pendant toute la génération et la lecture de la réponse** (y compris pour un envoi manuel fait pendant l'écoute), ce qui élimine le risque d'auto-transcription de la voix de l'IA sur ce parcours. Risque résiduel : le bouton « 🔊 Écouter » (réécoute manuelle d'une ancienne réponse) pendant que le micro est allumé peut encore être capté par la dictée.

- **Commande vocale d'envoi** (ex. « Stop », configurable dans les Réglages, ex. « Stop and send ») : prononcée en fin de dictée, elle **arrête immédiatement le micro** (intention d'écoute à false AVANT l'arrêt, timer de relance annulé, session invalidée) puis **envoie le texte à l'IA une seule fois** (garde-fou anti-double-envoi). La commande est retirée du message et les espaces/ponctuations restantes nettoyés. Détection **uniquement dans les résultats finaux** (jamais les intermédiaires), en **fin de texte**, **mot complet**, casse ignorée, ponctuation finale tolérée. Si le texte restant est vide : aucun envoi, message d'aide « Dictez d'abord votre message, puis dites Stop pour l'envoyer. ». Confirmation discrète « Commande détectée, message envoyé. ». Le bouton « Envoyer » manuel et l'édition du texte restent disponibles.
- **Reprise automatique du micro après la réponse de l'IA** (réglage « Reprendre automatiquement le micro après la réponse de l'IA », **activé par défaut**) : après un envoi fait pendant que le micro était allumé (commande vocale ou envoi manuel en écoute), le micro se rallume tout seul ~400 ms après la fin de la lecture. Machine à états explicite : `idle` / `waitingForAI` (« L'IA réfléchit ») / `aiSpeaking` (« L'IA parle, micro temporairement coupé »), combinée à l'état du micro (« À vous, micro en écoute », « Micro coupé manuellement »). Distinction stricte entre **suspension temporaire** (tour de l'IA) et **arrêt volontaire** (bouton « Arrêter », accessible dans toutes les phases) : l'arrêt manuel interdit toute reprise automatique. Pas de reprise non plus après destruction du composant, changement d'écran, page en arrière-plan, réglage désactivé, ou si le micro n'était pas allumé avant l'envoi. Chaque réponse porte un **identifiant** : une ancienne utterance (annulée ou terminée tardivement) ne peut pas relancer le micro. Pendant `aiSpeaking`, les résultats de reconnaissance sont ignorés et aucune commande n'est déclenchée. Si le navigateur refuse la reprise (pas de geste utilisateur), un bouton **« 🎙️ Reprendre le micro »** apparaît avec un message clair — sans boucle de tentatives. Le mécanisme de relance après silence pendant l'écoute est conservé, et chaque nouveau tour repart d'une transcription vide (pas de duplication).
- **Lecture audio** (`speechSynthesis`) des réponses de l'IA : liste de toutes les voix anglaises (nom complet + langue) dans les Réglages, bouton « Tester la voix », voix par défaut **Microsoft Zira** si disponible sinon **Google US English**, vitesse réglable (0,9 par défaut), annulation de la lecture précédente lors d'une nouvelle lecture. Mémorisation de la voix (voiceURI, name, lang) et actualisation sur `voiceschanged`.
- **Sous-titres anglais** : la réponse en cours de lecture est affichée et sa bulle est mise en évidence. Surbrillance **mot par mot uniquement si les événements `boundary` sont réellement émis** par le navigateur ; sinon le sous-titre complet reste affiché pendant toute la lecture. Les corrections restent visibles à l'écran mais ne sont **jamais lues automatiquement**.
- **Visualiseur d'onde** : animation type égaliseur pendant la lecture, démarrée par `onstart` et arrêtée par `onend`/`onerror`.

> **LIMITATION — visualiseur SIMULÉ** : `speechSynthesis` ne donne aucun accès au signal audio (impossible d'y brancher un analyseur Web Audio). Le visualiseur est donc une **animation CSS simulée**, pilotée par les événements de début/fin de lecture — **ce n'est pas une analyse du son réel**. Ce choix est assumé et signalé dans l'interface (« animation simulée ») et dans le code (`WaveformVisualizer.tsx`, `speechSynthesisService.ts`).

## Installation et lancement

Prérequis : Node.js 18+ (testé avec Node 22) et npm. Cible prioritaire : Chrome ou Edge desktop à jour.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck strict + build de production
npm run preview    # sert le build sur http://localhost:4173
npm test           # tests unitaires (43 tests)
```

## Configuration

Aucune variable d'environnement requise (voir `.env.example`). Dans l'app : **Réglages** → collez votre clé API Mistral (créée sur [console.mistral.ai](https://console.mistral.ai)) → choisissez le modèle → « Tester la connexion » → « Enregistrer ».

La clé est stockée uniquement dans le `localStorage` de votre navigateur : jamais dans le code, jamais commitée, jamais dans les exports.

> **Sécurité** : une clé API côté navigateur est extractible par toute personne ayant accès à la page. Usage personnel uniquement ; si vous déployez sur une URL publique ou partagez l'app, un backend proxy devient obligatoire.

## Structure du projet

```
src/
├── types.ts                        # Settings (clé, modèle, voix, vitesse, autoSpeak), Conversation, Message, Correction
├── App.tsx                         # Navigation et état global
├── screens/
│   ├── HomeScreen.tsx              # Liste des conversations
│   ├── ChatScreen.tsx              # Conversation, dictée, lecture, sous-titres, corrections
│   └── SettingsScreen.tsx          # API, voix (liste + test), vitesse, export JSON
├── components/
│   ├── MessageBubble.tsx           # Bulle + surbrillance « en lecture » + bouton Écouter
│   ├── CorrectionCard.tsx          # Correction ou état « indisponible » + redemande
│   ├── MicroButton.tsx             # Bouton micro à 5 états explicites
│   ├── SubtitleBar.tsx             # Sous-titre + surbrillance mot à mot conditionnelle
│   ├── WaveformVisualizer.tsx      # Égaliseur SIMULÉ (pas d'analyse audio réelle)
│   └── ErrorBanner.tsx
├── hooks/
│   ├── useDictation.ts             # Machine à états de la reconnaissance vocale
│   └── useEnglishVoices.ts         # Chargement des voix + voiceschanged
└── services/
    ├── mistralService.ts           # Appel API, erreurs typées, fenêtre de 20 messages
    ├── correctionParser.ts         # Parsing/validation du JSON structuré (pur, testé)
    ├── speechRecognitionService.ts # Web Speech API : fabrique, états, messages d'erreur FR
    ├── speechSynthesisService.ts   # Voix, lecture annulable, pickDefaultVoice, getWordSpan (purs, testés)
    ├── storageService.ts           # localStorage (migration Phase 2→3) + export sans clé API
    └── prompts.ts                  # Prompts système (conversation + redemande de correction)
```

## Tests effectués

- **Spike API (exécuté)** : POST + preflight OPTIONS validés (CORS ouvert, appel direct navigateur viable).
- **Spike JSON structuré (exécuté)** : cas erreur et cas correct conformes au schéma.
- **Tests unitaires — 43 tests (`npm test`)** : parsing JSON structuré et replis, redemande de correction, export sans clé API, migration des réglages (défauts 0,9 / autoSpeak / voix / commande « Stop » / reprise auto activée), sélection de la voix par défaut, surbrillance mot à mot (`getWordSpan`), accumulation de transcription sans doublon (`accumulateTranscript`), messages d'erreur micro, détection de la commande vocale (`extractVoiceCommand`), politique de reprise automatique (`canAutoResume` : chaque condition d'interdiction testée).
- **Typecheck strict + build de production** : `npm run build`.
- **Diagnostic navigateur (exécuté par l'utilisateur)** : SpeechRecognition disponible, micro OK, speechSynthesis audible, 6 voix anglaises (Microsoft Mark/Zira/David, Google US English, 2× Google UK English).

> Les tests de l'interface vocale dans le navigateur (dictée réelle, rendu audio, sous-titres) sont **manuels** : voir la checklist ci-dessous. Ils n'ont pas été exécutés par le développeur de cette app dans votre navigateur.

## Checklist de tests manuels (Phase 3)

À exécuter dans Chrome ou Edge desktop, avec `npm run dev` :

- [ ] **Micro autorisé** : clic sur 🎙️ Écouter → indicateur « Écoute continue active », le navigateur demande la permission micro.
- [ ] **Micro refusé** : refuser la permission → message d'erreur clair en français, pas de redémarrage, mode texte toujours utilisable.
- [ ] **Hésitations de 5 à 10 s** : le micro reste actif, l'indicateur « Écoute continue active » reste visible.
- [ ] **Silence de 30 s** : le mode continu reste activé ; si le navigateur termine la session, une notice « relance automatique… » apparaît et l'écoute reprend seule.
- [ ] **Clic sur « Arrêter »** : le micro reste arrêté, aucun redémarrage spontané, l'indicateur disparaît.
- [ ] **Cycles écoute/arrêt répétés** : aucune double instance, aucun doublon de transcription.
- [ ] **Dictée** : parler en anglais → le texte intermédiaire s'affiche pendant que vous parlez, puis le texte final s'accumule sans doublon après une relance.
- [ ] **Modification de la transcription** : corriger le texte dicté au clavier avant l'envoi ; la modification est conservée.
- [ ] **Envoi** : le message n'est envoyé qu'après clic sur « Envoyer » (ou Entrée).
- [ ] **Quitter l'écran** : changer d'écran pendant l'écoute → la reconnaissance est libérée (plus aucun redémarrage).
- [ ] **Commande « Stop »** : dicter une phrase puis dire « Stop » → micro arrêté immédiatement, message envoyé **une seule** fois, confirmation « Commande détectée, message envoyé. ».
- [ ] **Commande retirée du message** : vérifier dans la bulle envoyée que « Stop » n'apparaît pas.
- [ ] **Commande seule** : dire seulement « Stop » → aucun envoi, message d'aide « Dictez d'abord votre message… ».
- [ ] **Aucun redémarrage après la commande** : rester silencieux 30 s après « Stop » → le micro reste éteint.
- [ ] **Micro éteint pendant la réponse de l'IA** : pendant la génération et la lecture audio, aucune transcription parasite dans le champ.
- [ ] **Commande personnalisée** : Réglages → mettre « Stop and send », enregistrer → la nouvelle commande fonctionne.
- [ ] **Bouton « Envoyer » manuel** : toujours fonctionnel, avec ou sans dictée en cours.
- [ ] **Réactivation manuelle** : après la réponse de l'IA, cliquer sur 🎙️ Écouter → nouvelle dictée possible.
- [ ] **Cycle complet avec reprise auto** : dicter, dire « Stop », écouter la réponse → le micro se rallume seul ~400 ms après la fin de la lecture, statut « À vous, micro en écoute ».
- [ ] **Second tour sans cliquer** : dicter directement la réponse suivante puis « Stop » → cycle qui se répète.
- [ ] **Arrêt manuel pendant la lecture de l'IA** : cliquer « Arrêter » pendant que l'IA parle → aucune reprise automatique ensuite, statut « Micro coupé manuellement ».
- [ ] **Réglage de reprise désactivé** : décocher « Reprendre automatiquement le micro » dans les Réglages → après la réponse, le micro reste éteint.
- [ ] **Double clic / double détection de « Stop »** : un seul envoi et une seule reprise.
- [ ] **Nouvelle réponse pendant une ancienne lecture** : renvoyer un message pendant que l'IA lit → aucun ancien événement ne relance le micro au mauvais moment.
- [ ] **Erreur API ou erreur de synthèse** : message clair, pas de boucle de tentatives.
- [ ] **Navigateur refusant la reprise** : bouton « 🎙️ Reprendre le micro » visible avec message explicite.
- [ ] **Changement d'écran / destruction** : quitter la conversation pendant un tour → micro libéré, aucune reprise.
- [ ] **Choix de la voix** : Réglages → les 6 voix anglaises s'affichent avec nom complet et langue ; Zira est sélectionnée par défaut.
- [ ] **Tester la voix** : le bouton fait lire une phrase avec la voix sélectionnée et la vitesse courante.
- [ ] **Vitesse** : déplacer le curseur (0,5–2) puis tester la voix → le débit change ; la valeur est conservée après rechargement.
- [ ] **Lecture automatique** : envoyer un message → la réponse est lue, la bulle est surlignée, une nouvelle réponse annule la lecture précédente.
- [ ] **Sous-titres** : le texte de la réponse s'affiche pendant la lecture ; selon le navigateur, surbrillance mot par mot ou sous-titre complet.
- [ ] **Visualiseur** : l'égaliseur s'anime pendant la lecture, s'arrête à la fin, et porte la mention « animation simulée ».
- [ ] **Arrêter la lecture** : le bouton du sous-titre interrompt l'audio.
- [ ] **Corrections non lues** : un message avec erreur produit une carte de correction visible mais non lue à voix haute.
- [ ] **Erreurs API** : clé invalide → message 401 clair ; couper le réseau → message d'erreur réseau.
- [ ] **Persistance** : recharger la page → conversations, voix choisie et vitesse sont conservées.
- [ ] **Export JSON** : le fichier exporté ne contient pas la clé API.

## Limites restantes connues

- **Canvas Vibe non validé** : les permissions de l'iframe (micro, audio, appels sortants) ne sont pas testées. L'app est validée en exécution locale ; ne pas passer au Canvas sans refaire le diagnostic dans l'iframe.
- **Visualiseur simulé** (voir encadré plus haut) : pas d'analyse du signal audio réel possible avec `speechSynthesis`.
- **Surbrillance mot par mot conditionnelle** : les événements `boundary` varient selon navigateurs/OS ; le repli est le sous-titre complet.
- **Genre des voix non garanti par l'API** : d'où le bouton « Tester la voix » et le choix manuel.
- **Dictée dépendante du réseau** sur Chrome (reconnaissance côté serveur de Google) ; non supportée sur Firefox (repli texte).
- **Risque de capture de la voix de l'IA** en mode continu lors d'un envoi **manuel** (voir encadré ci-dessus) ; la commande vocale « Stop » coupe le micro avant l'envoi et évite ce cas.
- **Faux déclencheurs de la commande vocale** : « Stop » est un mot courant — si vous terminez une phrase par « stop » (« I want to stop »), le message partira. La détection en fin de texte et mot complet réduit les cas, sans les éliminer ; utilisez une commande plus longue (« Stop and send ») si besoin.
- **Variantes de transcription** : le navigateur peut transcrire la commande différemment (« stop. », « Stop, »… sont gérés ; en revanche « stoppe » ou une mauvaise reconnaissance du mot ne déclenchera pas la commande).
- **Relances automatiques plafonnées** : après 5 interruptions en 10 s, le mode continu se coupe avec un message (protection anti-boucle) ; l'utilisateur relance manuellement.
- **Reprise automatique parfois refusée par le navigateur** (redémarrage de la reconnaissance sans nouveau geste utilisateur) : dans ce cas l'app ne boucle pas et affiche le bouton « Reprendre le micro » ; le comportement exact varie selon Chrome/Edge et les versions.
- **Délai de reprise fixe de 400 ms** après `onend` : selon les systèmes, la fin audio réelle peut légèrement déborder ce délai.
- Pendant l'écoute, toute frappe au clavier dans le champ peut être écrasée par la transcription en cours (le texte dicté est reconstruit à chaque résultat).
- Pas de streaming des réponses, pas d'import JSON, pas de thèmes de conversation, mobile non optimisé.
- Historique API limité aux 20 derniers messages ; une seule erreur corrigée par message (choix pédagogique).
- La dictée écrase le contenu du champ pendant l'écoute (le texte de base est préservé en préfixe).

## Phase 4+ (idées, non planifiées)

Validation Canvas (permissions iframe), import JSON, thèmes de conversation, streaming, statistiques de progression, backend proxy si déploiement public.
