#!/usr/bin/env python3
"""
Tableau « défaut → mesures → marquage → exemple vidéo ».
Source unique : génère `FAUTES.md` (dépôt) et `defauts.html` (page de visionnage).
Usage : python3 fault_table.py <dossier_des_clips>
"""
import html
import sys
from pathlib import Path

# Clips d'exemple produits par render_examples.py
CLIPS = {
    "A": ("A_chemin_mains.mp4", "Chemin des mains + couloir"),
    "B": ("B2_bras_manche.mp4", "Bras avant peint"),
    "C": ("C_sway_mur.mp4", "Sway + mur"),
    "D": ("D_genoux.mp4", "Genoux"),
    "E": ("E_mode_coach.mp4", "Mode coach"),
    "F": ("F_tete_club.mp4", "Tête de club (essai)"),
    "G": ("G_posture_fesses.mp4", "Fesses + tête"),
    "H": ("H_adresse_face.mp4", "Adresse de face"),
    "I": ("I_adresse_arriere.mp4", "Adresse de derrière"),
    "J": ("J_poids_equilibre.mp4", "Poids et équilibre"),
    "K": ("K_rotations.mp4", "Rotations 3D"),
    "L": ("L_sequence_tempo.mp4", "Séquence et tempo"),
    "M": ("M_poignets_impact.mp4", "Mains et tête à l'impact"),
    "N": ("N_coude_arriere.mp4", "Coude arrière"),
    "O": ("O_club_sommet.mp4", "Club au sommet"),
}

# (famille, défaut, effet balle, mesures, vue, cible, marquage, exemple, état)
#   état : "ok" = marquage démontré · "partiel" = exemple proche · "club" = besoin du club (240 i/s / IMU) · "afaire"
ROWS = [
    # ---------------- Adresse
    ("Adresse", "Grip faible / grip fort", "slice / hook", "S1–S2 jointures visibles, V pouce–index", "Photo mains", "2–3 jointures, V vers épaule droite", "points de la main + badge", "H", "video"),
    ("Adresse", "Balle mal placée", "gratte, top, direction", "S3 balle vs pieds", "FO", "fer 7 : 45–62 % vers le pied avant", "ligne balle + lignes pieds + %", "H", "ok"),
    ("Adresse", "Pieds trop serrés / trop écartés", "instabilité, rotation bloquée", "S4 largeur pieds / épaules", "FO", "0,9–1,35 × épaules", "lignes épaules ↔ pieds", "H", "ok"),
    ("Adresse", "Mains derrière la balle / poids sur l'arrière (« club pas assez sur le pied gauche »)", "gratte, flip", "S5 angle du shaft + mains vs balle, S6 centre de masse", "FO", "shaft 0–12° vers la cible, 48–62 % sur l'avant", "ligne shaft + axe centre de masse + barre de poids", "H", "ok"),
    ("Adresse", "Épaules à plat / trop penchées", "plan, contact", "S14 inclinaison des épaules", "FO", "3–14°", "ligne épaules + valeur", "H", "ok"),
    ("Adresse", "Tête devant la balle", "pull, gratte", "S15 tête vs balle", "FO", "≥ -2 cm derrière", "ligne balle + anneau tête", "H", "ok"),
    ("Adresse", "Posture en C (dos rond) / en S (dos creusé)", "manque de rotation, dos", "S7 inclinaison du buste (3D), S8 forme du dos (silhouette)", "DTL", "30–47°, dos plat ±2,5 cm", "axe + arc, contour du dos coloré", "I", "ok"),
    ("Adresse", "Genoux tendus / trop fléchis", "perte de posture", "S9 flexion du genou (3D)", "DTL", "12–32°", "jambe peinte + valeur", "I", "ok"),
    ("Adresse", "Trop près / trop loin de la balle", "shank, pointe", "S10 verticale épaule–mains, S11 distance mains–cuisse", "DTL", "mains -4–10 cm de la verticale", "verticale + flèche mains–cuisse", "I", "partiel"),
    ("Adresse", "Alignement ouvert / fermé", "départ de balle décalé, over the top", "S13 pieds, hanches, épaules vs ligne de visée", "DTL vraie + calibration", "parallèles à la cible", "trois lignes + ligne de visée", None, "video"),
    ("Adresse", "Face ouverte / fermée", "slice / hook", "S16 face du club", "Capteur", "carrée", "valeur (IMU)", None, "club"),
    # ---------------- Montée
    ("Montée", "Départ trop à l'intérieur / extérieur", "plan faux, compensations", "D1 trajectoire des mains, D2 shaft à P2", "DTL", "mains sur la ligne des pieds jusqu'à P2", "tracé des mains", "A", "partiel"),
    ("Montée", "Sway (glissade vers l'arrière)", "contact irrégulier", "D3 hanche arrière vs axe de P1, C4", "FO", "≤ 4 cm", "axe pointillé + valeur", "C", "ok"),
    ("Montée", "Pivot inversé", "perte de puissance, top", "D12 % de poids au sommet", "FO", "≤ 45 % sur l'avant", "axe centre de masse + barre de poids + graphe", "J", "ok"),
    ("Montée", "Bras avant plié", "perte d'amplitude, contact", "D5 angle du coude (3D)", "FO", "> 165°", "bras peint rouge / vert", "B", "ok"),
    ("Montée", "Coude arrière qui s'écarte (flying elbow)", "plan trop vertical", "D15 avant-bras arrière vs verticale (3D)", "DTL", "≤ 45° (indicatif)", "bras arrière peint + valeur", "N", "ok"),
    ("Montée", "Plan trop plat (too flat)", "hook, coincé à l'intérieur", "D7 shaft à P3, D17 laid off au sommet", "DTL 240 i/s", "grip pointe entre balle et pieds", "couloir + ligne shaft", "F", "club"),
    ("Montée", "Plan trop vertical (too steep)", "slice, divots profonds", "D7 shaft à P3, D17 across the line", "DTL 240 i/s", "idem", "couloir + ligne shaft", "F", "club"),
    ("Montée", "Armé des poignets trop tôt / tard", "contact, puissance", "D6 angle bras avant / club à P3", "FO 240 i/s", "70–110° à P3", "arc du poignet", None, "club"),
    ("Montée", "Overswing", "perte de contrôle", "D16 club au sommet vs horizontale", "FO", "≤ +10° au-delà de l'horizontale", "ligne club + horizontale", "O", "ok"),
    ("Montée", "Rotation insuffisante (épaules / bassin)", "manque de distance", "D8, D9, D10 rotations 3D, C5", "DTL", "épaules 75–105°, bassin 30–55°, écart 25–55°", "vue du dessus + lignes épaules / bassin", "K", "ok"),
    ("Montée", "Genou arrière qui se tend", "perte de posture, se relever", "D11 flexion du genou arrière", "FO / DTL", "≥ 60 % de la flexion de P1", "jambe peinte + arc", "D", "ok"),
    ("Montée", "Perte des angles à la montée", "contact irrégulier", "D14 hauteur fesses / tête, C1–C3", "DTL", "± 3–4 cm", "lignes + graphe", "G", "partiel"),
    # ---------------- Transition / descente
    ("Descente", "Over the top (out-to-in)", "slice, pull", "D22 chemin des mains vs couloir, D30 épaules ouvertes", "DTL", "mains dans le couloir P5–P6", "tracé lissé + couloir vert", "A", "ok"),
    ("Descente", "Coincé à l'intérieur (stuck)", "push, hook", "D24 shaft à P6, D22 mains sous le couloir", "DTL", "shaft sur le plan à P6", "couloir + ligne shaft", "A", "partiel"),
    ("Descente", "Casting / relâchement précoce", "gratte, perte de distance", "D23 angle bras–shaft en descente", "FO 240 i/s", "angle gardé jusqu'à P6", "arc du poignet", "F", "club"),
    ("Descente", "Séquence inversée (bras avant bassin)", "over the top, perte de vitesse", "D19 pics de vitesse bassin → buste → bras → mains", "FO / DTL 240 i/s", "bassin en premier", "graphe des 4 vitesses", "L", "partiel"),
    ("Descente", "Transition précipitée / tempo", "timing, slice", "D25 durée montée / descente", "toutes", "2,5–3,5 : 1", "barre de rythme", "L", "ok"),
    ("Descente", "Pas d'appui dans le sol (pas de push down)", "manque de vitesse", "D21 genoux + hauteur du bassin, C6", "FO / DTL", "flexion puis extension jambe avant", "anneaux + arcs genoux", "D", "ok"),
    ("Descente", "Pas de transfert (reste sur l'arrière)", "gratte, top", "D20 / D31 % de poids à l'impact, hanche vs mur", "FO", "≥ 70 % sur l'avant", "barre de poids + graphe, barre « mur »", "J", "ok"),
    ("Descente", "Glissade vers la cible (slide)", "push, bloqué", "D20 hanche au-delà du mur, C4", "FO", "≤ 8 cm au-delà", "barre « mur » + valeur", "C", "ok"),
    # ---------------- Impact
    ("Impact", "Early extension (fesses vers la balle)", "shank, push / hook, contact fin", "D26 fesses vs ligne de P1, C1", "DTL", "≤ 3 cm", "ligne des fesses + anneau + graphe", "G", "ok"),
    ("Impact", "Se relever (stand up)", "top, contact fin", "D27 hauteur de tête, C2", "DTL / FO", "≤ 4 cm", "ligne de tête + graphe", "G", "ok"),
    ("Impact", "Flip (poignets cassés, mains derrière)", "trajectoire haute, gratte", "D28 mains vs balle (pose) ; angle du shaft : 240 i/s", "FO", "mains ≥ +2 cm devant la balle", "ligne balle + flèche mains", "M", "ok"),
    ("Impact", "Bassin bloqué / trop ouvert", "hook / push", "D29 ouverture du bassin (3D)", "DTL", "+20–50°", "vue du dessus", "K", "ok"),
    ("Impact", "Tête devant la balle", "pull, gratte", "D33 tête vs balle", "FO", "≥ 0 cm derrière", "ligne balle + anneau tête", "M", "ok"),
    ("Impact", "Jambe avant qui s'effondre", "perte de puissance", "D32 extension jambe avant", "FO", "jambe qui se tend", "jambe peinte", "D", "ok"),
    # ---------------- Sortie / finish
    ("Finish", "Chicken wing (coude avant plié)", "slice, perte de distance", "D34 coude avant à P8, C7", "FO", "deux bras tendus", "bras peint rouge / vert", "B", "partiel"),
    ("Finish", "Déséquilibre / finish non tenu", "contact irrégulier", "D35 dérive du centre de masse, D36 poids", "FO", "dérive ≤ 6 cm, ≥ 85 % sur l'avant", "axe + barre de poids + badge", "J", "ok"),
    ("Finish", "Dos très cambré (reverse C)", "dos", "D38 inclinaison latérale du buste", "FO", "≤ 20° vers l'arrière", "axe du buste + valeur", "J", "ok"),
]

STATE = {"ok": ("Démontré", "ok"), "partiel": ("Exemple proche", "mid"), "club": ("Club : 240 i/s ou capteur", "ko"), "video": ("Vidéo à fournir", "vid"), "afaire": ("À faire", "todo")}


def write_md(path):
    lines = [
        "# Défauts → mesures → marquage",
        "",
        "Généré par `proto/fault_table.py` (ne pas éditer à la main). Codes de mesure : voir `CATALOGUE.md`.",
        "",
        "État : **Démontré** = marquage visible dans le clip · **Exemple proche** = le clip montre la marque sur un cas voisin · **Club** = attend la détection du club (vidéo 240 i/s) ou le capteur IMU · **Vidéo à fournir** = demande une prise de vue dédiée.",
        "",
        "| Famille | Défaut | Effet sur la balle | Mesures | Vue | Cible | Marquage | Exemple | État |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for fam, d, eff, mes, vue, cib, mar, ex, st in ROWS:
        exs = f"clip {ex} — {CLIPS[ex][1]}" if ex else "—"
        lines.append(f"| {fam} | **{d}** | {eff} | {mes} | {vue} | {cib} | {mar} | {exs} | {STATE[st][0]} |")
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_html(path):
    e = html.escape
    fams = []
    for r in ROWS:
        if r[0] not in fams:
            fams.append(r[0])
    counts = {k: sum(1 for r in ROWS if r[8] == k) for k in STATE}
    body = []
    for fam in fams:
        body.append(f'<tr class="fam"><th colspan="7">{e(fam)}</th></tr>')
        for f_, d, eff, mes, vue, cib, mar, ex, st in ROWS:
            if f_ != fam:
                continue
            btn = (f'<button class="play" data-src="{e(CLIPS[ex][0])}" data-t="{e(d)}">▶ {e(ex)} · {e(CLIPS[ex][1])}</button>'
                   if ex else '<span class="none">pas encore</span>')
            lab, cls = STATE[st]
            body.append(
                f'<tr><td data-l="Défaut"><b>{e(d)}</b><span class="eff">{e(eff)}</span></td>'
                f'<td data-l="Mesures">{e(mes)}</td><td data-l="Vue">{e(vue)}</td><td data-l="Cible">{e(cib)}</td>'
                f'<td data-l="Marquage">{e(mar)}</td><td data-l="Exemple">{btn}</td>'
                f'<td data-l="État"><span class="v {cls}">{e(lab)}</span></td></tr>')
    page = f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kinetra · Défauts et marquages</title>
<style>
body{{margin:0;background:#070A10;color:#E8EDF4;font:15px/1.45 system-ui,-apple-system,sans-serif}}
main{{max-width:1240px;margin:0 auto;padding:20px 16px 80px}}
h1{{font-size:26px;margin:0 0 6px}}
.lede{{color:#9AA4B2;margin:0 0 10px;max-width:75ch}}
nav a{{color:#7dd3fc}}
.sum{{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 18px}}
table{{border-collapse:collapse;width:100%}}
th,td{{text-align:left;vertical-align:top;padding:9px 8px;border-bottom:1px solid #1C2330}}
thead th{{color:#9AA4B2;font-size:13px;font-weight:600}}
tr.fam th{{background:#0F1520;color:#fff;font-size:16px;padding:10px 8px}}
.eff{{display:block;color:#9AA4B2;font-size:13px;margin-top:2px}}
.v{{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}}
.ok{{background:#14532d;color:#86efac}}.vid{{background:#1e3a8a;color:#bfdbfe}}.mid{{background:#78350f;color:#fde68a}}.ko{{background:#7f1d1d;color:#fca5a5}}.todo{{background:#1f2937;color:#cbd5e1}}
.play{{font:600 13px system-ui;background:#0e7490;color:#fff;border:0;border-radius:8px;padding:8px 10px;cursor:pointer;text-align:left;min-height:36px}}
.none{{color:#64748b;font-size:13px}}
#pl{{position:fixed;inset:0;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:16px}}
#pl[hidden]{{display:none}}
#pl figure{{margin:0;max-width:720px;width:100%}}
#pl video{{width:100%;border-radius:10px;background:#000}}
#pl figcaption{{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-top:8px}}
#pl button{{font:600 14px system-ui;background:#E8EDF4;color:#070A10;border:0;border-radius:8px;padding:10px 14px}}
@media(max-width:820px){{thead{{display:none}}tr{{display:grid;padding:10px 0;border-bottom:1px solid #1C2330}}tr.fam{{padding:0}}td{{border:0;padding:4px 0;display:grid;grid-template-columns:7.5em 1fr;gap:8px}}td::before{{content:attr(data-l);color:#9AA4B2;font-size:13px}}td:first-child{{display:block}}td:first-child::before{{content:none}}}}
</style></head><body><main>
<h1>Défauts → mesures → marquage</h1>
<p class="lede">Pour chaque défaut : ce qu'on mesure, la cible, la marque affichée et un clip d'exemple sur tes vidéos. Codes de mesure (S = adresse, D = pendant le swing, C = courbe) détaillés dans <code>CATALOGUE.md</code>.</p>
<nav><a href="./">← Retour aux clips</a></nav>
<div class="sum"><span class="v ok">{counts['ok']} démontrés</span><span class="v mid">{counts['partiel']} exemples proches</span><span class="v ko">{counts['club']} attendent le club</span><span class="v vid">{counts['video']} vidéo à fournir</span></div>
<table><thead><tr><th>Défaut et effet balle</th><th>Mesures</th><th>Vue</th><th>Cible</th><th>Marquage</th><th>Exemple</th><th>État</th></tr></thead>
<tbody>{''.join(body)}</tbody></table>
</main>
<div id="pl" hidden><figure><video id="vid" controls playsinline muted loop></video><figcaption><span id="cap"></span><button id="close">Fermer</button></figcaption></figure></div>
<script>
{{const pl=document.getElementById('pl'),v=document.getElementById('vid'),cap=document.getElementById('cap');
document.querySelectorAll('.play').forEach(b=>b.addEventListener('click',()=>{{v.src=b.dataset.src;cap.textContent=b.dataset.t;pl.hidden=false;v.play().catch(()=>{{}})}}));
const close=()=>{{v.pause();pl.hidden=true}};
document.getElementById('close').addEventListener('click',close);
pl.addEventListener('click',e=>{{if(e.target===pl)close()}});}}
</script></body></html>"""
    Path(path).write_text(page, encoding="utf-8")


if __name__ == "__main__":
    out = Path(sys.argv[1])
    write_html(out / "defauts.html")
    write_md(Path(__file__).resolve().parents[1] / "FAUTES.md")
    print(f"{len(ROWS)} défauts")
