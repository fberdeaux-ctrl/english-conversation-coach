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

> **Visualiseur — deux modes étiquetés** : avec le fournisseur « Navigateur » (`speechSynthesis` ne donne aucun accès au signal audio), le visualiseur est une **animation CSS simulée**. Avec le fournisseur « Mistral Voxtral », il est branché sur un **AnalyserNode Web Audio** et analyse le **vrai signal** de l'MP3 en cours de lecture. Le mode actif est toujours affiché sous l'animation (« animation simulée » / « signal audio réel (Web Audio) »).

## Spike Voxtral TTS — fournisseur audio sélectionnable

- **Deux providers** dans un service audio central `speakText()` (`src/services/speakText.ts`) : « browser » (speechSynthesis) et « voxtral » (MP3 via proxy). **Feature flag `VITE_TTS_PROVIDER=browser|voxtral`** : sans configuration, « browser » reste le défaut ; le choix sauvegardé dans les Réglages reste prioritaire (ancienne valeur « mistral » migrée automatiquement vers « voxtral »).
- **Repli automatique et discret** : en cas d'erreur réseau, timeout, quota ou réponse invalide du provider voxtral, un message discret s'affiche (« … Retour automatique à la voix du navigateur ») et speechSynthesis lit le texte restant. Pas de boucle de nouvelles tentatives. Une annulation volontaire (stop, nouvelle réponse) ne déclenche NI repli NI message.
- **Proxy local** `server/tts-proxy.mjs` + noyau testable `server/tts-core.mjs` : écoute **uniquement sur 127.0.0.1:8787**, expose `POST /api/tts` (corps `{ text, voiceId }`) et `GET /api/health`. Validation de la méthode et du content-type, limite de texte (4000 caractères), **liste blanche de 5 voix**, refus des champs `model`/`url`/`apiKey` venant du navigateur, **modèle, langue (`en`), format (`mp3`) et `stream: false` imposés côté serveur**, timeout et annulation par `AbortController`, erreurs assainies. Il appelle `POST https://api.mistral.ai/v1/audio/speech`, **décode le `audio_data` base64** et retourne un binaire `audio/mpeg`. Logs serveur limités à `requestId`, voix, nombre de caractères, latence, statut HTTP — jamais la clé ni le contenu. Vite relaie `/api` vers le proxy en dev et en preview.
- **Modèle imposé : `voxtral-mini-tts-3-0`** (défaut `TTS_MODEL`, modifiable côté serveur uniquement). Le spike précédent avait validé `voxtral-mini-tts-3-1` avec le même schéma ; cette itération applique 3-0 comme demandé. Format : **MP3**.
- **Cinq voix** (même phrase de comparaison, bouton « Écouter », bouton « Stop », états Génération…/Lecture…/Erreur, **latence mesurée**) : Sheila `voice_478` (US), Margaret `voice_447` (US, **défaut temporaire**), Mary `voice_1787` (UK), Sky `voice_1786` (UK), Harriet `voice_590` (UK). Phrase : « Hello! I'm your English tutor. Take your time, and don't be afraid to make mistakes. » Seul le choix de voix et l'activation du provider sont sauvegardés, jamais de clé API.
- **Nettoyage du texte avant synthèse** (`src/services/speechText.ts`) : Markdown, HTML, emojis et blocs de code retirés, espaces normalisés, ponctuation utile conservée. **Aucune troncature silencieuse** : les réponses longues sont découpées en segments enchaînés dans l'ordre. **Seule la réponse assistant est vocalisée** (`getSpeakableText`) : jamais les corrections, explications françaises, libellés, thèmes, historique ou transcription utilisateur.
- **Anti-désordre et annulation** (`src/services/requestGate.ts` + `AbortController`) : à chaque arrêt ou nouvelle réponse, le fetch est annulé, l'audio stoppé immédiatement, les URLs objet révoquées, speechSynthesis annulé si le fallback est actif ; un `requestId` empêche qu'une ancienne réponse audio démarre après une nouvelle action.
- **Lecture frontend** : `HTMLAudioElement` + Web Audio pour voxtral, jamais speechSynthesis pour ce provider. Arrêt de l'audio précédent avant chaque nouvelle lecture, révocation des URLs objet, états génération/lecture/arrêt/erreur.
- **Sous-titres et micro** : sous-titre complet pendant la lecture (l'API ne fournit **pas de timestamps** → pas de surbrillance mot à mot avec Voxtral ; le boundary de speechSynthesis reste utilisé pour le provider navigateur). Seule la **fin naturelle** de l'audio peut planifier la reprise automatique du micro (si le réglage est actif) ; après arrêt manuel, erreur ou annulation, **aucune reprise automatique**. Micro continu, commande « Stop », hésitations et temporisations **inchangés** (`useDictation` non modifié).

## Installation et lancement

Prérequis : Node.js 18+ (testé avec Node 22) et npm. Cible prioritaire : Chrome ou Edge desktop à jour.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck strict + build de production
npm run preview    # sert le build sur http://localhost:4173
npm test           # tests unitaires (95 tests, mocks uniquement)
```

**Pour le fournisseur « Mistral Voxtral »** (second terminal) :

```bash
# 1. Créer le fichier .env à partir de .env.example et y mettre votre clé :
#    MISTRAL_API_KEY=votre_cle
# 2. Lancer le proxy local (127.0.0.1:8787) :
node --env-file=.env server/tts-proxy.mjs
#    ou, si les variables sont déjà dans l'environnement : npm run proxy
```

## Configuration

Deux clés, deux emplacements : la clé de **conversation** est saisie dans l'app (localStorage du navigateur) ; la clé du **proxy audio Voxtral** est dans le `.env` côté serveur (voir `.env.example`). Dans l'app : **Réglages** → collez votre clé API Mistral (créée sur [console.mistral.ai](https://console.mistral.ai)) → choisissez le modèle → « Tester la connexion » → « Enregistrer ».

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
│   ├── WaveformVisualizer.tsx      # Égaliseur : signal RÉEL (Web Audio) ou simulé étiqueté
│   └── ErrorBanner.tsx
├── hooks/
│   ├── useDictation.ts             # Machine à états de la reconnaissance vocale
│   └── useEnglishVoices.ts         # Chargement des voix + voiceschanged
└── services/
    ├── mistralService.ts           # Appel API, erreurs typées, fenêtre de 20 messages
    ├── correctionParser.ts         # Parsing/validation du JSON structuré (pur, testé)
    ├── speechRecognitionService.ts # Web Speech API : fabrique, états, messages d'erreur FR
    ├── speechSynthesisService.ts   # Voix, lecture annulable, pickDefaultVoice, getWordSpan (purs, testés)
    ├── mistralTtsService.ts        # Client /api/tts : catalogue voix, erreurs typées (pur, testé)
    ├── audioPlayer.ts              # Lecteur MP3 : HTMLAudioElement + AnalyserNode, URLs révoquées
    ├── autoResumePolicy.ts         # Politique de reprise du micro (pure, testée)
    ├── voiceCommandService.ts      # Détection de la commande vocale (pure, testée)
    ├── storageService.ts           # localStorage (migrations) + export sans clé API
    └── prompts.ts                  # Prompts système (conversation + redemande de correction)
```

```
server/
└── tts-proxy.mjs               # Proxy local 127.0.0.1:8787 : POST /api/tts, clé côté serveur

## Tests effectués

- **Spike API (exécuté)** : POST + preflight OPTIONS validés (CORS ouvert, appel direct navigateur viable).
- **Spike JSON structuré (exécuté)** : cas erreur et cas correct conformes au schéma.
- **Tests unitaires — 95 tests (`npm test`), tous mockés, aucun appel réel** : parsing JSON structuré et replis, redemande de correction, export sans clé API, migrations des réglages (dont provider « mistral » → « voxtral » et défaut issu de `VITE_TTS_PROVIDER`), sélection de la voix navigateur, surbrillance mot à mot (`getWordSpan`), accumulation de transcription (`accumulateTranscript`), commande vocale (`extractVoiceCommand`), politique de reprise (`canAutoResume`), garde anti-désordre (`LatestRequestGate`), nettoyage/découpe du texte (`sanitizeTextForSpeech`, `splitIntoSegments`, `getSpeakableText` — corrections jamais vocalisées), orchestration `speakText` (provider browser, segments ordonnés, repli automatique discret, annulation silencieuse, réponses dans le désordre), contrat client `/api/tts` (`{ text, voiceId }`, signal transmis), **noyau proxy avec API Mistral simulée** (corps exact envoyé à Mistral, liste blanche des voix, décodage base64, erreurs 401/403/404/429 assainies, timeout 504, annulation, logs sans clé ni contenu), et **gardes de sécurité par le code** (absence de `MISTRAL_API_KEY` et de la route audio Mistral dans `src/`, `.env` ignoré par Git, `.env.example` à valeur vide).
- **Spike Voxtral (exécuté)** : appel direct `POST /v1/audio/speech` en `voxtral-mini-tts-3-1` → 200, JSON `audio_data` base64 décodé en MP3 valide ; proxy testé de bout en bout en loopback → 200 `audio/mpeg` (18 867 octets, en-tête ID3 valide) et erreur 404 (voix invalide) correctement mappée en français. **Coût des tests : 2 générations, ~66 caractères au total** (25 + 41), plus des appels refusés (401/404) sans génération. Tests réalisés avec le credential du sandbox, **pas avec votre clé**.
- **Erreur rencontrée pendant les tests** : le `fetch` Node du proxy recevait un 401 dans le sandbox (le proxy de sortie y est ignoré par Node) → corrigé par un support optionnel de `HTTPS_PROXY` via `undici` (dépendance optionnelle, sans effet hors proxy d'entreprise).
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
- [ ] **Fournisseur audio** : Réglages → basculer « Navigateur » / « Mistral Voxtral » (proxy lancé avec `node --env-file=.env server/tts-proxy.mjs`).
- [ ] **Voix Voxtral** : écouter les 5 voix (Sheila, Margaret, Mary, Sky, Harriet) avec la même phrase ; vérifier les états Génération…/Lecture…/Erreur, le bouton Stop et la latence affichée ; choisir sa préférée → retrouvée après rechargement (Margaret par défaut temporaire).
- [ ] **Stop pendant la génération puis pendant la lecture** : dans les deux cas, arrêt immédiat, aucune reprise automatique du micro.
- [ ] **Messages envoyés rapidement en succession** : seule la dernière réponse audio est jouée (requestId), aucune ancienne lecture ne démarre en retard.
- [ ] **Vraie réponse lue en MP3** : envoyer un message avec le fournisseur Mistral → états « Génération audio Mistral… » puis lecture.
- [ ] **Arrêt manuel de l'audio** : le bouton d'arrêt interrompt immédiatement, sans reprise automatique du micro.
- [ ] **Visualiseur** : « signal audio réel (Web Audio) » avec Mistral, « animation simulée » avec Navigateur.
- [ ] **Sous-titres** : texte affiché pendant la lecture MP3 (pas de surbrillance mot à mot attendue, pas de timestamps API).
- [ ] **Reprise du micro** : après la fin naturelle de l'MP3 si le réglage est actif ; aucune reprise après arrêt manuel ou erreur.
- [ ] **Retour au fournisseur Navigateur** : la lecture speechSynthesis fonctionne à nouveau immédiatement.
- [ ] **Clé serveur invalide / accès refusé** : message d'erreur français clair, conversation texte conservée, pas de bascule silencieuse.
- [ ] **Export JSON** : toujours sans clé API (ni celle du navigateur ni celle du proxy).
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
- **Autoplay navigateur** : la lecture MP3 Mistral peut être bloquée sans geste utilisateur récent (politique d'autoplay) ; l'erreur est affichée avec l'instruction de cliquer dans la page puis réessayer.
- **Pas de timestamps API Voxtral** : pas de surbrillance mot à mot avec ce fournisseur (sous-titre complet uniquement).
- **Clé de conversation toujours côté navigateur** (localStorage) : seule la clé du proxy TTS est côté serveur. Pour un déploiement public, les deux devraient passer par un backend.
- **Tests audio réalisés avec le credential du sandbox**, pas avec votre clé : l'accès de VOTRE clé à l'API audio (facturation, crédits, modèle) reste à vérifier chez vous — en cas de 403, réglez la facturation dans Mistral Studio.
- **undici (optionnel)** : utilisé uniquement si `HTTPS_PROXY` est défini (proxy d'entreprise) ; sans effet sinon.
- **Repli automatique vers speechSynthesis** en cas d'erreur Voxtral : pendant le repli, le visualiseur repasse honnêtement en mode « animation simulée » (pas d'AnalyserNode sur speechSynthesis).
- **Découpage en segments** : les très longues réponses sont vocalisées en plusieurs appels successifs (latence cumulée plus élevée, coût proportionnel aux caractères).
- Pendant l'écoute, toute frappe au clavier dans le champ peut être écrasée par la transcription en cours (le texte dicté est reconstruit à chaque résultat).
- Pas de streaming des réponses, pas d'import JSON, pas de thèmes de conversation, mobile non optimisé.
- Historique API limité aux 20 derniers messages ; une seule erreur corrigée par message (choix pédagogique).
- La dictée écrase le contenu du champ pendant l'écoute (le texte de base est préservé en préfixe).

## Phase 4+ (idées, non planifiées)

Validation Canvas (permissions iframe), import JSON, thèmes de conversation, streaming, statistiques de progression, backend proxy si déploiement public.
