#!/usr/bin/env python3
"""
Kinetra — clips d'exemple complémentaires (adresse, poids, rotations, séquence/tempo, poignets, coude arrière,
club au sommet, plan à P3). 100 % local, mêmes modèles que l'app.
Usage : .venv-ai/bin/python render_more.py <back.mov> <front.mov> <out_dir> <cache_dir>
"""
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

import measures as M
import render_examples as R
from render_examples import CYAN, DARK, GREEN, ORANGE, RED, WHITE

NOSE, L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = M.NOSE, M.L_SH, M.R_SH, M.L_EL, M.R_EL, M.L_WR, M.R_WR
L_HIP, R_HIP, L_KN, R_KN, L_AN, R_AN = M.L_HIP, M.R_HIP, M.L_KN, M.R_KN, M.L_AN, M.R_AN
GREY = (150, 150, 150)
BOX = (16, 10, 7)


def verdict_col(ok):
    return GREEN if ok else RED


def card(wr, frame, fps, draw, title, sub, ok, secs=2.4, zoom=None, tag="P1"):
    """Image figée + marques qui apparaissent en fondu, verdict, légende."""
    h, w = frame.shape[:2]
    n = int(secs * fps)
    for k in range(n):
        img = frame.copy()
        lay = img.copy()
        draw(lay)
        a = min(1.0, k / (0.35 * fps))
        img = cv2.addWeighted(lay, a, img, 1 - a, 0)
        if zoom is not None:
            img = R.crop_zoom(img, zoom, (w, h))
        R.text_layer(img, [(tag, (22, 24), 22, WHITE, "lt", BOX)])
        if ok is not None and k > 0.4 * fps:
            R.badge(img, ok)
        R.caption(img, title, sub)
        wr.write(img)


def mid(a, b):
    return (np.asarray(a, float) + np.asarray(b, float)) / 2


def vline(img, x, y0, y1, col, thick=2, dash=True):
    (R.dashed if dash else lambda i, a, b, c, t: R.glow_line(i, [a, b], c, t, glow=False))(img, (x, y0), (x, y1), col, thick)


def value_chip(img, txt, pos, col, size=22, anchor="lm"):
    R.text_layer(img, [(txt, (int(pos[0]), int(pos[1])), size, col, anchor, BOX)])


def body_box(P, i, js, pad=0.25, h=720, w=720):
    xs, ys = P[i, js, 0], P[i, js, 1]
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    half = max(xs.max() - xs.min(), ys.max() - ys.min()) * (0.5 + pad)
    half = max(half, 90)
    return (cx - half, cy - half, cx + half, cy + half)


# ====================================================================== H — adresse, vue de face
def clip_address_front(ff, P, ph, fps, out, ball, scale):
    p1 = ph["P1"]
    f = ff[p1]
    Pi = P[p1]
    la, ta = Pi[L_AN, :2], Pi[R_AN, :2]
    lead_sign = np.sign(la[0] - ta[0])
    feet_y = max(la[1], ta[1]) + 12
    res = {}
    wr = R.Writer(out, f.shape[1], f.shape[0], fps)

    # 1. position de balle
    bx = ball["xy"][0]
    pos = (bx - ta[0]) / (la[0] - ta[0]) * 100
    ok = 45 <= pos <= 62
    res["ball_pos_pct"] = round(pos)

    def d1(img):
        vline(img, ta[0], feet_y - 140, ball["xy"][1] + 20, CYAN, 3)
        vline(img, la[0], feet_y - 140, ball["xy"][1] + 20, CYAN, 3)
        vline(img, bx, feet_y - 160, ball["xy"][1] + 22, WHITE, 3)
        R.ring(img, ball["xy"], ball["r"] + 5, verdict_col(ok), 3)
        value_chip(img, f"{pos:.0f} %", (bx + 16, feet_y - 150), verdict_col(ok))
    card(wr, f, fps, d1, "Position de balle (fer 7)", f"{pos:.0f} % entre pied arrière et pied avant · cible 45–62 %", ok)

    # 2. largeur des pieds
    shw = abs(Pi[L_SH, 0] - Pi[R_SH, 0])
    stw = abs(la[0] - ta[0])
    ratio = stw / shw
    ok = 0.9 <= ratio <= 1.35
    res["stance_ratio"] = round(ratio, 2)

    def d2(img):
        for x in (Pi[L_SH, 0], Pi[R_SH, 0]):
            vline(img, x, Pi[L_SH, 1], feet_y, WHITE, 2)
        R.glow_line(img, [Pi[R_SH, :2], Pi[L_SH, :2]], CYAN, 4, glow=False)
        R.glow_line(img, [(ta[0], feet_y), (la[0], feet_y)], verdict_col(ok), 5, glow=False)
        value_chip(img, f"× {ratio:.2f}", (la[0] + 14, feet_y), verdict_col(ok))
    card(wr, f, fps, d2, "Largeur des pieds", f"{ratio:.2f} × la largeur d'épaules · cible 0,9–1,35", ok)

    # 3. mains et shaft (« club sur la cuisse gauche »)
    hands = mid(Pi[L_WR, :2], Pi[R_WR, :2])
    sh = M.detect_shaft_static(f, hands, near_pt=np.array(ball["xy"]))
    if sh is not None:
        a, b = sh
        low, high = (a, b) if a[1] > b[1] else (b, a)
        lean = math.degrees(math.atan2(lead_sign * (high[0] - low[0]), low[1] - high[1]))
    else:
        low, high, lean = np.array(ball["xy"]), hands, float("nan")
    ahead = lead_sign * (hands[0] - bx) / scale
    ok = (0 <= lean <= 12) and (-1 <= ahead <= 10)
    res.update({"shaft_lean_deg": round(lean, 1), "hands_ahead_cm": round(ahead, 1)})
    zoom = (hands[0] - 170, hands[1] - 150, hands[0] + 170, hands[1] + 190)

    def d3(img):
        vline(img, bx, hands[1] - 120, ball["xy"][1] + 15, WHITE, 2)
        R.glow_line(img, [low, high + (high - low) * 0.25], verdict_col(ok), 4, glow=False)
        R.capsule(img, Pi[L_HIP, :2], Pi[L_KN, :2], CYAN, 6, 0.45)
        R.ring(img, hands, 10, verdict_col(ok), 3)
    card(wr, f, fps, d3, "Mains et club à l'adresse",
         f"shaft penché de {lean:+.0f}° vers la cible · mains {ahead:+.0f} cm devant la balle · cible 0–12° / 0–10 cm", ok, zoom=zoom)

    # 4. poids et tête
    pct = M.weight_lead_pct(Pi, la[0], ta[0])
    com = M.com_2d(Pi)
    head_b = -lead_sign * (Pi[NOSE, 0] - bx) / scale
    ok = 48 <= pct <= 62 and head_b >= -2
    res.update({"weight_lead_pct": round(pct), "head_behind_ball_cm": round(head_b, 1)})

    def d4(img):
        R.dashed(img, (com[0], Pi[NOSE, 1] - 30), (com[0], feet_y), WHITE, 3)
        R.ring(img, com, 9, verdict_col(48 <= pct <= 62), 4)
        weight_bar(img, ta[0], la[0], feet_y + 26, pct, verdict_col(48 <= pct <= 62))
        vline(img, bx, Pi[NOSE, 1] - 40, ball["xy"][1], GREY, 2)
        R.ring(img, (Pi[NOSE, 0], Pi[NOSE, 1] - 18), 30, verdict_col(head_b >= -2), 3)
    card(wr, f, fps, d4, "Poids et tête", f"{pct:.0f} % sur le pied avant (cible 48–62) · tête {head_b:+.0f} cm derrière la balle (cible ≥ -2)", ok)

    # 5. inclinaison des épaules
    tilt = math.degrees(math.atan2(Pi[R_SH, 1] - Pi[L_SH, 1], abs(Pi[L_SH, 0] - Pi[R_SH, 0])))
    ok = 3 <= tilt <= 14
    res["shoulder_tilt_deg"] = round(tilt, 1)

    def d5(img):
        R.glow_line(img, [Pi[R_SH, :2] - (Pi[L_SH, :2] - Pi[R_SH, :2]) * 0.3, Pi[L_SH, :2] + (Pi[L_SH, :2] - Pi[R_SH, :2]) * 0.3], verdict_col(ok), 4, glow=False)
        R.dashed(img, (Pi[R_SH, 0] - 60, Pi[L_SH, 1]), (Pi[L_SH, 0] + 60, Pi[L_SH, 1]), WHITE, 2)
        value_chip(img, f"{tilt:.0f}°", (Pi[L_SH, 0] + 70, Pi[L_SH, 1]), verdict_col(ok))
    card(wr, f, fps, d5, "Inclinaison des épaules", f"épaule arrière plus basse de {tilt:.0f}° · cible 3–14°", ok)

    # 6. grip : ce que donne la résolution actuelle
    box = (hands[0] - 70, hands[1] - 70, hands[0] + 70, hands[1] + 70)
    hd = M.detect_hands(f, box)
    nh = 0 if not hd else hd["n"]
    res["grip_hands_detected"] = nh

    def d6(img):
        if hd and hd["n"]:
            for hnd in hd["hands"]:
                for x, y in hnd["pts"]:
                    cv2.circle(img, (int(x), int(y)), 2, CYAN, -1, cv2.LINE_AA)
    card(wr, f, fps, d6, "Grip", f"{nh}/2 mains détectées à cette résolution · vidéo rapprochée nécessaire", None,
         zoom=(hands[0] - 90, hands[1] - 90, hands[0] + 90, hands[1] + 90))
    wr.close()
    return res


def weight_bar(img, x_trail, x_lead, y, pct, col):
    x0, x1 = min(x_trail, x_lead), max(x_trail, x_lead)
    cv2.rectangle(img, (int(x0) - 4, int(y) - 9), (int(x1) + 4, int(y) + 9), BOX, -1)
    cv2.rectangle(img, (int(x0), int(y) - 5), (int(x1), int(y) + 5), (70, 70, 70), -1)
    xp = x_trail + (x_lead - x_trail) * pct / 100
    cv2.rectangle(img, (int(min(x_trail, xp)), int(y) - 5), (int(max(x_trail, xp)), int(y) + 5), (120, 120, 120), -1)
    R.ring(img, (xp, y), 8, col, 4)
    R.text_layer(img, [(f"{100 - pct:.0f} %", (int(x_trail - np.sign(x_lead - x_trail) * 10), int(y)), 18, WHITE, "rm" if x_lead > x_trail else "lm", None),
                       (f"{pct:.0f} %", (int(x_lead + np.sign(x_lead - x_trail) * 10), int(y)), 18, col, "lm" if x_lead > x_trail else "rm", None)])


# ====================================================================== I — adresse, vue arrière
def clip_address_back(fb, P, W, ph, fps, out, seg, ball, scale):
    p1 = ph["P1"]
    f = fb[p1]
    Pi, Wi = P[p1], W[p1]
    h, w = f.shape[:2]
    res = {}
    wr = R.Writer(out, w, h, fps)
    hipm, shm = mid(Pi[L_HIP, :2], Pi[R_HIP, :2]), mid(Pi[L_SH, :2], Pi[R_SH, :2])
    ball_side = np.sign(ball["xy"][0] - hipm[0]) or 1.0

    # 1. inclinaison du buste
    tilt = M.trunk_tilt_deg(Wi)
    ok = 30 <= tilt <= 47
    res["spine_tilt_deg"] = round(tilt, 1)

    def d1(img):
        top = shm + (shm - hipm) * 0.35
        R.glow_line(img, [hipm, top], verdict_col(ok), 5, glow=False)
        R.dashed(img, hipm, (hipm[0], hipm[1] - 1.3 * np.linalg.norm(shm - hipm)), WHITE, 2)
        a_up = -90
        a_sp = math.degrees(math.atan2(top[1] - hipm[1], top[0] - hipm[0]))
        R.arc(img, hipm, 60, min(a_up, a_sp), max(a_up, a_sp), verdict_col(ok), 4)
        value_chip(img, f"{tilt:.0f}°", hipm + np.array([ball_side * 70, -70]), verdict_col(ok))
    card(wr, f, fps, d1, "Inclinaison du buste", f"{tilt:.0f}° par rapport à la verticale (3D) · cible 30–47°", ok)

    # 2. forme du dos (silhouette)
    m = seg[p1]
    ys = np.arange(int(shm[1] + 10), int(hipm[1]))
    edge = []
    for y in ys:
        row = np.where(m[y])[0]
        if len(row):
            edge.append((row.min() if ball_side > 0 else row.max(), y))
    edge = np.array(edge, float)
    if len(edge) > 10:
        edge[:, 0] = R.smooth_seq(edge[:, :1], 2.0)[:, 0]
        a, b = edge[0], edge[-1]
        d = b - a
        nrm = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        dev = (edge - a) @ nrm
        outward = -ball_side * nrm[0]  # signe : vers l'extérieur du dos
        bulge = float(dev[np.argmax(np.abs(dev))]) * (1 if outward > 0 else -1) / scale
    else:
        bulge = float("nan")
    shape = "dos plat" if abs(bulge) <= 2.5 else ("dos rond" if bulge > 0 else "dos creusé")
    ok = abs(bulge) <= 2.5
    res["back_bulge_cm"] = round(bulge, 1)

    def d2(img):
        if len(edge) > 10:
            R.glow_line(img, edge, verdict_col(ok), 5)
            R.dashed(img, edge[0], edge[-1], WHITE, 2)
        value_chip(img, shape, (edge[len(edge) // 2][0] - ball_side * 30, edge[len(edge) // 2][1]), verdict_col(ok), anchor="rm" if ball_side > 0 else "lm")
    card(wr, f, fps, d2, "Forme du dos", f"{shape} · écart {bulge:+.1f} cm (cible ±2,5) · estimé, faussé par un pull ample", ok)

    # 3. genoux et équilibre
    flex = 180 - R.angle_at(Wi[R_HIP], Wi[R_KN], Wi[R_AN])
    kn, an = Pi[R_KN, :2], Pi[R_AN, :2]
    over = ball_side * (kn[0] - an[0]) / scale
    ok = 12 <= flex <= 32
    res.update({"knee_flex_deg": round(flex, 1), "knee_over_foot_cm": round(over, 1)})

    def d3(img):
        R.capsule(img, Pi[R_HIP, :2], kn, verdict_col(ok), 7, 0.7)
        R.capsule(img, kn, an, verdict_col(ok), 6, 0.7)
        R.ring(img, kn, 14, WHITE, 3)
        R.dashed(img, kn, (kn[0], an[1] + 10), WHITE, 2)
        value_chip(img, f"{flex:.0f}°", kn + np.array([-ball_side * 30, 0]), verdict_col(ok), anchor="rm" if ball_side > 0 else "lm")
    card(wr, f, fps, d3, "Flexion des genoux", f"{flex:.0f}° (3D) · cible 12–32° · genou {over:+.0f} cm devant la cheville", ok)

    # 4. bras sous les épaules + distance à la balle
    hands = mid(Pi[L_WR, :2], Pi[R_WR, :2])
    off = ball_side * (hands[0] - shm[0]) / scale
    thigh = Pi[R_HIP, :2] + (Pi[R_KN, :2] - Pi[R_HIP, :2]) * 0.55
    gap = ball_side * (hands[0] - thigh[0]) / scale
    ok = -4 <= off <= 10
    res.update({"hands_vs_shoulder_cm": round(off, 1), "hands_to_thigh_cm": round(gap, 1)})

    def d4(img):
        R.dashed(img, shm, (shm[0], hands[1] + 40), WHITE, 3)
        R.ring(img, hands, 10, verdict_col(ok), 3)
        R.glow_line(img, [(thigh[0], hands[1]), (hands[0], hands[1])], CYAN, 3, arrow=True, glow=False)
        value_chip(img, f"{gap:.0f} cm", (hands[0] + ball_side * 18, hands[1] + 26), CYAN, anchor="lm" if ball_side > 0 else "rm")
    card(wr, f, fps, d4, "Bras et distance à la balle", f"mains {off:+.0f} cm de la verticale des épaules (cible -4–10) · {gap:.0f} cm de la cuisse (indicatif)", ok)

    wr.close()
    return res


# ====================================================================== J — poids et équilibre sur tout le swing
def clip_weight(ff, P, ph, fps, out, scale):
    p1 = ph["P1"]
    la, ta = P[p1, L_AN, 0], P[p1, R_AN, 0]
    lead_sign = np.sign(la - ta)
    feet_y = max(P[p1, L_AN, 1], P[p1, R_AN, 1]) + 34
    pct = R.smooth_seq(np.array([[M.weight_lead_pct(P[i], la, ta)] for i in range(len(P))]), 1.2)[:, 0]
    com = R.smooth_seq(np.array([M.com_2d(P[i]) for i in range(len(P))]), 1.2)
    n = len(P)
    fin = range(max(ph["P9"], n - int(0.8 * fps)), n)
    drift = (com[list(fin), 0].max() - com[list(fin), 0].min()) / scale
    lat = M.lateral_tilt_deg(P[n - 1], lead_sign)
    checks = [
        ("P1", ph["P1"], "adresse", 48, 62),
        ("P4", ph["P4"], "sommet : pas de pivot inversé", 0, 45),
        ("P7", ph["P7"], "impact : transfert vers l'avant", 70, 100),
        ("P10", n - 1, "finish", 85, 100),
    ]
    res = {k: round(float(pct[i])) for k, i, *_ in checks}
    res.update({"finish_drift_cm": round(float(drift), 1), "finish_lateral_tilt_deg": round(lat, 1)})
    h, w = ff[0].shape[:2]
    wr = R.Writer(out, w, h, fps)

    def current(i):
        c = None
        for k, idx, lab, lo, hi in checks:
            if i >= idx - 2:
                c = (k, idx, lab, lo, hi)
        return c

    for i, f in enumerate(ff):
        reps = 2 if ph["P3"] <= i <= ph["P8"] else 1
        for _ in range(reps):
            img = f.copy()
            c = current(i)
            okc = c[3] <= pct[i] <= c[4] if c else True
            col = verdict_col(okc) if c and abs(i - c[1]) <= 3 else WHITE
            R.dashed(img, (com[i, 0], P[i, NOSE, 1] - 30), (com[i, 0], feet_y - 30), WHITE, 2)
            R.ring(img, com[i], 9, col, 4)
            weight_bar(img, ta, la, feet_y, pct[i], col)
            graph_marks(img, pct, i, checks, ph)
            R.phase_tag(img, ph, i)
            if i >= n - int(0.8 * fps):
                okf = drift <= 6 and lat <= 20
                R.badge(img, okf)
                R.caption(img, "Finish : équilibre et buste", f"dérive {drift:.0f} cm (cible ≤ 6) · buste {lat:+.0f}° vers l'arrière (cible ≤ 20, pas de « reverse C »)")
            elif c and abs(i - c[1]) <= 3:
                R.caption(img, f"Poids · {c[2]}", f"{pct[i]:.0f} % sur le pied avant · cible {c[3]}–{c[4]} %")
            else:
                R.caption(img, "Poids sur le pied avant", f"{pct[i]:.0f} % · estimé à partir du centre de masse")
            wr.write(img)
        for k, idx, *_ in checks:
            if i == idx and k != "P10":
                wr.write(img, int(fps * 1.0))
    wr.close()
    return res


def graph_marks(img, pct, t, checks, ph):
    x0, y0, W_, H_ = 18, 92, 250, 70
    ov = img.copy()
    cv2.rectangle(ov, (x0 - 8, y0 - 26), (x0 + W_ + 8, y0 + H_ + 8), BOX, -1)
    cv2.addWeighted(ov, 0.78, img, 0.22, 0, img)
    n = len(pct)
    sx = lambda k: x0 + W_ * k / (n - 1)
    sy = lambda v: y0 + H_ * (1 - v / 100)
    cv2.line(img, (x0, int(sy(50))), (x0 + W_, int(sy(50))), (80, 80, 80), 1)
    pts = [(sx(k), sy(v)) for k, v in enumerate(pct) if k <= t]
    if len(pts) > 1:
        R.glow_line(img, pts, WHITE, 2, glow=False)
    for k, idx, lab, lo, hi in checks:
        if t >= idx:
            R.ring(img, (sx(idx), sy(pct[idx])), 4, verdict_col(lo <= pct[idx] <= hi), 3)
    R.text_layer(img, [("Poids sur le pied avant", (x0, y0 - 14), 15, WHITE, "lm", None),
                       (f"{pct[min(t, n - 1)]:.0f} %", (x0 + W_, y0 - 14), 15, WHITE, "rm", None)])


# ====================================================================== K — rotations 3D (vue du dessus)
def clip_rotations(fb, P, W, ph, fps, out):
    sh, pv = M.rotations(W, ph)
    f = -1.0 if sh[ph["P4"]] > 0 else 1.0  # convention : montée = négatif, ouverture vers la cible = positif
    sh, pv = sh * f, pv * f
    top_s, top_p = -sh[ph["P4"]], -pv[ph["P4"]]
    xf = top_s - top_p
    imp_p, imp_s = pv[ph["P7"]], sh[ph["P7"]]
    fin_p = pv[-1]
    checks = {
        "P4": (top_s, 75, 105, "épaules au sommet"), "P4b": (top_p, 30, 55, "bassin au sommet"), "XF": (xf, 25, 55, "écart épaules–bassin"),
        "P7": (imp_p, 20, 50, "bassin ouvert à l'impact"), "P7s": (imp_s, -5, 30, "épaules à l'impact"), "P10": (fin_p, 75, 130, "bassin au finish"),
    }
    res = {k: round(float(v[0]), 1) for k, v in checks.items()}
    h, w = fb[0].shape[:2]
    wr = R.Writer(out, w, h, fps)
    n = len(fb)
    for i, f in enumerate(fb):
        reps = 2 if ph["P3"] <= i <= ph["P8"] else 1
        for _ in range(reps):
            img = f.copy()
            Pi = P[i]
            for a, b, c in ((R_SH, L_SH, CYAN), (R_HIP, L_HIP, ORANGE)):
                v = Pi[b, :2] - Pi[a, :2]
                R.glow_line(img, [Pi[a, :2] - v * 0.35, Pi[b, :2] + v * 0.35], c, 4, glow=False)
            dial(img, sh[i], pv[i], i, ph, checks)
            R.phase_tag(img, ph, i)
            if i >= ph["P7"] - 1 and i < ph["P9"]:
                k = checks["P7"]
                R.caption(img, "Rotations à l'impact", f"bassin {imp_p:+.0f}° (cible +20–50) · épaules {imp_s:+.0f}° (cible -5–30) · estimé, peu fiable à 30 i/s")
            elif i >= ph["P9"]:
                R.caption(img, "Rotation au finish", f"bassin {fin_p:.0f}° (cible ≥ 75) · estimé (3D, 30 i/s)")
            else:
                R.caption(img, "Rotation épaules / bassin (vue du dessus)", f"sommet : épaules {top_s:.0f}° · bassin {top_p:.0f}° · écart {xf:.0f}° (cibles 75–105 / 30–55 / 25–55)")
            wr.write(img)
        if i in (ph["P4"], ph["P7"]):
            wr.write(img, int(fps * 1.2))
    wr.close()
    return res


def dial(img, s_deg, p_deg, i, ph, checks):
    h, w = img.shape[:2]
    c = np.array([w - 110, 150.0])
    rr = 78
    ov = img.copy()
    cv2.circle(ov, (int(c[0]), int(c[1])), rr + 18, BOX, -1, cv2.LINE_AA)
    cv2.addWeighted(ov, 0.8, img, 0.2, 0, img)
    cv2.circle(img, (int(c[0]), int(c[1])), rr, (70, 70, 70), 1, cv2.LINE_AA)
    # cible en haut
    R.text_layer(img, [("cible", (int(c[0]), int(c[1] - rr - 8)), 13, WHITE, "mb", None)])
    for deg, col, L in ((p_deg, ORANGE, rr * 0.75), (s_deg, CYAN, rr)):
        a = math.radians(deg)
        u = np.array([math.cos(a), math.sin(a)])
        R.glow_line(img, [c - u * L, c + u * L], col, 5, glow=False)
    R.text_layer(img, [(f"épaules {s_deg:+.0f}°", (int(c[0]), int(c[1] + rr + 22)), 15, CYAN, "mm", None),
                       (f"bassin {p_deg:+.0f}°", (int(c[0]), int(c[1] + rr + 42)), 15, ORANGE, "mm", None)])


# ====================================================================== L — séquence et tempo
def clip_sequence_tempo(ff, P, W, ph, fps, out, take):
    sp = M.angular_speeds(P, W, ph, fps)
    lo, hi = ph["P4"], min(len(P) - 1, ph["P8"] + 2)
    peaks = {k: lo + int(np.argmax(v[lo:hi + 1])) for k, v in sp.items()}
    order = sorted(peaks, key=lambda k: peaks[k])
    distinct = len(set(peaks.values())) == len(peaks)
    ideal = ["Bassin", "Buste", "Bras", "Mains"]
    seq_ok = distinct and order == ideal
    back_s = (ph["P4"] - take) / fps
    down_s = (ph["P7"] - ph["P4"]) / fps
    ratio = back_s / down_s
    tempo_ok = 2.5 <= ratio <= 3.5
    res = {"peaks_frame": peaks, "order": order, "distinct": distinct, "backswing_s": round(back_s, 2),
           "downswing_s": round(down_s, 2), "tempo_ratio": round(ratio, 2)}
    cols = {"Bassin": ORANGE, "Buste": CYAN, "Bras": WHITE, "Mains": GREEN}
    h, w = ff[0].shape[:2]
    wr = R.Writer(out, w, h, fps)
    for i, f in enumerate(ff):
        reps = 3 if ph["P4"] <= i <= ph["P8"] else 1
        for _ in range(reps):
            img = f.copy()
            # graphe des vitesses normalisées (descente)
            x0, y0, W_, H_ = 18, 92, 300, 110
            ov = img.copy()
            cv2.rectangle(ov, (x0 - 8, y0 - 26), (x0 + W_ + 8, y0 + H_ + 30), BOX, -1)
            cv2.addWeighted(ov, 0.8, img, 0.2, 0, img)
            sx = lambda k: x0 + W_ * (k - ph["P3"]) / (hi - ph["P3"])
            for k, v in sp.items():
                vv = v / (v[lo:hi + 1].max() + 1e-6)
                pts = [(sx(j), y0 + H_ * (1 - min(1, vv[j]))) for j in range(ph["P3"], min(i, hi) + 1)]
                if len(pts) > 1:
                    R.glow_line(img, pts, cols[k], 2, glow=False)
                if i >= peaks[k]:
                    R.ring(img, (sx(peaks[k]), y0 + H_ * (1 - 1.0)), 4, cols[k], 2)
            R.text_layer(img, [("Vitesses en descente (pics)", (x0, y0 - 14), 15, WHITE, "lm", None)] +
                         [(k, (x0 + 75 * j, y0 + H_ + 16), 14, cols[k], "lm", None) for j, k in enumerate(ideal)])
            # barre de tempo
            tb_y = h - 120
            tot = back_s + down_s
            bw = 300
            bx0 = w // 2 - bw // 2
            xb = bx0 + bw * back_s / tot
            cv2.rectangle(img, (bx0, tb_y), (int(xb), tb_y + 14), CYAN, -1)
            cv2.rectangle(img, (int(xb), tb_y), (bx0 + bw, tb_y + 14), ORANGE, -1)
            xt = bx0 + bw * 0.75
            cv2.line(img, (int(xt), tb_y - 6), (int(xt), tb_y + 20), WHITE, 2)
            R.text_layer(img, [(f"montée {back_s:.2f} s", (bx0, tb_y - 14), 15, CYAN, "lm", None),
                               (f"descente {down_s:.2f} s", (bx0 + bw, tb_y - 14), 15, ORANGE, "rm", None)])
            R.phase_tag(img, ph, i)
            if i >= ph["P7"]:
                R.badge(img, tempo_ok)
            seq_txt = " → ".join(order) if distinct else "pics sur la même image (30 i/s)"
            R.caption(img, f"Tempo {ratio:.1f} : 1 (cible 2,5–3,5)", f"séquence : {seq_txt}")
            wr.write(img)
    wr.close()
    return res


# ====================================================================== M — poignets : armé à P3, mains à l'impact
def clip_wrists(ff, P, ph, fps, out, ball, scale):
    p3 = ph["P3"]
    h, w = ff[0].shape[:2]
    lead_sign = np.sign(P[ph["P1"], L_AN, 0] - P[ph["P1"], R_AN, 0])
    res = {}
    wr = R.Writer(out, w, h, fps)
    res["hinge_p3_deg"] = None  # club trop flou à 30 i/s : non mesuré
    # impact : mains devant la balle (pose) — le shaft est trop flou à 30 i/s
    p7 = ph["P7"]
    hands7 = mid(P[p7, L_WR, :2], P[p7, R_WR, :2])
    ahead = lead_sign * (hands7[0] - ball["xy"][0]) / scale
    ok = ahead >= 2
    res["hands_ahead_impact_cm"] = round(ahead, 1)

    def d2(img):
        vline(img, ball["xy"][0], hands7[1] - 140, ball["xy"][1] + 12, WHITE, 2)
        R.ring(img, hands7, 11, verdict_col(ok), 4)
        R.glow_line(img, [(ball["xy"][0], hands7[1]), hands7], verdict_col(ok), 3, arrow=True, glow=False)
        value_chip(img, f"{ahead:+.0f} cm", hands7 + np.array([lead_sign * 22, -26]), verdict_col(ok), anchor="lm" if lead_sign > 0 else "rm")
    card(wr, ff[p7], fps, d2, "Mains à l'impact (anti-flip)", f"mains {ahead:+.0f} cm devant la balle · cible ≥ +2 cm · angle du shaft : club trop flou à 30 i/s", ok, tag="P7",
         zoom=(hands7[0] - 200, hands7[1] - 180, hands7[0] + 200, ball["xy"][1] + 40))
    # impact : tête derrière la balle
    head = P[p7, NOSE, :2]
    hb = -lead_sign * (head[0] - ball["xy"][0]) / scale
    okh = hb >= 0
    res["head_behind_ball_impact_cm"] = round(hb, 1)

    def d3(img):
        vline(img, ball["xy"][0], head[1] - 60, ball["xy"][1] + 12, WHITE, 2)
        R.ring(img, (head[0], head[1] - 18), 32, verdict_col(okh), 4)
        value_chip(img, f"{hb:+.0f} cm", (head[0] - lead_sign * 50, head[1] - 18), verdict_col(okh), anchor="rm" if lead_sign > 0 else "lm")
    card(wr, ff[p7], fps, d3, "Tête à l'impact", f"tête {hb:+.0f} cm derrière la balle · cible ≥ 0", okh, tag="P7")
    wr.close()
    return res


# ====================================================================== N — coude arrière (flying elbow)
def clip_trail_elbow(fb, P, W, ph, fps, out, seg):
    p4 = ph["P4"]
    def fore_vert(i):
        fa = W[i, R_WR] - W[i, R_EL]
        return math.degrees(math.acos(min(1.0, abs(fa[1]) / (np.linalg.norm(fa) + 1e-9))))
    val = fore_vert(p4)
    ok = val <= 45
    res = {"trail_forearm_vs_vertical_p4_deg": round(val, 1)}
    h, w = fb[0].shape[:2]
    wr = R.Writer(out, w, h, fps)
    for i, f in enumerate(fb):
        reps = 2 if ph["P2"] <= i <= ph["P5"] else 1
        for _ in range(reps):
            img = f.copy()
            active = ph["P3"] <= i <= ph["P5"]
            v = fore_vert(i)
            col = verdict_col(v <= 45) if active else WHITE
            paint_trail_arm(img, P[i], seg.get(i), col, 0.86 if active else 0.3)
            if active:
                el = P[i, R_EL, :2]
                R.dashed(img, el, (el[0], el[1] + 90), WHITE, 2)
                value_chip(img, f"{v:.0f}°", el + np.array([-80, 0]), col, anchor="rm")
            R.phase_tag(img, ph, i)
            if i >= p4:
                R.badge(img, ok)
            R.caption(img, "Coude arrière au sommet", f"avant-bras {val:.0f}° de la verticale (3D) · cible ≤ 45° (coude vers le sol)")
            wr.write(img)
        if i == p4:
            wr.write(img, int(fps * 1.2))
    wr.close()
    return res


def paint_trail_arm(img, Pi, m, col, k_alpha):
    if m is None:
        return
    Q = Pi.copy()
    # réutilise la peinture du bras avant en échangeant gauche / droite
    for a, b in ((M.L_SH, M.R_SH), (M.L_EL, M.R_EL), (M.L_WR, M.R_WR), (17, 18), (19, 20), (21, 22)):
        Q[[a, b]] = Q[[b, a]]
    R.paint_sleeve(img, Q, m, col, k_alpha)


# ====================================================================== O — club au sommet (overswing)
def clip_club_top(ff, P, ph, fps, out):
    p4 = ph["P4"]
    lead_sign = np.sign(P[ph["P1"], L_AN, 0] - P[ph["P1"], R_AN, 0])
    found = None
    for i in sorted(range(p4 - 3, p4 + 4), key=lambda k: abs(k - p4)):
        hands = mid(P[i, L_WR, :2], P[i, R_WR, :2])
        s = M.detect_shaft_static(ff[i], hands, min_len=80, max_from_hands=35)
        if s is not None:
            found = (i, hands, s)
            break
    h, w = ff[0].shape[:2]
    wr = R.Writer(out, w, h, fps)
    if not found:
        card(wr, ff[p4], fps, lambda img: None, "Club au sommet", "club non détecté", None, tag="P4")
        wr.close()
        return {"club_top_deg": None}
    i, hands, (a, b) = found
    head = a if np.linalg.norm(a - hands) > np.linalg.norm(b - hands) else b
    past = math.degrees(math.atan2(head[1] - hands[1], abs(head[0] - hands[0])))  # >0 : tête plus basse que les mains
    ok = past <= 10

    def d(img):
        R.glow_line(img, [hands, head], verdict_col(ok), 5, glow=False)
        R.dashed(img, hands, (hands[0] + (head[0] - hands[0]) * 1.1, hands[1]), WHITE, 2)
        value_chip(img, f"{past:+.0f}°", (head[0] + 10 * np.sign(head[0] - hands[0]), head[1] + 30), verdict_col(ok))
    card(wr, ff[i], fps, d, "Longueur de la montée", f"club {past:+.0f}° par rapport à l'horizontale (cible ≤ +10°, au-delà : overswing)", ok, tag="P4", secs=3.0)
    wr.close()
    return {"club_top_deg": round(past, 1)}


# ====================================================================== P — plan à P3 (vue arrière)
def clip_plane_p3(fb, P, ph, fps, out, ball):
    p3 = ph["P3"]
    h, w = fb[0].shape[:2]
    res = {}
    found = None
    for i in sorted(range(p3 - 3, p3 + 4), key=lambda k: abs(k - p3)):
        hands = mid(P[i, L_WR, :2], P[i, R_WR, :2])
        s = M.detect_shaft_static(fb[i], hands, min_len=50, max_from_hands=25)
        if s is not None:
            found = (i, hands, s)
            break
    wr = R.Writer(out, w, h, fps)
    toes = mid(P[ph["P1"], L_AN, :2], P[ph["P1"], R_AN, :2])
    gy = ball["xy"][1]
    if not found:
        card(wr, fb[p3], fps, lambda img: None, "Plan à P3", "club non détecté à cette vitesse", None, tag="P3")
        wr.close()
        return {"plane_p3": None}
    i, hands, (a, b) = found
    d = b - a
    t = (gy - hands[1]) / (d[1] if abs(d[1]) > 1e-6 else 1e-6)
    hit = hands + d * t  # où la ligne du shaft (côté grip) touche le sol
    bx, tx = ball["xy"][0], toes[0]
    lo, hi = sorted([bx, tx])
    ok = lo - 10 <= hit[0] <= hi + 10
    side = "entre la balle et les pieds" if ok else ("au-delà de la balle : trop vertical" if abs(hit[0] - bx) < abs(hit[0] - tx) else "vers les pieds et au-delà : trop plat")
    res = {"plane_p3_hit_x": round(float(hit[0]), 1), "ball_x": round(bx, 1), "toes_x": round(float(tx), 1), "verdict": side}

    def dr(img):
        ov = img.copy()
        cv2.fillPoly(ov, [np.array([[int(bx), int(gy)], [int(tx), int(gy)], [int(hands[0]), int(hands[1])]])], GREEN)
        cv2.addWeighted(ov, 0.18, img, 0.82, 0, img)
        R.glow_line(img, [hands + (hands - hit) * 0.25, hit], verdict_col(ok), 4, glow=False)
        R.ring(img, hit, 8, verdict_col(ok), 3)
        R.ring(img, ball["xy"], ball["r"] + 4, WHITE, 2)
    card(wr, fb[i], fps, dr, "Plan du club à P3", f"le grip pointe {side}", ok, tag="P3", secs=3.0)
    wr.close()
    return res


def main():
    back, front, outd, cache = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
    outd.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    man = {}
    ff, fps_f, Pf, Wf, phf = M.load_video(front, cache)
    ballf = M.detect_hit_ball(ff, Pf, phf)
    phf, _ = M.refine_impact(phf, ff, ballf["xy"], ballf["r"], fps_f)
    scf = R.px_per_cm(Pf, phf["P1"])
    fb, fps_b, Pb, Wb, phb = M.load_video(back, cache)
    ballb = M.detect_hit_ball(fb, Pb, phb)
    phb, _ = M.refine_impact(phb, fb, ballb["xy"], ballb["r"], fps_b)
    scb = R.px_per_cm(Pb, phb["P1"])
    segb = M.load_seg(fb, back, cache)
    man["phases"] = {"front": phf, "back": phb}
    man["H_adresse_face"] = clip_address_front(ff, Pf, phf, fps_f, outd / "H_adresse_face.mp4", ballf, scf)
    man["I_adresse_arriere"] = clip_address_back(fb, Pb, Wb, phb, fps_b, outd / "I_adresse_arriere.mp4", segb, ballb, scb)
    man["J_poids"] = clip_weight(ff, Pf, phf, fps_f, outd / "J_poids_equilibre.mp4", scf)
    man["K_rotations"] = clip_rotations(fb, Pb, Wb, phb, fps_b, outd / "K_rotations.mp4")
    man["L_sequence_tempo"] = clip_sequence_tempo(ff, Pf, Wf, phf, fps_f, outd / "L_sequence_tempo.mp4", M.takeaway_start(Pf, phf, fps_f))
    man["M_poignets"] = clip_wrists(ff, Pf, phf, fps_f, outd / "M_poignets_impact.mp4", ballf, scf)
    man["N_coude_arriere"] = clip_trail_elbow(fb, Pb, Wb, phb, fps_b, outd / "N_coude_arriere.mp4", segb)
    man["O_club_sommet"] = clip_club_top(ff, Pf, phf, fps_f, outd / "O_club_sommet.mp4")
    (outd / "manifest_more.json").write_text(json.dumps(man, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    print(json.dumps(man, indent=2, default=lambda o: o.item() if hasattr(o, "item") else str(o)))


if __name__ == "__main__":
    main()
