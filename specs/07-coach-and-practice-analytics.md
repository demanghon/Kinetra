# 07 — Coach IA de Progression, Diagnostic Causes Racines & Analyse de Séance de Practice (`coach-engine`)

- **Statut :** Normatif (Phase 2 — Nouveau Pilier #3, 100 % Visuel/Texte sans TTS)
- **Version :** 1.0.0
- **Module cible :** `src/coach-engine` (TypeScript 100 % On-Device) & `src/client-app`
- **Schéma associé :** `schemas/coach-analytics.schema.json` *(à créer avant implémentation `src/`)*
- **ADRs liés :** [ADR-0005](../docs/adr/0005-react-native-jsi-skia-and-on-device-edge-ai.md), [ADR-0006](../docs/adr/0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)

---

## 1. Philosophie du Coach Kinetra : Expliquer, Prioriser, Suivre (Zéro Surcharge, Zéro Voix TTS)

Un golfeur amateur ne progresse pas en regardant 25 chiffres bruts après chaque balle. Le rôle de `coach-engine` est de transformer les mesures issues des Paliers 1 $\rightarrow$ 3B (Vidéo Pro P1–P10, IMU, Radar, et stats de Parcours `Strokes Gained`) en un **plan d'action lisible, visuel, priorisé et mesuré dans le temps**.

### 1.1 Principes Directeurs
1. **Causes racines plutôt que symptômes** : ne pas se contenter de dire *« Smash Factor trop bas »* ou *« Slice à droite »*, mais remonter la chaîne causale biomécanique observée en vidéo (P1–P10) et capteurs (ex. *poids conservé sur la jambe arrière à P5–P7 $\rightarrow$ désarmement précoce / scooping $\rightarrow$ loft dynamique excessif $\rightarrow$ backspin élevé et perte de Smash Factor*, exactement comme observé sur les vidéos de référence dans [swing_video_analysis_report.md](../fixtures/videos/analysis/swing_video_analysis_report.md)).
2. **Règle de Priorisation Stricte (Max 2 Chantiers Actifs)** : le moteur classe les problèmes par **levier de gain attendu** (impact sur la régularité de contact, la dispersion et les *Strokes Gained* sur parcours) et ne présente à l'utilisateur que **1 priorité principale (`PRIMARY_FOCUS`) + 1 priorité secondaire (`SECONDARY_FOCUS`)** à la fois.
3. **Honnêteté vis-à-vis du `Sensor Tier`** : le Coach adapte son niveau d'affirmation à la `MetricProvenance` des données disponibles :
   - Sur une métrique `PRECISE_MEASURED` (ex. *Early Extension* vidéo P1–P7, tempo IMU, Smash Factor Doppler 3A, distances GPS parcours) $\implies$ diagnostic affirmatif et chiffré.
   - Sur une métrique `TOLERANT_ESTIMATED` (ex. angle de face IMU seul en Palier 2) $\implies$ diagnostic formulé en **tendance de séance** (moyenne sur $\ge 5$ coups) et jamais sur un coup isolé bruité.
4. **Restitution 100 % Visuelle & Structurée** : fiches concises illustrées par les **arrêts sur image P1–P10 annotés du joueur**, schémas de cause $\rightarrow$ effet, exercices (*drills*) concrets avec critère de réussite mesurable. **Aucune synthèse vocale TTS.**

### 1.2 Architecture Coach Hybride 100 % Locale (V1 Déterministe + Option V2 LLM Embarqué)
Afin de garantir **zéro hallucination**, un fonctionnement **100 % hors-ligne** au practice et zéro coût d'abonnement :
- **V1 — Moteur Causal Déterministe (`coach-engine`, défaut)** : calcule en $< 1\text{ ms}$ la cause racine prioritaire, l'effet observé et l'exercice ciblé pour **chaque coup individuel** (sur la Fiche Coup, avec lien direct vers la marque vidéo concernée à la bonne phase `P4`/`P6`/`P7`) ainsi que pour **l'ensemble de la séance** (*Bilan de séance* : max 2 priorités, synthèse par club, dérive fatigue début/fin de seau).
- **V2 — Coach Narratif par Petit LLM Local *(Option activable 1-tap, 100 % on-device)*** : un petit modèle embarqué (ex. *Apple Foundation Models* sur iOS ou *Gemma / Qwen 1B–2B* sur Android `8 Go+`) reçoit **exclusivement le JSON factuel produit par le moteur V1** (il ne diagnostique jamais depuis les chiffres bruts) pour reformuler le diagnostic en français naturel et répondre à des questions rapides sur le coup ou la séance.

---

## 2. Moteur de Diagnostic Causal & Catalogue de Défauts Prioritaires

### 2.1 Chaîne Causale (Symptôme $\leftarrow$ Cause Racine $\rightarrow$ Drill)

| Code Défaut | Catégorie | Signaux Détectés (Sources) | Symptômes Typiques | Drill & Critère de Succès Mesurable |
| :--- | :--- | :--- | :--- | :--- |
| **`FAULT_INSUFFICIENT_PELVIC_SHIFT`** | Transfert / Bas du corps (`Face-On`) | Bassin en retrait de la *Lead Ankle Wall* à P7, appui conservé jambe arrière | *Scooping / Early Release*, contact gratté/toppé, perte de Smash Factor | *Step-Through Drill* — Cible : hanche avant franchit la ligne cheville à P7 sur $\ge 70\%$ des coups. |
| **`FAULT_EARLY_EXTENSION`** | Posture (`DTL`) | Avancée du bassin $> 6\text{ cm}$ devant la *Tush Line* entre P1 et P7 + redressement colonne $> 8^\circ$ | Contacts talon/pointe irréguliers, *blocks* à droite ou *hooks* | *Chair / Wall Tush Drill* — Cible : dérive *Tush Line* $< 3\text{ cm}$ à P7. |
| **`FAULT_EARLY_RELEASE_CASTING`** | Poignets / Impact (`Face-On` + IMU) | Perte prématurée de l'angle bras-shaft entre P5 et P6, *shaft lean* nul ou négatif à P7 | Trajectoires trop hautes, perte de distance, *spin* excessif aux fers | *Pump Drill P6 + Impact Bag* — Cible : mains en avant de la balle à P7 + hausse Smash Factor. |
| **`FAULT_OVER_THE_TOP_STEEP`** | Plan de Swing (`DTL`) | Shaft nettement au-dessus du *Shoulder Plane* à P5–P6, chemin *out-to-in* | *Pull* ou *Slice* prononcé, divots vers la gauche | *Headcover Under Trail Arm / Drop-to-Slot* — Cible : shaft dans le couloir *Elbow–Shaft Plane* à P6. |
| **`FAULT_TEMPO_TRANSITION_RUSH`** | Rythme (`IMU` / Vidéo) | Ratio Backswing/Downswing $< 2.2:1$ ou hésitation/arrêt excessif au sommet P4 | Dispersion latérale élevée, mauvais timing de face | *3:1 Tempo Metronome Visual* — Cible : ratio dans $[2.6:1,\; 3.3:1]$ avec écart-type $< 0.25$. |
| **`FAULT_STRIKE_DISPERSION_OFFCENTER`** | Contact Face (`IMU` / `Doppler 3A`) | $> 40\%$ de frappes `toe` ou `heel` sur une série ou écart-type Smash Factor élevé | Perte de distance imprévisible, *gear effect* latéral | *Gate Drill / Spray Calibration* — Cible : $> 65\%$ de frappes `center` ou écart-type Smash $< 0.04$. |
| **`FAULT_COURSE_SCORING_LEAK`** | Stratégie / Parcours (`course-tracker`) | `Strokes Gained` négatif dominant sur 3+ parties (ex. `SG:OTT` ou `SG:APP`) | Score bloqué malgré un bon swing au practice | **Pont Parcours $\rightarrow$ Practice** : propose automatiquement une séance ciblée sur le secteur le plus coûteux. |

---

## 3. Analyse Complète d'une Séance de Practice (`Practice Session Analytics`)

À la fin d'une séance de practice (ou en cours de seau), `coach-engine` agrège **tous les coups frappés** (en ignorant les `Dry Swing` dans les moyennes de frappe) et génère un **Rapport de Séance** structuré :

1. **Synthèse par Club Joué** (auto-regroupés grâce à `mount_slot_id` au Palier 2+) :
   - Nombre de balles frappées, taux de frappe centrée (`center %`), tempo moyen et écart-type, vitesse moyenne / Smash Factor (avec badge `Précis` ou `Tolérant`), distance moyenne & dispersion latérale.
2. **Détection du « Point Noir » de la Séance (`Biggest Blocker`)** :
   - Identifie **quel club** (ex. Driver vs Fer 7) et **quel défaut mécanique** génère la plus forte instabilité ou la plus grosse perte d'efficacité sur la séance.
3. **Analyse de Dérive / Fatigue (`Session Drift`)** :
   - Compare le **premier tiers** vs le **dernier tiers** du seau (ex. dégradation du tempo, perte de maintien de posture *Early Extension*, augmentation des frappes en pointe) pour alerter le joueur lorsqu'il sur-pratique ou perd sa concentration.
4. **Comparaison Longitudinale Inter-Séances (`Progression Tracker`)** :
   - Compare chaque métrique clé et défaut actif aux **5 séances précédentes** (et sur 30 / 90 jours) avec tendance explicite (`IMPROVING`, `STABLE`, `REGRESSING`) + lien direct vers la comparaison vidéo côte à côte (`P7`) entre une ancienne séance et celle du jour.

### 3.1 Historique des Séances, Carnet de Notes & Tagging Vérité Terrain (`Session Journal`)
Pour faire le pont entre les sensations du joueur, la progression longitudinale et l'itération prototype/matériel (100 % local et sans TTS) :
- **Historique persistant et filtrable** : chaque séance de practice est archivée localement (date, lieu, `Sensor Tier`, clubs joués, focus actif, tags, coups épinglés ★ et anomalies flaggées ⚑) avec ouverture directe de la comparaison `P7` entre deux séances.
- **Notes à deux niveaux (ergonomie gantée + saisie libre)** :
  1. **Note de séance (`session_journal`)** : tags rapides 1-tap (ex. `#Bon-Ressenti`, `#Vent`, `#Tapis-Dur`, `#Test-Embase`, `#Bug-Sync`), version matérielle/firmware optionnelle, et note texte libre éditable à tout moment.
  2. **Annotation de coup (`shot_annotations`)** : tagging Vérité Terrain en 3 taps gantés (*Contact ressenti* `heel`/`center`/`toe`, *Vol observé* `hook`/`draw`/`straight`/`fade`/`slice`, *Carry laser* optionnel), statut `pinned_reference` ★, drapeau `proto_flag` ⚑ et note courte de coup — directement exportables dans un bundle `Simulation Fixture`.

---

## 4. Exigences Normatives (`REQ-COACH-*`)

### `REQ-COACH-001` — Diagnostic Causes Racines & Arbre Causal
> **When** un swing ou une séance de practice est analysé, **the system shall** relier chaque symptôme observé (perte de Smash Factor, dispersion, contact décentré) à sa cause racine biomécanique/cinématique prioritaire appuyée sur les positions `P1–P10` et les métriques disponibles.

### `REQ-COACH-002` — Priorisation Stricte (Max 2 Focus Actifs) & Drills Associés
> **When** `coach-engine` détecte plusieurs défauts simultanés, **the system shall** les classer par impact estimé sur la performance et n'exposer en vue principale que **1 priorité principale et au maximum 1 priorité secondaire**, chacune associée à un exercice concret (*drill*) et un critère objectif de validation.

### `REQ-COACH-003` — Respect de `MetricProvenance` dans les Recommandations
> **While** `coach-engine` évalue des métriques marquées `TOLERANT_ESTIMATED`, **the system shall** exiger une tendance agrégée sur au moins $5$ coups avant de déclencher une alerte de défaut prioritaire, et ne jamais formuler de diagnostic catégorique à partir d'un seul coup estimé.

### `REQ-COACH-004` — Bilan Complet de Séance de Practice & Détection de Fatigue
> **When** une séance de practice comporte au moins $5$ coups `ball_strike`, **the system shall** produire un `PracticeSessionReport` regroupé par club incluant : régularité, dispersion, identification du club/défaut le plus problématique (`biggest_blocker`) et comparaison premier tiers vs dernier tiers (`fatigue_drift`).

### `REQ-COACH-005` — Suivi Longitudinal & Validation de Progression
> **When** plusieurs séances (ou parties sur parcours) sont enregistrées dans le stockage local, **the system shall** calculer l'évolution longitudinale des priorités actives (`IMPROVING`, `STABLE`, `REGRESSING`), proposer automatiquement la comparaison vidéo `P7` avant/après, et archiver une priorité comme `RESOLVED` lorsqu'elle atteint son critère cible sur $3$ séances consécutives.

### `REQ-COACH-006` — Restitution 100 % Visuelle & Silencieuse (Zéro TTS)
> **When** un diagnostic ou bilan de séance est présenté dans `client-app`, **the system shall** le restituer exclusivement sous forme visuelle (cartes structurées, courbes, arrêts sur image `P1–P10` annotés) sans aucune synthèse vocale TTS.

### `REQ-COACH-007` — Historique Local des Séances, Notes Libres & Tagging Vérité Terrain
> **When** une séance de practice est enregistrée ou consultée dans l'historique local, **the system shall** permettre d'y associer et d'éditer à tout moment des tags rapides 1-tap, une note texte libre de séance (`session_journal`), ainsi que des annotations de vérité terrain et notes par coup (`shot_annotations`, incluant `pinned_reference` et `proto_flag`), filtrables dans l'historique et exportables en bundle local `Simulation Fixture`.
