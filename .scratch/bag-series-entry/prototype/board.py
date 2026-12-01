from PIL import Image, ImageDraw, ImageFont
import glob
fs = sorted(glob.glob("[0-9][0-9]-*.png"))
caps = {
 "01": ("1", "Sac vide", "Point de départ"),
 "02": ("2", "Choisir une série", "Fers, wedges, driver…"),
 "03": ("3a", "Taper le modèle", "Auto-complétion marque + modèle"),
 "04": ("3b", "…ou le scanner", "Dos de la tête : marque + modèle"),
 "05": ("4", "Cocher les fers", "5 à PW + gap wedge, lofts catalogue"),
 "06": ("5", "Scanner le shaft", "Modèle + flex lus sur l'étiquette"),
 "07": ("6", "Valider la série", "7 fers ajoutés d'un coup"),
 "08": ("·", "Aide flex", "Si le flex n'est pas lu"),
 "09": ("7", "Wedges", "54° · 58° (50° déjà = gap)"),
 "10": ("8", "Driver / bois / putter", "Même écran, une tête"),
 "11": ("9", "Mon sac", "Cartes + métriques, comme aujourd'hui"),
 "12": ("10", "Détail du club", "Specs, longueur à mesurer, moyennes"),
}
W, H = 390, 844; S = 0.8; w, h = int(W*S), int(H*S)
cols = 6; gx = 70; top = 150; capH = 90; gy = 60
rows = (len(fs)+cols-1)//cols
board = Image.new("RGB", (60 + cols*w + (cols-1)*gx + 60, top + rows*(h+capH) + (rows-1)*gy + 60), "#F1F5F9")
d = ImageDraw.Draw(board)
F = "/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Bold.ttf"
import os
if not os.path.exists(F):
    import subprocess
    F = subprocess.check_output(["fc-match", "-f", "%{file}", "Roboto:bold"]).decode()
R = subprocess_font = None
import subprocess
FR = subprocess.check_output(["fc-match", "-f", "%{file}", "Roboto"]).decode()
fT = ImageFont.truetype(F, 44); fS = ImageFont.truetype(FR, 22); fC = ImageFont.truetype(F, 24); fc = ImageFont.truetype(FR, 19); fN = ImageFont.truetype(F, 20)
d.text((60, 40), "Kinetra · Ajout du sac par série — prototype", font=fT, fill="#0F172A")
d.text((60, 98), "Saisie assistée (auto-complétion catalogue local) · caméra en raccourci pour la marque/modèle et le shaft · 100 % sur le téléphone", font=fS, fill="#64748B")
for i, f in enumerate(fs):
    r, c = divmod(i, cols)
    x = 60 + c*(w+gx); y = top + r*(h+capH+gy)
    im = Image.open(f).resize((w, h), Image.LANCZOS)
    mask = Image.new("L", (w, h), 0); ImageDraw.Draw(mask).rounded_rectangle((0,0,w,h), 28, fill=255)
    d.rounded_rectangle((x-6, y-6, x+w+6, y+h+6), 32, fill="#0F172A")
    board.paste(im, (x, y), mask)
    n, t, s = caps[f.split("-")[0]]
    d.ellipse((x, y+h+18, x+34, y+h+52), fill="#1D4ED8" if n != "·" else "#94A3B8")
    tw = d.textlength(n, font=fN); d.text((x+17-tw/2, y+h+23), n, font=fN, fill="white")
    d.text((x+44, y+h+20), t, font=fC, fill="#0F172A")
    d.text((x+44, y+h+52), s, font=fc, fill="#64748B")
    if c < cols-1 and i < len(fs)-1:
        ax = x+w+12; ay = y+h//2
        d.line((ax, ay, ax+gx-24, ay), fill="#1D4ED8", width=5)
        d.polygon([(ax+gx-24, ay-11), (ax+gx-10, ay), (ax+gx-24, ay+11)], fill="#1D4ED8")
board.save("parcours-ajout-sac.png", optimize=True)
print(board.size)
