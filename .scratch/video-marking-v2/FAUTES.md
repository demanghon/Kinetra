# Défauts → mesures → marquage

Généré par `proto/fault_table.py` (ne pas éditer à la main). Codes de mesure : voir `CATALOGUE.md`.

État : **Démontré** = marquage visible dans le clip · **Exemple proche** = le clip montre la marque sur un cas voisin · **Club** = attend la détection du club (vidéo 240 i/s) ou le capteur IMU · **Vidéo à fournir** = demande une prise de vue dédiée.

| Famille | Défaut | Effet sur la balle | Mesures | Vue | Cible | Marquage | Exemple | État |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Adresse | **Grip faible / grip fort** | slice / hook | S1–S2 jointures visibles, V pouce–index | Photo mains | 2–3 jointures, V vers épaule droite | points de la main + badge | clip H — Adresse de face | Vidéo à fournir |
| Adresse | **Balle mal placée** | gratte, top, direction | S3 balle vs pieds | FO | fer 7 : 45–62 % vers le pied avant | ligne balle + lignes pieds + % | clip H — Adresse de face | Démontré |
| Adresse | **Pieds trop serrés / trop écartés** | instabilité, rotation bloquée | S4 largeur pieds / épaules | FO | 0,9–1,35 × épaules | lignes épaules ↔ pieds | clip H — Adresse de face | Démontré |
| Adresse | **Mains derrière la balle / poids sur l'arrière (« club pas assez sur le pied gauche »)** | gratte, flip | S5 angle du shaft + mains vs balle, S6 centre de masse | FO | shaft 0–12° vers la cible, 48–62 % sur l'avant | ligne shaft + axe centre de masse + barre de poids | clip H — Adresse de face | Démontré |
| Adresse | **Épaules à plat / trop penchées** | plan, contact | S14 inclinaison des épaules | FO | 3–14° | ligne épaules + valeur | clip H — Adresse de face | Démontré |
| Adresse | **Tête devant la balle** | pull, gratte | S15 tête vs balle | FO | ≥ -2 cm derrière | ligne balle + anneau tête | clip H — Adresse de face | Démontré |
| Adresse | **Posture en C (dos rond) / en S (dos creusé)** | manque de rotation, dos | S7 inclinaison du buste (3D), S8 forme du dos (silhouette) | DTL | 30–47°, dos plat ±2,5 cm | axe + arc, contour du dos coloré | clip I — Adresse de derrière | Démontré |
| Adresse | **Genoux tendus / trop fléchis** | perte de posture | S9 flexion du genou (3D) | DTL | 12–32° | jambe peinte + valeur | clip I — Adresse de derrière | Démontré |
| Adresse | **Trop près / trop loin de la balle** | shank, pointe | S10 verticale épaule–mains, S11 distance mains–cuisse | DTL | mains -4–10 cm de la verticale | verticale + flèche mains–cuisse | clip I — Adresse de derrière | Exemple proche |
| Adresse | **Alignement ouvert / fermé** | départ de balle décalé, over the top | S13 pieds, hanches, épaules vs ligne de visée | DTL vraie + calibration | parallèles à la cible | trois lignes + ligne de visée | — | Vidéo à fournir |
| Adresse | **Face ouverte / fermée** | slice / hook | S16 face du club | Capteur | carrée | valeur (IMU) | — | Club : 240 i/s ou capteur |
| Montée | **Départ trop à l'intérieur / extérieur** | plan faux, compensations | D1 trajectoire des mains, D2 shaft à P2 | DTL | mains sur la ligne des pieds jusqu'à P2 | tracé des mains | clip A — Chemin des mains + couloir | Exemple proche |
| Montée | **Sway (glissade vers l'arrière)** | contact irrégulier | D3 hanche arrière vs axe de P1, C4 | FO | ≤ 4 cm | axe pointillé + valeur | clip C — Sway + mur | Démontré |
| Montée | **Pivot inversé** | perte de puissance, top | D12 % de poids au sommet | FO | ≤ 45 % sur l'avant | axe centre de masse + barre de poids + graphe | clip J — Poids et équilibre | Démontré |
| Montée | **Bras avant plié** | perte d'amplitude, contact | D5 angle du coude (3D) | FO | > 165° | bras peint rouge / vert | clip B — Bras avant peint | Démontré |
| Montée | **Coude arrière qui s'écarte (flying elbow)** | plan trop vertical | D15 avant-bras arrière vs verticale (3D) | DTL | ≤ 45° (indicatif) | bras arrière peint + valeur | clip N — Coude arrière | Démontré |
| Montée | **Plan trop plat (too flat)** | hook, coincé à l'intérieur | D7 shaft à P3, D17 laid off au sommet | DTL 240 i/s | grip pointe entre balle et pieds | couloir + ligne shaft | clip F — Tête de club (essai) | Club : 240 i/s ou capteur |
| Montée | **Plan trop vertical (too steep)** | slice, divots profonds | D7 shaft à P3, D17 across the line | DTL 240 i/s | idem | couloir + ligne shaft | clip F — Tête de club (essai) | Club : 240 i/s ou capteur |
| Montée | **Armé des poignets trop tôt / tard** | contact, puissance | D6 angle bras avant / club à P3 | FO 240 i/s | 70–110° à P3 | arc du poignet | — | Club : 240 i/s ou capteur |
| Montée | **Overswing** | perte de contrôle | D16 club au sommet vs horizontale | FO | ≤ +10° au-delà de l'horizontale | ligne club + horizontale | clip O — Club au sommet | Démontré |
| Montée | **Rotation insuffisante (épaules / bassin)** | manque de distance | D8, D9, D10 rotations 3D, C5 | DTL | épaules 75–105°, bassin 30–55°, écart 25–55° | vue du dessus + lignes épaules / bassin | clip K — Rotations 3D | Démontré |
| Montée | **Genou arrière qui se tend** | perte de posture, se relever | D11 flexion du genou arrière | FO / DTL | ≥ 60 % de la flexion de P1 | jambe peinte + arc | clip D — Genoux | Démontré |
| Montée | **Perte des angles à la montée** | contact irrégulier | D14 hauteur fesses / tête, C1–C3 | DTL | ± 3–4 cm | lignes + graphe | clip G — Fesses + tête | Exemple proche |
| Descente | **Over the top (out-to-in)** | slice, pull | D22 chemin des mains vs couloir, D30 épaules ouvertes | DTL | mains dans le couloir P5–P6 | tracé lissé + couloir vert | clip A — Chemin des mains + couloir | Démontré |
| Descente | **Coincé à l'intérieur (stuck)** | push, hook | D24 shaft à P6, D22 mains sous le couloir | DTL | shaft sur le plan à P6 | couloir + ligne shaft | clip A — Chemin des mains + couloir | Exemple proche |
| Descente | **Casting / relâchement précoce** | gratte, perte de distance | D23 angle bras–shaft en descente | FO 240 i/s | angle gardé jusqu'à P6 | arc du poignet | clip F — Tête de club (essai) | Club : 240 i/s ou capteur |
| Descente | **Séquence inversée (bras avant bassin)** | over the top, perte de vitesse | D19 pics de vitesse bassin → buste → bras → mains | FO / DTL 240 i/s | bassin en premier | graphe des 4 vitesses | clip L — Séquence et tempo | Exemple proche |
| Descente | **Transition précipitée / tempo** | timing, slice | D25 durée montée / descente | toutes | 2,5–3,5 : 1 | barre de rythme | clip L — Séquence et tempo | Démontré |
| Descente | **Pas d'appui dans le sol (pas de push down)** | manque de vitesse | D21 genoux + hauteur du bassin, C6 | FO / DTL | flexion puis extension jambe avant | anneaux + arcs genoux | clip D — Genoux | Démontré |
| Descente | **Pas de transfert (reste sur l'arrière)** | gratte, top | D20 / D31 % de poids à l'impact, hanche vs mur | FO | ≥ 70 % sur l'avant | barre de poids + graphe, barre « mur » | clip J — Poids et équilibre | Démontré |
| Descente | **Glissade vers la cible (slide)** | push, bloqué | D20 hanche au-delà du mur, C4 | FO | ≤ 8 cm au-delà | barre « mur » + valeur | clip C — Sway + mur | Démontré |
| Impact | **Early extension (fesses vers la balle)** | shank, push / hook, contact fin | D26 fesses vs ligne de P1, C1 | DTL | ≤ 3 cm | ligne des fesses + anneau + graphe | clip G — Fesses + tête | Démontré |
| Impact | **Se relever (stand up)** | top, contact fin | D27 hauteur de tête, C2 | DTL / FO | ≤ 4 cm | ligne de tête + graphe | clip G — Fesses + tête | Démontré |
| Impact | **Flip (poignets cassés, mains derrière)** | trajectoire haute, gratte | D28 mains vs balle (pose) ; angle du shaft : 240 i/s | FO | mains ≥ +2 cm devant la balle | ligne balle + flèche mains | clip M — Mains et tête à l'impact | Démontré |
| Impact | **Bassin bloqué / trop ouvert** | hook / push | D29 ouverture du bassin (3D) | DTL | +20–50° | vue du dessus | clip K — Rotations 3D | Démontré |
| Impact | **Tête devant la balle** | pull, gratte | D33 tête vs balle | FO | ≥ 0 cm derrière | ligne balle + anneau tête | clip M — Mains et tête à l'impact | Démontré |
| Impact | **Jambe avant qui s'effondre** | perte de puissance | D32 extension jambe avant | FO | jambe qui se tend | jambe peinte | clip D — Genoux | Démontré |
| Finish | **Chicken wing (coude avant plié)** | slice, perte de distance | D34 coude avant à P8, C7 | FO | deux bras tendus | bras peint rouge / vert | clip B — Bras avant peint | Exemple proche |
| Finish | **Déséquilibre / finish non tenu** | contact irrégulier | D35 dérive du centre de masse, D36 poids | FO | dérive ≤ 6 cm, ≥ 85 % sur l'avant | axe + barre de poids + badge | clip J — Poids et équilibre | Démontré |
| Finish | **Dos très cambré (reverse C)** | dos | D38 inclinaison latérale du buste | FO | ≤ 20° vers l'arrière | axe du buste + valeur | clip J — Poids et équilibre | Démontré |
