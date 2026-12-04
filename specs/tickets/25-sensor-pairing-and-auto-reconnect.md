# 25: Capteurs — association sécurisée du GeoTrick et reconnexion automatique

**What to build:** On associe une fois son GeoTrick à son téléphone, puis Kinetra s'y reconnecte seule à chaque ouverture, sans recherche ni bouton (`REQ-IMU-020`). Une icône discrète, façon barres 4G, visible sur tous les écrans, indique l'état de la liaison et ouvre la fiche du capteur. L'écran **Capteurs** est prévu pour plusieurs types d'appareils (GeoTrick aujourd'hui, radar plus tard) : un appareil par type.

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
| Icône globale | Connecté : capteur + barres de signal (RSSI). Associé mais absent (endormi ou hors de portée, indiscernables) : grisée. Rien d'associé : barrée, et la toucher ouvre l'écran Capteurs. Point orange si la batterie est faible. |
| Fiche capteur | État, batterie (ou « sur USB »), version du firmware et mise à jour disponible, **bilan de santé** (déplacé du Banc d'essai), Renommer, Oublier, Se déconnecter / Se connecter. |
| Nombre | Un appareil par type. Associer un second GeoTrick remplace le premier après confirmation. |

## Tâches

- [x] Firmware `geotrick_bench` : `Bluefruit.Security` en bonding Just Works (LESC), une seule association stockée, refus des nouvelles tant qu'il y en a une, drapeau « associé » dans les données fabricant de l'advertising, caractéristiques KSW1 en `SECMODE_ENC_NO_MITM`, commandes USB `PAIRING` (état) et `UNPAIR` (efface l'association et vide les coups). Bump de `KSW1_FW_VERSION` et regénération du firmware embarqué (règle 8).
- [x] Appli : store `sensors` persisté (AsyncStorage) avec type, id BLE, nom, choix de proposition (`ignored_once` / `never`), version ; `createBond` (react-native-ble-manager), puis reconnexion à l'arrivée au premier plan (`AppState`) par scan filtré sur l'id associé ; reconnexion en boucle tant que l'appli est ouverte, et non plus 3 essais avant d'oublier.
- [x] Appli : invite d'association à l'ouverture, icône globale dans le layout racine (tous les écrans), écran Capteurs et fiche capteur ; le Banc d'essai perd « Rechercher le capteur » et renvoie vers Capteurs.
- [x] USB : brancher un capteur associé à un autre téléphone → proposer de le libérer (commande `UNPAIR`), en plus de la mise à jour (`REQ-IMU-019`).
- [ ] À vérifier sur la vraie carte : bonding avec le bootloader `0.6.2` et le DFU BLE (ticket 24 : Bluefruit passe le bond au bootloader) ; comportement d'Android quand le bond est effacé côté capteur seulement (il faut le supprimer côté téléphone avec `removeBond`).
- [x] Tests : machine d'états de l'association et de la reconnexion (domaine pur), décision d'invite, persistance.
