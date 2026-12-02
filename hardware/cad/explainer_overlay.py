"""
Kinetra — GeoTrick v2 : textes et étiquettes de la vidéo explicative, puis encodage MP4.

Usage :
    python3 hardware/cad/explainer_overlay.py <frames_dir> <out.mp4>

Écrit aussi <out>_etapes.jpg : une planche avec la fin de chaque étape (notice imprimable).

Lit <frames_dir>/timeline.json et les images r_XXXXX.png écrites par blender_assembly_explainer.py.
Pour chaque image : titre de l'étape, explication en bas, étiquettes reliées aux pièces
(elles apparaissent une par une pendant la pause), barre de progression. Les pauses ne sont
rendues qu'une fois dans Blender : la même image 3D sert pour toute la pause.
"""

import json
import os
import subprocess
import sys
import textwrap

from PIL import Image, ImageDraw, ImageFont

FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

ACCENT = (56, 189, 248)
WARN = (251, 146, 60)
WHITE = (241, 245, 249)
GREY = (148, 163, 184)
PANEL = (8, 12, 22)

END_CARD_S = 4.0


def font(path, size):
    return ImageFont.truetype(path, size)


F_TITLE = font(FONT_B, 34)
F_BADGE = font(FONT_B, 19)
F_BODY = font(FONT_R, 22)
F_WARN = font(FONT_B, 21)
F_LAB = font(FONT_B, 20)
F_SUB = font(FONT_R, 16)
F_BIG = font(FONT_B, 44)


def ramp(t, start, dur=0.3):
    """0 -> 1 entre start et start + dur (en secondes)."""
    if t <= start:
        return 0.0
    return min(1.0, (t - start) / dur)


def with_a(rgb, a):
    return (*rgb, int(round(255 * max(0.0, min(1.0, a)))))


def text_w(draw, s, f):
    return draw.textlength(s, font=f)


def draw_header(d, step, a, W):
    # bande sombre en haut
    for y in range(150):
        d.line([(0, y), (W, y)], fill=(5, 8, 15, int(200 * a * (1 - y / 150) ** 1.4)))
    x = 40
    if step.get("badge"):
        bw = text_w(d, step["badge"], F_BADGE) + 28
        d.rounded_rectangle([x, 30, x + bw, 62], radius=16, fill=with_a(ACCENT, a))
        d.text((x + 14, 46), step["badge"], font=F_BADGE, fill=with_a((6, 20, 33), a), anchor="lm")
        ty = 76
    else:
        ty = 40
    d.text((x, ty), step["title"], font=F_TITLE, fill=with_a(WHITE, a), stroke_width=2, stroke_fill=with_a((0, 0, 0), a * 0.6))


def draw_body(d, step, a, W, H):
    lines = []
    for para in step.get("body") or []:
        lines += [(l, F_BODY, WHITE) for l in textwrap.wrap(para, 92)]
    if step.get("warn"):
        lines += [("⚠ " + l, F_WARN, WARN) for l in textwrap.wrap(step["warn"], 84)]
    if not lines:
        return
    lh = 31
    h = 26 + lh * len(lines)
    y0 = H - 24 - h - 10
    d.rounded_rectangle([30, y0, W - 30, y0 + h], radius=14, fill=with_a(PANEL, 0.82 * a))
    d.rectangle([30, y0 + 12, 35, y0 + h - 12], fill=with_a(ACCENT, a))
    for i, (s, f, c) in enumerate(lines):
        d.text((54, y0 + 13 + i * lh), s, font=f, fill=with_a(c, a))
    return y0


def layout_callouts(d, anchors, callouts, W, bottom_limit):
    """Place les boîtes d'étiquettes près de leur point, sans chevauchement, dans l'image."""
    boxes = []
    for i, (title, sub, _g, _p, off) in enumerate(callouts):
        if anchors is None or i >= len(anchors) or not anchors[i][2]:
            boxes.append(None)
            continue
        ax, ay, _ = anchors[i]
        lw = max(text_w(d, title, F_LAB), text_w(d, sub, F_SUB) if sub else 0) + 28
        lh = 52 if sub else 34
        lx, ly = ax + off[0], ay + off[1]
        bx = min(max(lx - lw / 2, 20), W - 20 - lw)
        by = min(max(ly - lh / 2, 150), bottom_limit - lh - 8)
        for _ in range(12):  # écarte la boîte des boîtes déjà posées
            hit = next((b for b in boxes if b and bx < b[2] + 10 and bx + lw > b[0] - 10
                        and by < b[3] + 8 and by + lh > b[1] - 8), None)
            if not hit:
                break
            down = hit[3] + 8
            if down + lh <= bottom_limit - 8:
                by = down
            else:
                by = hit[1] - 8 - lh
                if by < 150:
                    bx = hit[2] + 12 if hit[2] + 12 + lw <= W - 20 else hit[0] - 12 - lw
                    by = hit[1]
        boxes.append((bx, by, bx + lw, by + lh))
    return boxes


def draw_callout(d, anchor, box, title, sub, a):
    if box is None or a <= 0:
        return
    ax, ay, _ = anchor
    bx, by, bx2, by2 = box
    cx = min(max(ax, bx), bx2)
    cy = by if ay < by else (by2 if ay > by2 else (by + by2) / 2)
    if bx <= ax <= bx2 and by <= ay <= by2:
        cx, cy = ax, ay
    d.line([(ax, ay), (cx, cy)], fill=with_a(WHITE, a * 0.9), width=2)
    d.ellipse([ax - 7, ay - 7, ax + 7, ay + 7], fill=with_a(ACCENT, a), outline=with_a(WHITE, a), width=2)
    d.rounded_rectangle([bx, by, bx2, by2], radius=10, fill=with_a(PANEL, 0.9 * a), outline=with_a(ACCENT, a), width=2)
    d.text((bx + 14, by + 7), title, font=F_LAB, fill=with_a(WHITE, a))
    if sub:
        d.text((bx + 14, by + 31), sub, font=F_SUB, fill=with_a(GREY, a))


def draw_progress(d, frame, total, steps, W, H):
    y = H - 10
    d.rectangle([0, y, W, H], fill=(15, 23, 42, 200))
    d.rectangle([0, y, int(W * frame / total), H], fill=with_a(ACCENT, 1.0))
    for s in steps:
        x = int(W * (s["frames"][0] - 1) / total)
        d.rectangle([x, y, x + 2, H], fill=(5, 8, 15, 255))


def main():
    frames_dir, out_mp4 = sys.argv[1], sys.argv[2]
    meta = json.load(open(os.path.join(frames_dir, "timeline.json"), encoding="utf-8"))
    W, H, fps = meta["width"], meta["height"], meta["fps"]
    steps, frames = meta["steps"], meta["frames"]
    anchors_of = {e["frame"]: e["anchors"] for e in frames}
    total = len(frames)

    ff = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps),
         "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", out_mp4],
        stdin=subprocess.PIPE,
    )
    cache = {}
    last = None
    for e in frames:
        src = e["src"]
        if src not in cache:
            cache.clear()
            cache[src] = Image.open(os.path.join(frames_dir, f"r_{src:05d}.png")).convert("RGBA")
        base = cache[src]
        step = steps[e["step"]]
        f0, f1, f2 = step["frames"]
        t = (e["frame"] - f0) / fps          # secondes depuis le début de l'étape
        th = (e["frame"] - f1) / fps         # secondes depuis le début de la pause
        a_txt = min(ramp(t, 0.0, 0.35), 1.0 - ramp(t, (f2 - f0) / fps - 0.25, 0.25))

        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        draw_header(d, step, a_txt, W)
        y_body = draw_body(d, step, a_txt, W, H) or (H - 30)
        if e["phase"] == "hold" and step["callouts"]:
            anchors = e["anchors"] if e["anchors"] is not None else anchors_of.get(src)
            boxes = layout_callouts(d, anchors, step["callouts"], W, y_body)
            for i, (title, sub, _g, _p, _off) in enumerate(step["callouts"]):
                if boxes[i] is None:
                    continue
                a = ramp(th, 0.25 + 0.55 * i, 0.3) * (1.0 - ramp(t, (f2 - f0) / fps - 0.3, 0.3))
                draw_callout(d, anchors[i], boxes[i], title, sub, a)
        draw_progress(d, e["frame"], total, steps, W, H)
        img = Image.alpha_composite(base, ov).convert("RGB")
        ff.stdin.write(img.tobytes())
        last = base

    # carton de fin : où trouver les fichiers
    end = Image.alpha_composite(last, Image.new("RGBA", (W, H), (5, 8, 15, 215)))
    d = ImageDraw.Draw(end)
    lines = [
        ("Fichiers à imprimer", F_BIG, WHITE),
        ("hardware/cad/v2/ : base, couvercle, plaque, embase (.stl)", F_BODY, GREY),
        ("", F_BODY, GREY),
        ("Guide complet : schéma de câblage, sécurité batterie, codes des clubs", F_BODY, WHITE),
        ("hardware/ASSEMBLY_GUIDE.md", F_BODY, ACCENT),
    ]
    y = 230
    for s, f, c in lines:
        d.text((W / 2, y), s, font=f, fill=c, anchor="mm")
        y += 64 if f is F_BIG else 38
    endb = end.convert("RGB").tobytes()
    for _ in range(int(END_CARD_S * fps)):
        ff.stdin.write(endb)
    ff.stdin.close()
    ff.wait()
    print(f"[overlay] {out_mp4} : {(total + END_CARD_S * fps) / fps:.1f} s")

    # planche « notice » : la fin de la pause de chaque étape (toutes les étiquettes visibles)
    tiles = []
    for step in steps:
        f0, f1, f2 = step["frames"]
        e = next(x for x in frames if x["frame"] == f2 - 1)
        img = Image.open(os.path.join(frames_dir, f"r_{e['src']:05d}.png")).convert("RGBA")
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        draw_header(d, step, 1.0, W)
        y_body = draw_body(d, step, 1.0, W, H) or (H - 30)
        anchors = e["anchors"] if e["anchors"] is not None else anchors_of.get(e["src"])
        if step["callouts"] and anchors:
            boxes = layout_callouts(d, anchors, step["callouts"], W, y_body)
            for i, (title, sub, _g, _p, _off) in enumerate(step["callouts"]):
                if boxes[i] is not None:
                    draw_callout(d, anchors[i], boxes[i], title, sub, 1.0)
        tiles.append(Image.alpha_composite(img, ov).convert("RGB").resize((W // 2, H // 2), Image.LANCZOS))
    cols = 2
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * W // 2 + (cols + 1) * 8, rows * H // 2 + (rows + 1) * 8), (5, 8, 15))
    for i, t in enumerate(tiles):
        sheet.paste(t, (8 + (i % cols) * (W // 2 + 8), 8 + (i // cols) * (H // 2 + 8)))
    sheet_path = os.path.splitext(out_mp4)[0] + "_etapes.jpg"
    sheet.save(sheet_path, quality=88)
    print(f"[overlay] {sheet_path}")


if __name__ == "__main__":
    main()
