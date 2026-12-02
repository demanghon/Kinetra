"""
Kinetra — GeoTrick v1 (test au scotch) : extrait du montage v2 la partie utile au banc d'essai.

Usage :
    python3 hardware/v1/build_v1_docs.py

Écrit dans hardware/v1/ :
- wiring_diagram_geotrick_v1.png : étape 1 du schéma v2 (LiPo + interrupteur ESP101 + XIAO),
  sans l'Auto-ID ni la table des 14 embases, avec les consignes propres au test au scotch ;
- notice/00_pieces.png … 05_a_tape.png : pièces « Commun » + « Test au scotch » et étapes 1 à 5 ;
- notice/notice_montage_v1.pdf : la notice complète (schéma + 6 pages).
Sources : hardware/firmware/wiring_diagram_geotrick_v2.png et hardware/cad/v2/notice/.
"""

import os
import shutil

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
V2_WIRING = os.path.join(ROOT, "firmware", "wiring_diagram_geotrick_v2.png")
V2_NOTICE = os.path.join(ROOT, "cad", "v2", "notice")
OUT_NOTICE = os.path.join(HERE, "notice")

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BG = (10, 15, 28)
PANEL = (20, 30, 48)
CYAN = (56, 189, 248)
GREEN = (34, 197, 94)
TEXT = (226, 232, 240)
MUTED = (148, 163, 184)

STEPS = ["01_flash.png", "02_solder.png", "03_check.png", "04_a_stack.png", "05_a_tape.png"]


def font(path, size):
    return ImageFont.truetype(path, size)


def wiring_v1():
    src = Image.open(V2_WIRING).convert("RGB")
    # Étape 1 du schéma v2 : panneau gauche (alimentation + interrupteur + règles LiPo).
    panel = src.crop((22, 100, 834, 684))
    W = 1600
    H = 800
    out = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(out)
    d.text((28, 22), "KINETRA — Schéma de Montage GeoTrick v1 (test au scotch)", font=font(FB, 30), fill=TEXT)
    d.text((28, 64), "Seeed XIAO BLE nRF52840 Sense (102010469) • Accu LiPo L301525 85 mAh (09958) • Inverseur ESP101 (07179) • firmware geotrick_bench",
           font=font(FR, 16), fill=MUTED)
    d.line((0, 96, W, 96), fill=CYAN, width=3)
    out.paste(panel, (24, 118))
    # Panneau de droite : ce qui change par rapport au v2.
    x0, y0, x1, y1 = 860, 118, W - 24, 118 + panel.size[1]
    d.rounded_rectangle((x0, y0, x1, y1), radius=14, fill=PANEL, outline=GREEN, width=3)
    d.text((x0 + 22, y0 + 18), "VERSION v1 : CE QU'IL FAUT, RIEN DE PLUS", font=font(FB, 21), fill=GREEN)
    lines = [
        ("1.", "Flasher geotrick_bench, carte seule en USB-C, AVANT de souder la LiPo (charge limitée à 50 mA)."),
        ("2.", "Souder uniquement l'étape 1 : fil noir sur BAT−, fil rouge sur COM de l'ESP101, ON → BAT+."),
        ("3.", "D0..D3 restent libres : pas de Pogo-Pin ni d'embase, un seul capteur déplacé de club en club."),
        ("4.", "Isoler la LiPo au ruban, carton ou Kapton entre LiPo et carte, composants vers le haut."),
        ("5.", "Scotcher sur le bout du grip : 2 bandes croisées + 1 tour de ruban, USB-C dégagé, interrupteur accessible."),
        ("6.", "Hauteur IMU ≈ 6 mm, masse ajoutée ≈ 7 g : à saisir dans « fixation » (bench-tape)."),
        ("7.", "Repère : axe Z capteur le long du shaft ; noter (photo) l'orientation USB-C / face du club."),
    ]
    y = y0 + 64
    f_num = font(FB, 17)
    f_txt = font(FR, 17)
    for num, text in lines:
        d.text((x0 + 22, y), num, font=f_num, fill=CYAN)
        words, row, rows = text.split(), "", []
        for w in words:
            test = (row + " " + w).strip()
            if d.textlength(test, font=f_txt) > (x1 - x0 - 80):
                rows.append(row)
                row = w
            else:
                row = test
        rows.append(row)
        for r in rows:
            d.text((x0 + 52, y), r, font=f_txt, fill=TEXT)
            y += 25
        y += 10
    d.text((28, H - 64), "Le boîtier imprimé, l'embase et l'Auto-ID 14 clubs sont dans le schéma v2 (hardware/firmware/wiring_diagram_geotrick_v2.png).",
           font=font(FR, 16), fill=MUTED)
    d.text((28, H - 38), "Notice illustrée v1 : hardware/v1/notice/notice_montage_v1.pdf · généré par hardware/v1/build_v1_docs.py",
           font=font(FR, 16), fill=MUTED)
    path = os.path.join(HERE, "wiring_diagram_geotrick_v1.png")
    out.save(path, optimize=True)
    return path


def pieces_v1():
    src = Image.open(os.path.join(V2_NOTICE, "00_pieces.png")).convert("RGB")
    w, h = src.size
    top = src.crop((0, 0, w, 605))  # titre + rangées « Commun » et « Test au scotch »
    tools = src.crop((0, 1035, w, h))  # ligne des outils
    out = Image.new("RGB", (w, top.size[1] + tools.size[1] + 10), (255, 255, 255))
    out.paste(top, (0, 0))
    out.paste(tools, (0, top.size[1] + 10))
    d = ImageDraw.Draw(out)
    d.rectangle((30, 20, w - 30, 150), fill=(255, 255, 255))
    d.text((45, 28), "Capteur GeoTrick v1", font=font(FB, 64), fill=(17, 17, 20))
    d.text((47, 112), "Test au scotch : ce qu'il faut avant de commencer", font=font(FR, 30), fill=(110, 110, 118))
    path = os.path.join(OUT_NOTICE, "00_pieces.png")
    out.save(path, optimize=True)
    return path


def main():
    os.makedirs(OUT_NOTICE, exist_ok=True)
    wiring = wiring_v1()
    pages = [pieces_v1()]
    for name in STEPS:
        dst = os.path.join(OUT_NOTICE, name)
        shutil.copyfile(os.path.join(V2_NOTICE, name), dst)
        pages.append(dst)
    ref = Image.open(pages[0]).convert("RGB")
    first = Image.open(wiring).convert("RGB")
    first.thumbnail(ref.size)
    rest = [Image.open(p).convert("RGB") for p in pages]
    pdf = os.path.join(OUT_NOTICE, "notice_montage_v1.pdf")
    first.save(pdf, save_all=True, append_images=rest, resolution=150)
    print("ok:", wiring, pdf)


if __name__ == "__main__":
    main()
