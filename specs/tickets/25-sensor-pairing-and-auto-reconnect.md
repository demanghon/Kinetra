# 25: Capteurs — association sécurisée du GeoTrick et reconnexion automatique

**What to build:** On associe une fois son GeoTrick à son téléphone, puis Kinetra s'y reconnecte seule à chaque ouverture, sans recherche ni bouton (`REQ-IMU-020`). Une icône discrète (un rond pour le capteur au bout du grip, deux arcs de réception), visible sur tous les écrans, indique l'état de la liaison et ouvre la fiche du capteur. L'écran **Capteurs** est prévu pour plusieurs types d'appareils (GeoTrick aujourd'hui, radar plus tard) : un appareil par type.

**Blocked by:** None

**Status:** ready-for-human (code livré le 2026-12-04 ; association validée sur la vraie carte, reste la reconnexion à l’usage)

**Priority:** haute

## Décisions (grill du 2026-12-04)

| Sujet | Décision |
| :--- | :--- |
| Première association | Proposée à l'ouverture de Kinetra **seulement si un GeoTrick libre est vu** (≈ 5 s d'écoute silencieuse). Choix : Se connecter / Ignorer (on repropose à la prochaine ouverture) / Ignorer et ne plus proposer (on réactive depuis l'écran Capteurs). |
| Sécurité | Bonding Android **« Just Works »** (LE Secure Connections, chiffré, sans code) : Android demande seulement « Associer ? ». Les caractéristiques KSW1 exigent le chiffrement. |
| Propriétaire | **Un seul téléphone.** Le capteur refuse toute nouvelle association tant qu'il est associé. Il annonce « libre / associé » dans son advertising, pour que Kinetra ne propose jamais un capteur déjà pris. |
| Changement de téléphone | **Libération par câble USB-C** : branché à un autre téléphone, Kinetra affiche « Associé à un autre téléphone — Le libérer ? », puis efface l'association **et les coups stockés** par le câble. |
| Oublier | Depuis le téléphone associé : récupère d'abord les coups restants, puis efface l'association et vide la mémoire, des deux côtés. |
| Reconnexion | **Automatique tant que l'appli est ouverte** (au premier plan), dès que le capteur se réveille : clipsé, bougé ou branché. Appli fermée : rien, les coups attendent dans la mémoire du capteur. Pas de service en arrière-plan. |
| Se déconnecter | Met la reconnexion automatique en pause **jusqu'à la réouverture de l'appli**. « Se connecter » la relance. |
| Icône globale | **Version E** (choisie le 2026-12-04 parmi cinq ronds) : un disque pour le capteur au bout du grip, deux arcs de réception au coin. **Une seule icône pour tous les capteurs configurés** (un radar jamais associé ne compte pas ; rien de configuré → « aucun capteur », disque barré). État le plus important d'abord : problème (disque rouge « ! ») › batterie faible (point orange) › signal faible < −82 dBm (disque orange, un arc) › connexion (pointillés bleus) › connecté (disque et arcs verts) › en pause (⏸) › absent (contour gris). Pas d'état « transfert » ni de compteur de capteurs. « Problème » = bilan de santé en défaut, firmware plus ancien que celui de l'appli, ou capteur qui refuse la liaison. |
| Fiche capteur | État, batterie (ou « sur USB »), version du firmware et mise à jour disponible, **bilan de santé** (déplacé du Banc d'essai), Renommer, Oublier, Se déconnecter / Se connecter. |
| Nombre | Un appareil par type. Associer un second GeoTrick remplace le premier après confirmation. |

## Tâches

- [x] Firmware `geotrick_bench` : `Bluefruit.Security` en bonding Just Works (LESC), une seule association stockée, refus des nouvelles tant qu'il y en a une, drapeau « associé » dans les données fabricant de l'advertising, caractéristiques KSW1 en `SECMODE_ENC_NO_MITM`, commandes USB `PAIRING` (état) et `UNPAIR` (efface l'association et vide les coups). Bump de `KSW1_FW_VERSION` et regénération du firmware embarqué (règle 8).
- [x] Appli : store `sensors` persisté (AsyncStorage) avec type, id BLE, nom, choix de proposition (`ignored_once` / `never`), version ; `createBond` (react-native-ble-manager), puis reconnexion à l'arrivée au premier plan (`AppState`) par scan filtré sur l'id associé ; reconnexion en boucle tant que l'appli est ouverte, et non plus 3 essais avant d'oublier.
- [x] Appli : invite d'association à l'ouverture, icône globale dans le layout racine (tous les écrans), écran Capteurs et fiche capteur ; le Banc d'essai perd « Rechercher le capteur » et renvoie vers Capteurs.
- [x] USB : brancher un capteur associé à un autre téléphone → proposer de le libérer (commande `UNPAIR`), en plus de la mise à jour (`REQ-IMU-019`).
- [ ] À vérifier sur la vraie carte : reconnexion rapide à l'ouverture et au réveil ; refus d'un 2ᵉ téléphone ; « Le libérer ? » en branchant le capteur sur un autre téléphone ; « Oublier ce capteur » (coups récupérés puis effacés des deux côtés) ; clé périmée après libération ; bonding avec le bootloader `0.6.2` et le DFU BLE (ticket 24 : Bluefruit passe le bond au bootloader) ; comportement d'Android quand le bond est effacé côté capteur seulement (il faut le supprimer côté téléphone avec `removeBond`).
- [x] Reconnexion dès que le capteur associé est vu (la recherche s'arrête à sa première annonce), une recherche toutes les 7 s au plus (limite Android de 5 démarrages de scan par 30 s).
- [x] Clé périmée : si le capteur associé s'annonce « libre » (libéré par USB-C), Kinetra supprime son bond, l'oublie et propose « Votre GeoTrick a été libéré — l'associer à nouveau ? ». S'il est vu mais refuse la liaison 3 fois de suite, icône rouge et consigne dans la fiche (sans doute associé à un autre téléphone).
- [x] Icône sur les écrans sans en-tête de navigation (Sac, Détail club, Ajouter au sac, Série du sac, Série du banc). Pas sur Calibrage ni Studio (caméra plein écran).
- [x] Capteur armé sur secteur sans LiPo (`power_state` 3, ≈ 0,9 V) reconnu comme alimenté par USB : pas de fausse alerte batterie.
- [x] Tests : machine d'états de l'association et de la reconnexion (domaine pur), décision d'invite, persistance.

## Comments

- 2026-12-04 : association, connexion chiffrée, bilan de santé et firmware `gtb-0.3` validés sur la vraie carte (capteur sur secteur, sans LiPo). La coupure de la radio pour économiser la batterie (`REQ-IMU-008`, *Wake-on-Use*) n'est pas dans ce ticket : elle n'existe que dans l'ancien firmware squelette, voir ticket 26.
