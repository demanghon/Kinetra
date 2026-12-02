"""
Kinetra — GeoTrick v2 : mise en page de la notice « façon IKEA ».

Usage :
    python3 hardware/cad/ikea_layout.py <renders_dir> <out_dir>

Lit <renders_dir>/steps.json et les rendus de blender_ikea_steps.py. Écrit dans <out_dir> :
une image par page (00_pieces.png, 01_….png …) et la notice complète notice_montage_v2.pdf.
"""

import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
INK = (17, 17, 20)
GREY = (110, 110, 118)
PALE = (242, 242, 244)
ORANGE = (240, 120, 20)
SECTION = {"Avant tout": (60, 60, 66), "Soudures": (60, 60, 66),
           "Test au scotch": (0, 150, 90), "Boîtier": (30, 90, 200)}

NAMES = {
    "xiao": "Carte XIAO nRF52840 Sense", "usb": "Câble USB-C (données) + PC",
    "lipo": "Batterie LiPo 85 mAh", "switch": "Interrupteur ESP101",
    "lipo_tape": "Ruban isolant", "card": "Carton ou Kapton",
    "gaffer0": "Adhésif toilé", "ring_tape": "Ruban isolant (1 tour)",
    "base": "Coque inférieure", "plate": "Plaque isolante 1 mm", "lid": "Capot",
    "screws": "Vis M3 × 12 mm", "mount": "Embase", "vhb_strip": "Double-face 3M",
    "vhb_ring": "Rondelle double-face Ø25", "band": "Élastiques (ou joints)",
}
INVENTORY = [
    ("Commun", [("xiao", 1), ("lipo", 1), ("switch", 1), ("usb", 1)]),
    ("Test au scotch", [("lipo_tape", 1), ("card", 1), ("gaffer0", 2), ("ring_tape", 1)]),
    ("Boîtier", [("base", 1), ("plate", 1), ("lid", 1), ("screws", 2),
                 ("vhb_strip", 1), ("mount", 1), ("vhb_ring", 1), ("band", 2)]),
]
TOOLS = "Outils : fer à souder 18 W + étain 0,5 mm · pince coupante et à dénuder · gaine thermo · loupe · alcool"


def f(path, size):
    return ImageFont.truetype(path, size)


def on_white(path):
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return bg


def fit(im, w, h):
    im = im.copy()
    im.thumbnail((w, h), Image.LANCZOS)
    return im


def dashed(d, a, b, dash=14, gap=10, width=4, fill=INK):
    (x0, y0), (x1, y1) = a, b
    L = math.hypot(x1 - x0, y1 - y0)
    if L < 1:
        return
    ux, uy = (x1 - x0) / L, (y1 - y0) / L
    t = 0.0
    while t < L:
        e = min(t + dash, L)
        d.line([(x0 + ux * t, y0 + uy * t), (x0 + ux * e, y0 + uy * e)], fill=fill, width=width)
        t = e + gap


def arrow_head(d, a, b, size=26, fill=INK):
    (x0, y0), (x1, y1) = a, b
    ang = math.atan2(y1 - y0, x1 - x0)
    p1 = (x1 - size * math.cos(ang - 0.42), y1 - size * math.sin(ang - 0.42))
    p2 = (x1 - size * math.cos(ang + 0.42), y1 - size * math.sin(ang + 0.42))
    d.polygon([(x1, y1), p1, p2], fill=fill)


def section_pill(d, x, y, text):
    c = SECTION.get(text, INK)
    w = d.textlength(text, font=f(FB, 24)) + 32
    d.rounded_rectangle([x, y, x + w, y + 40], radius=20, fill=c)
    d.text((x + 16, y + 20), text, font=f(FB, 24), fill="white", anchor="lm")
    return w


def layout_labels(d, labels, W, H, top=150, bottom=None):
    bottom = bottom or H - 20
    boxes = []
    font = f(FB, 26)
    for lab in labels:
        ax, ay = lab["at"]
        tw = d.textlength(lab["text"], font=font)
        w, h = tw + 30, 48
        cx, cy = ax + lab["off"][0], ay + lab["off"][1]
        bx = min(max(cx - w / 2, 430 if cy < 900 else 20), W - 20 - w)
        by = min(max(cy - h / 2, top), bottom - h)
        for _ in range(10):
            hit = next((b for b in boxes if bx < b[2] + 10 and bx + w > b[0] - 10 and by < b[3] + 8 and by + h > b[1] - 8), None)
            if not hit:
                break
            by = hit[3] + 10 if hit[3] + 10 + h < bottom else hit[1] - 10 - h
        boxes.append((bx, by, bx + w, by + h))
    return boxes


def draw_label(d, lab, box):
    ax, ay = lab["at"]
    bx, by, bx2, by2 = box
    cx = min(max(ax, bx), bx2)
    cy = by if ay < by else (by2 if ay > by2 else (by + by2) / 2)
    d.line([(ax, ay), (cx, cy)], fill=INK, width=3)
    d.ellipse([ax - 7, ay - 7, ax + 7, ay + 7], fill="white", outline=INK, width=3)
    d.rounded_rectangle(box, radius=10, fill="white", outline=INK, width=3)
    d.text(((bx + bx2) / 2, (by + by2) / 2), lab["text"], font=f(FB, 26), fill=INK, anchor="mm")


def note_band(d, text, W, H):
    font = f(FR, 26)
    words, lines, cur = text.split(), [], ""
    for w in words:
        if d.textlength(cur + " " + w, font=font) > W - 220:
            lines.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    lines.append(cur)
    h = 30 + 36 * len(lines)
    y0 = H - 30 - h
    d.rounded_rectangle([40, y0, W - 40, H - 30], radius=14, fill=PALE)
    d.ellipse([62, y0 + h / 2 - 24, 110, y0 + h / 2 + 24], fill=ORANGE)
    d.text((86, y0 + h / 2), "!", font=f(FB, 34), fill="white", anchor="mm")
    for i, s in enumerate(lines):
        d.text((132, y0 + 18 + 36 * i), s, font=font, fill=INK)
    return y0


def step_page(meta, st, rdir):
    W, H = meta["width"], meta["height"]
    page = on_white(os.path.join(rdir, st["image"]))
    d = ImageDraw.Draw(page)
    # numéro + section + titre
    d.text((44, 18), str(st["n"]), font=f(FB, 120), fill=INK)
    nx = 44 + d.textlength(str(st["n"]), font=f(FB, 120)) + 28
    section_pill(d, nx, 40, st["section"])
    d.text((nx, 92), st["title"], font=f(FB, 36), fill=INK)
    # pièces nécessaires
    if st["parts"]:
        n = len(st["parts"])
        cw = 330 if n <= 2 else 165
        ch = 230 if n <= 2 else 150
        cols = 1 if n <= 2 else 2
        rows = math.ceil(n / cols)
        bx, by = 40, 180
        d.rounded_rectangle([bx, by, bx + cols * cw + 20, by + rows * ch + 20], radius=14, outline=INK, width=3, fill="white")
        for i, (k, q) in enumerate(st["parts"]):
            cx, cy = bx + 10 + (i % cols) * cw, by + 10 + (i // cols) * ch
            th = fit(on_white(os.path.join(rdir, meta["thumbs"][k])), cw - 20, ch - 50)
            page.paste(th, (int(cx + (cw - th.width) / 2), int(cy + 4)))
            d.text((cx + 8, cy + ch - 12), f"{q}x", font=f(FB, 30 if cols == 1 else 24), fill=INK, anchor="ls")
    note_top = note_band(d, st["note"], W, H) if st.get("note") else H - 20
    # flèches de mouvement
    for a, b in st["arrows"]:
        a, b = tuple(a), tuple(b)
        dashed(d, a, b)
        arrow_head(d, a, b)
    # orientation
    if st.get("dir"):
        a, b = st["dir"]["from"], st["dir"]["to"]
        L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        b2 = (a[0] + ux * 120, a[1] + uy * 120)
        d.line([tuple(a), b2], fill=ORANGE, width=9)
        arrow_head(d, a, (b2[0] + ux * 26, b2[1] + uy * 26), size=34, fill=ORANGE)
        txt, ft = st["dir"]["text"], f(FB, 28)
        tx = min(b2[0] + ux * 40 + 6, W - 24 - d.textlength(txt, font=ft))
        d.text((tx, b2[1] + uy * 40 + 34), txt, font=ft, fill=ORANGE, anchor="lm")
    # étiquettes
    boxes = layout_labels(d, st["labels"], W, H, bottom=note_top - 10)
    for lab, box in zip(st["labels"], boxes):
        draw_label(d, lab, box)
    # légende des fils
    if st.get("legend"):
        cols = {"wires_red": (220, 30, 30), "wires_black": (20, 20, 20), "wires_orange": (255, 140, 30)}
        y = note_top - 40 - 46 * len(st["legend"])
        for k, text in st["legend"]:
            d.line([(60, y + 18), (130, y + 18)], fill=cols[k], width=10)
            d.text((150, y + 18), text, font=f(FB, 28), fill=INK, anchor="lm")
            y += 46
    return page.convert("RGB")


def inventory_page(meta, rdir):
    W, H = meta["width"], meta["height"]
    page = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(page)
    d.text((44, 30), "Capteur GeoTrick v2", font=f(FB, 64), fill=INK)
    d.text((46, 110), "Ce qu'il faut avant de commencer", font=f(FR, 32), fill=GREY)
    items = [(sec, k, q) for sec, lst in INVENTORY for (k, q) in lst]
    cols, cw, ch = 4, (W - 80) // 4, 215
    for i, (sec, k, q) in enumerate(items):
        x, y = 40 + (i % cols) * cw, 175 + (i // cols) * ch
        d.rounded_rectangle([x + 6, y + 6, x + cw - 6, y + ch - 6], radius=12, outline=(215, 215, 220), width=2)
        th = fit(on_white(os.path.join(rdir, meta["thumbs"][k])), cw - 140, ch - 70)
        page.paste(th, (int(x + 20), int(y + 16)))
        d.text((x + cw - 22, y + 26), f"{q}x", font=f(FB, 36), fill=INK, anchor="ra")
        c = SECTION.get(sec, INK)
        d.rounded_rectangle([x + cw - 22 - d.textlength(sec, font=f(FB, 16)) - 16, y + 80, x + cw - 22, y + 106], radius=12, fill=c)
        d.text((x + cw - 30, y + 93), sec, font=f(FB, 16), fill="white", anchor="rm")
        d.text((x + 22, y + ch - 22), NAMES[k], font=f(FB, 21), fill=INK, anchor="ls")
    d.text((44, H - 34), TOOLS, font=f(FR, 24), fill=GREY, anchor="ls")
    return page


def main():
    rdir, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    meta = json.load(open(os.path.join(rdir, "steps.json"), encoding="utf-8"))
    pages = [("00_pieces.png", inventory_page(meta, rdir))]
    for st in meta["steps"]:
        pages.append((f"{st['n']:02d}_{st['key']}.png", step_page(meta, st, rdir)))
    for name, im in pages:
        im.save(os.path.join(out, name), optimize=True)
    pdf = os.path.join(out, "notice_montage_v2.pdf")
    pages[0][1].save(pdf, save_all=True, append_images=[p for _, p in pages[1:]], resolution=150)
    print(f"[notice] {len(pages)} pages -> {out}")


if __name__ == "__main__":
    main()
