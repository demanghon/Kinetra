# 24: Mise à jour du firmware du capteur par Bluetooth depuis Kinetra

**What to build:** Kinetra met à jour le capteur GeoTrick sans câble, comme elle le fait déjà en USB-C (`REQ-IMU-019`) : même firmware embarqué, même décision (plus ancien, inconnu ou vide → mise à jour), même vérification de version au redémarrage, mais par le service DFU Nordic du capteur (`REQ-IMU-018`, `BLEDfu`, présent depuis `gtb-0.2`). Plus besoin de l'appli Nordic ni du câble.

**Blocked by:** None

**Status:** needs-triage

**Priority:** moyenne

- [ ] Client DFU BLE « legacy » Nordic dans l'appli (protocole des caractéristiques `1531` contrôle / `1532` données du service `00001530-1212-efde-1523-785feabcd123`), en réutilisant `src/domain/usb-dfu.ts` (plan d'envoi, paquet d'init `.dat`, firmware `.bin` embarqués dans `src/data/geotrick-firmware.ts`) et le client BLE existant (`react-native-ble-manager`).
- [ ] **MTU forcée à 23** et notification de réception de paquets réglée bas (≈ 6) : le bootloader des cartes livrées (`0.6.2`, nov. 2021) bloque à 100 % avec une MTU haute (Adafruit_nRF52_Bootloader #287, corrigé par la PR #293 en 2023). Essais du 2026-12-03 avec l'appli Nordic : blocage à 100 % (MTU haute, sans PRN), puis à 2 % (PRN 12).
- [ ] Version du capteur lue sans câble (`Device Information`, `Firmware Revision` = `KSW1_FW_VERSION`) pour décider de la mise à jour.
- [ ] Déclenchement : proposé quand le capteur connecté en BLE est plus ancien que le firmware embarqué, jamais pendant une série du banc ; compte à rebours annulable comme en USB.
- [ ] Coupure pendant l'envoi : le capteur reste en bootloader (« AdaDFU ») ; Kinetra le retrouve et reprend l'envoi, ou indique de le brancher en USB-C (réparation automatique, ticket USB).
- [ ] Mesuré sur la vraie carte : durée d'un envoi complet (≈ 140 Ko), taux de réussite sur 10 envois, comportement après coupure volontaire.
- [ ] Piste si le bootloader `0.6.2` reste capricieux : mise à jour du bootloader (Adafruit ≥ 0.8, cible `xiao_nrf52840_ble_sense`), à décider avec le risque de rendre la carte irrécupérable sans programmeur SWD.

## Comments

- 2026-12-04 : la mise à jour USB-C depuis Kinetra (`REQ-IMU-019`) est validée sur la vraie carte (carte vide réparée, version `gtb-0.2` relue après redémarrage). Le Bluetooth est reporté à ce ticket.
