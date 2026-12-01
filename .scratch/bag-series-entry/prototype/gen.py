"""Generates the bag-entry prototype screens (HTML, 390x844) for headless Chrome screenshots."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
MOBILE = "/home/demanghon/workspaces/Kinetra/apps/mobile"
VI = MOBILE + "/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons"
GLYPHS = json.load(open(VI + "/glyphmaps/MaterialCommunityIcons.json"))
VIS = "file://" + MOBILE + "/assets/visuals/"


def ic(name, size=20, color="currentColor", extra=""):
    return f'<span class="mdi" style="font-size:{size}px;color:{color};{extra}">&#{GLYPHS[name]};</span>'


CSS = f"""
@font-face {{ font-family: MDI; src: url('file://{VI}/Fonts/MaterialCommunityIcons.ttf'); }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html, body {{ width: 390px; height: 844px; overflow: hidden; }}
body {{ font-family: Roboto, 'Noto Sans', sans-serif; background: #EDF1F4; color: #0F172A; position: relative; }}
.mdi {{ font-family: MDI; line-height: 1; display: inline-block; vertical-align: middle; }}
.status {{ height: 36px; display: flex; align-items: center; justify-content: space-between; padding: 0 22px; font-size: 14px; font-weight: 600; }}
.top {{ height: 58px; display: flex; align-items: center; padding: 0 12px; gap: 6px; background: #F4F8F5; border-bottom: 1px solid rgba(15,23,42,.08); }}
.top h1 {{ flex: 1; font-size: 19px; font-weight: 700; letter-spacing: -.2px; }}
.iconbtn {{ width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 20px; }}
.count {{ font-size: 13px; font-weight: 700; color: #64748B; background: #E2E8F0; padding: 5px 10px; border-radius: 999px; }}
.body {{ padding: 16px 18px; }}
.label {{ font-size: 12px; font-weight: 700; letter-spacing: .9px; color: #64748B; text-transform: uppercase; margin: 18px 0 8px; }}
.label:first-child {{ margin-top: 4px; }}
.field {{ display: flex; gap: 8px; align-items: stretch; }}
.input {{ flex: 1; height: 52px; background: #fff; border: 1.5px solid #CBD5E1; border-radius: 14px; display: flex; align-items: center; padding: 0 14px; font-size: 16px; gap: 10px; }}
.input.focus {{ border-color: #1D4ED8; box-shadow: 0 0 0 4px rgba(29,78,216,.12); }}
.input.filled {{ border-color: #CBD5E1; }}
.input .ph {{ color: #94A3B8; }}
.input .caret {{ width: 2px; height: 22px; background: #1D4ED8; margin-left: -8px; }}
.scan {{ width: 52px; height: 52px; border-radius: 14px; background: #1D4ED8; color: #fff; display: flex; align-items: center; justify-content: center; }}
.scan.ghost {{ background: #DBEAFE; color: #1D4ED8; }}
.sugg {{ background: #fff; border-radius: 14px; margin-top: 8px; box-shadow: 0 8px 24px rgba(15,23,42,.10); overflow: hidden; border: 1px solid rgba(15,23,42,.06); }}
.sugg .row {{ display: flex; align-items: center; padding: 13px 14px; gap: 10px; border-bottom: 1px solid rgba(15,23,42,.06); font-size: 15.5px; }}
.sugg .row:last-child {{ border-bottom: 0; }}
.sugg .row.hl {{ background: #EFF4FF; }}
.sugg b {{ color: #1D4ED8; }}
.sugg .yr {{ margin-left: auto; color: #94A3B8; font-size: 13px; }}
.sugg .free {{ color: #64748B; font-size: 14px; }}
.chipsel {{ display: flex; align-items: center; gap: 10px; background: #fff; border: 1.5px solid #CBD5E1; border-radius: 14px; padding: 10px 12px; }}
.chipsel .t {{ font-size: 16.5px; font-weight: 700; }}
.chipsel .s {{ font-size: 12.5px; color: #64748B; margin-top: 2px; }}
.chipsel .x {{ margin-left: auto; color: #94A3B8; }}
.pills {{ display: flex; gap: 4px; flex-wrap: wrap; }}
.pill {{ width: 40.5px; height: 62px; border-radius: 13px; background: #fff; border: 1.5px solid #CBD5E1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; }}
.pill .n {{ font-size: 18px; font-weight: 800; color: #94A3B8; }}
.pill .l {{ font-size: 11px; color: #94A3B8; }}
.pill.on {{ background: #1D4ED8; border-color: #1D4ED8; }}
.pill.on .n, .pill.on .l {{ color: #fff; }}
.pill.wide {{ width: 54px; }}
.pill.gw {{ background: #F1F5F9; border-style: dashed; }}
.pill.gw .n {{ color: #CBD5E1; text-decoration: line-through; }}
.hint {{ font-size: 12.5px; color: #64748B; margin-top: 8px; display: flex; gap: 6px; align-items: center; }}
.seg {{ display: flex; gap: 7px; }}
.seg div {{ flex: 1; height: 46px; border-radius: 12px; background: #fff; border: 1.5px solid #CBD5E1; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 16px; color: #334155; }}
.seg div.on {{ background: #1D4ED8; border-color: #1D4ED8; color: #fff; }}
.seg div.dis {{ color: #CBD5E1; border-color: #E2E8F0; background: #F8FAFC; }}
.seg div.help {{ flex: .9; color: #1D4ED8; border-style: dashed; font-size: 14px; gap: 4px; }}
.read {{ display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; color: #1D4ED8; background: #DBEAFE; padding: 3px 9px; border-radius: 999px; margin-left: 8px; letter-spacing: 0; text-transform: none; }}
.footer {{ position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 18px 26px; background: linear-gradient(to top, #EDF1F4 75%, rgba(237,241,244,0)); }}
.cta {{ height: 56px; border-radius: 16px; background: #1D4ED8; color: #fff; font-size: 17px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 8px 20px rgba(29,78,216,.28); }}
.cta.dis {{ background: #CBD5E1; box-shadow: none; }}
.cta.sec {{ background: #fff; color: #1D4ED8; border: 1.5px solid #1D4ED8; box-shadow: none; }}
.dim {{ position: absolute; inset: 0; background: rgba(2,6,23,.5); }}
.sheet {{ position: absolute; left: 0; right: 0; bottom: 0; background: #fff; border-radius: 26px 26px 0 0; padding: 10px 18px 26px; }}
.grab {{ width: 40px; height: 4px; border-radius: 2px; background: #CBD5E1; margin: 0 auto 14px; }}
.cam {{ position: relative; height: 270px; border-radius: 18px; overflow: hidden; background: #000; }}
.cam img {{ width: 100%; height: 100%; object-fit: cover; }}
.cam .frame {{ position: absolute; left: 9%; right: 9%; top: 18%; bottom: 18%; border: 2.5px solid rgba(96,165,250,.95); border-radius: 14px; }}
.cam .torch {{ position: absolute; right: 10px; top: 10px; width: 40px; height: 40px; border-radius: 20px; background: rgba(2,6,23,.65); display: flex; align-items: center; justify-content: center; color: #fff; }}
.cam .live {{ position: absolute; left: 10px; top: 10px; background: rgba(2,6,23,.7); color: #fff; font-size: 12px; font-weight: 600; padding: 6px 10px; border-radius: 999px; display: flex; gap: 6px; align-items: center; }}
.dot {{ width: 8px; height: 8px; border-radius: 4px; background: #22C55E; display: inline-block; }}
.found {{ display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }}
.found span {{ display: inline-flex; gap: 5px; align-items: center; border: 1.5px solid #22C55E; border-radius: 999px; padding: 6px 11px; font-size: 14px; font-weight: 600; }}
.found span.wait {{ border-color: #CBD5E1; color: #94A3B8; }}
.card {{ background: rgba(255,255,255,.9); border-radius: 18px; border: 1px solid rgba(15,23,42,.06); padding: 14px; }}
.note {{ font-size: 13px; color: #64748B; line-height: 1.45; }}
"""


def page(name, inner, title=None):
    html = f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>
<div class="status"><span>18:42</span><span>{ic('wifi',16)} {ic('signal-cellular-3',16)} {ic('battery-80',16)}</span></div>
{inner}</body></html>"""
    open(os.path.join(HERE, name + ".html"), "w").write(html)


def topbar(title, left="close", right=""):
    return f'<div class="top"><div class="iconbtn">{ic(left if left != "back" else "chevron-left", 26)}</div><h1>{title}</h1>{right}</div>'


IRONS = [("4", 21), ("5", 24), ("6", 27), ("7", 30), ("8", 34), ("9", 39), ("P", 44), ("G", 50)]


def pills(items, on, wide=False):
    return '<div class="pills">' + "".join(
        f'<div class="pill{" on" if c in on else ""}{" wide" if wide else ""}"><div class="n">{c}</div><div class="l">{l}°</div></div>' for c, l in items) + "</div>"


def model_filled(t, s):
    return f'<div class="chipsel">{ic("check-circle", 22, "#1D4ED8")}<div><div class="t">{t}</div><div class="s">{s}</div></div><span class="x">{ic("pencil-outline", 20)}</span></div>'


# 01 — empty bag
page("01-sac-vide", topbar("Mon sac", "chevron-left", '<span class="count">0/14</span>') + f"""
<div class="body" style="padding-top:40px">
  <div class="card" style="text-align:center;padding:30px 20px;border:2px dashed #CBD5E1;background:transparent">
    {ic('bag-personal-outline', 46, '#1D4ED8')}
    <div style="font-size:20px;font-weight:800;margin-top:12px">Votre sac est vide</div>
    <div class="note" style="margin-top:8px">Ajoutez vos clubs par série : tous les fers d’un coup, puis les wedges, le driver…<br>Rien n’est envoyé : le sac reste sur ce téléphone.</div>
    <div class="cta" style="margin-top:22px">{ic('plus',22)} Ajouter des clubs</div>
  </div>
</div>""")

# 02 — choose series
def tile(img, name, sub, done=False):
    badge = f'<span style="position:absolute;top:10px;right:10px">{ic("check-circle",22,"#1D4ED8")}</span>' if done else ""
    return f"""<div style="position:relative;background:#fff;border-radius:18px;border:1.5px solid {'#1D4ED8' if done else '#E2E8F0'};padding:14px 12px;display:flex;flex-direction:column;align-items:center;gap:6px">{badge}
<img src="{VIS}{img}" style="height:58px;object-fit:contain"><div style="font-weight:800;font-size:16px">{name}</div><div style="font-size:12.5px;color:#64748B;text-align:center">{sub}</div></div>"""

page("02-choisir-serie", topbar("Ajouter au sac", "close", '<span class="count">0/14</span>') + f"""
<div class="body">
  <div class="note" style="margin-bottom:14px">Quelle série voulez-vous ajouter ?</div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
    {tile('club-iron.png','Fers','Toute la série en une fois')}
    {tile('club-wedge.png','Wedges','Un ou plusieurs lofts')}
    {tile('club-driver.png','Driver','')}
    {tile('club-wood.png','Bois & hybrides','Plusieurs têtes possibles')}
    {tile('club-putter.png','Putter','')}
  </div>
</div>""")

# 03 — iron search
page("03-fers-recherche", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body">
  <div class="label">Marque et modèle</div>
  <div class="field"><div class="input focus">{ic('magnify',22,'#64748B')}<span>mizuno pro 24</span><span class="caret"></span></div><div class="scan">{ic('camera-outline',24)}</div></div>
  <div class="sugg">
    <div class="row hl">{ic('golf',20,'#1D4ED8')}<span><b>Mizuno Pro 24</b>5</span><span class="yr">2024</span></div>
    <div class="row">{ic('golf',20,'#94A3B8')}<span><b>Mizuno Pro 24</b>3</span><span class="yr">2024</span></div>
    <div class="row">{ic('golf',20,'#94A3B8')}<span><b>Mizuno Pro 24</b>1</span><span class="yr">2024</span></div>
    <div class="row free">{ic('pencil-outline',20,'#94A3B8')}<span>Utiliser « mizuno pro 24 » (hors catalogue)</span></div>
  </div>
  <div class="hint" style="margin-top:14px">{ic('camera-outline',16,'#1D4ED8')} ou visez le dos de la tête avec la caméra</div>
</div>
<div style="position:absolute;left:0;right:0;bottom:0;height:250px;background:#D1D5DB;padding:8px 4px">
  {''.join(f'<div style="display:flex;gap:5px;justify-content:center;margin:7px 0">' + ''.join(f'<div style="width:{32 if len(r)>9 else 34}px;height:44px;background:#fff;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:18px;color:#111">{k}</div>' for k in r) + '</div>' for r in ['azertyuiop','qsdfghjklm','wxcvbn'])}
</div>""")

# 04 — scan head
page("04-scan-modele", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body"><div class="label">Marque et modèle</div>
<div class="field"><div class="input"><span class="ph">Rechercher…</span></div><div class="scan">{ic('camera-outline',24)}</div></div></div>
<div class="dim"></div>
<div class="sheet"><div class="grab"></div>
  <div style="display:flex;align-items:center;margin-bottom:12px"><div style="font-size:18px;font-weight:800;flex:1">Visez le dos de la tête</div>{ic('close',24,'#64748B')}</div>
  <div class="cam"><img src="cam-head.jpg"><div class="frame"></div><div class="torch">{ic('flashlight-off',20)}</div><div class="live"><span class="dot"></span>Lecture en direct</div></div>
  <div class="found"><span>{ic('check-circle',16,'#22C55E')} Mizuno</span><span>{ic('check-circle',16,'#22C55E')} Pro 245</span></div>
  <div class="note" style="margin-top:12px">Reconnu — fermeture automatique…</div>
</div>""")

# 05 — model filled, irons selection, shaft empty
page("05-fers-serie", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body">
  <div class="label">Marque et modèle <span class="read">{ic('camera-outline',13)} lu par la caméra</span></div>
  {model_filled('Mizuno Pro 245', 'Fers · 2024 · lame creuse')}
  <div class="label">Fers dans le sac</div>
  {pills(IRONS, {'5','6','7','8','9','P','G'})}
  <div class="hint">{ic('gesture-tap',16)} P = pitching · G = gap wedge · appui long pour corriger un loft</div>
  <div class="label">Shaft · toute la série</div>
  <div class="field"><div class="input focus"><span class="ph">Modèle du shaft…</span></div><div class="scan">{ic('camera-outline',24)}</div></div>
  <div class="hint">{ic('information-outline',16)} De série : KBS Tour · le vôtre peut être différent</div>
  <div class="label">Flex</div>
  <div class="seg"><div class="dis">L</div><div class="dis">A</div><div class="dis">R</div><div class="dis">S</div><div class="dis">X</div><div class="help">{ic('help-circle-outline',16)} aide</div></div>
</div>
<div class="footer"><div class="cta dis">Ajouter 7 fers au sac</div></div>""")

# 06 — scan shaft
page("06-scan-shaft", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body"><div class="label">Marque et modèle</div>{model_filled('Mizuno Pro 245', 'Fers · 2024')}</div>
<div class="dim"></div>
<div class="sheet"><div class="grab"></div>
  <div style="display:flex;align-items:center;margin-bottom:12px"><div style="font-size:18px;font-weight:800;flex:1">Visez l’étiquette du shaft</div>{ic('close',24,'#64748B')}</div>
  <div class="cam"><img src="cam-shaft.jpg"><div class="frame"></div><div class="torch" style="background:#FACC15;color:#0F172A">{ic('flashlight',20)}</div><div class="live"><span class="dot"></span>Lecture en direct</div></div>
  <div class="found"><span>{ic('check-circle',16,'#22C55E')} N.S. Pro Modus3 Tour 105</span><span>{ic('check-circle',16,'#22C55E')} Flex S</span></div>
  <div class="note" style="margin-top:12px">Tournez le shaft pour lire le flex s’il n’apparaît pas.</div>
</div>""")

# 07 — ready
page("07-fers-pret", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body">
  <div class="label">Marque et modèle</div>
  {model_filled('Mizuno Pro 245', 'Fers · 2024')}
  <div class="label">Fers dans le sac</div>
  {pills(IRONS, {'5','6','7','8','9','P','G'})}
  <div class="label">Shaft · toute la série <span class="read">{ic('camera-outline',13)} lu</span></div>
  {model_filled('N.S. Pro Modus3 Tour 105', 'Acier')}
  <div class="label">Flex <span class="read">{ic('camera-outline',13)} lu sur l’étiquette</span></div>
  <div class="seg"><div>L</div><div>A</div><div>R</div><div class="on">S</div><div>X</div><div class="help">{ic('help-circle-outline',16)} aide</div></div>
  <div class="hint" style="margin-top:16px">{ic('ruler',16)} Longueur et lie : valeurs du catalogue, modifiables sur chaque fer.</div>
</div>
<div class="footer"><div class="cta">{ic('check',22)} Ajouter 7 fers au sac</div></div>""")

# 08 — flex help
page("08-aide-flex", topbar("Fers", "back", '<span class="count">0/14</span>') + f"""
<div class="body"><div class="label">Flex</div><div class="seg"><div>L</div><div>A</div><div>R</div><div>S</div><div>X</div><div class="help">aide</div></div></div>
<div class="dim"></div>
<div class="sheet"><div class="grab"></div>
  <div style="font-size:19px;font-weight:800">Le flex, c’est la rigidité du shaft</div>
  <div class="note" style="margin-top:6px">La lettre est imprimée sur l’étiquette du shaft ou sur la bague sous le grip.</div>
  <div style="margin-top:14px;display:grid;grid-template-columns:44px 1fr;row-gap:10px;font-size:14.5px;align-items:center">
    {''.join(f'<div style="font-weight:800;font-size:17px;color:#1D4ED8">{a}</div><div>{b}</div>' for a,b in [('L','Ladies · swing très lent'),('A','Senior · swing lent'),('R','Regular · driver &lt; 95 mph'),('S','Stiff · driver 95–105 mph'),('X','Extra stiff · driver &gt; 105 mph')])}
  </div>
  <div class="cta sec" style="margin-top:20px">Je ne sais pas · mettre R (à confirmer)</div>
  <div class="note" style="margin-top:10px;text-align:center">Une lettre d’écart change peu les estimations.</div>
</div>""")

# 09 — wedges
WEDGES = [("46", 46), ("48", 48), ("50", 50), ("52", 52), ("54", 54), ("56", 56), ("58", 58), ("60", 60)]
page("09-wedges", topbar("Wedges", "back", '<span class="count">7/14</span>') + f"""
<div class="body">
  <div class="label">Marque et modèle</div>
  {model_filled('Titleist Vokey SM10', 'Wedges · 2024')}
  <div class="label">Lofts dans le sac</div>
  <div class="pills">{''.join(f'<div class="pill{" on" if c in ("54","58") else ""}{" gw" if c == "50" else ""}" style="height:48px"><div class="n" style="font-size:16px">{c}°</div></div>' for c,_ in WEDGES)}</div>
  <div class="hint">{ic('check-circle-outline',16,'#1D4ED8')} 50° : gap wedge déjà dans votre série de fers</div>
  <div class="hint">{ic('information-outline',16)} Rebond (bounce) : optionnel, sur chaque wedge ensuite</div>
  <div class="label">Shaft</div>
  <div class="seg"><div class="on" style="font-size:14px">Comme mes fers</div><div style="font-size:14px">Autre shaft</div></div>
  <div class="hint">{ic('check',16,'#1D4ED8')} N.S. Pro Modus3 Tour 105 · S</div>
</div>
<div class="footer"><div class="cta">{ic('check',22)} Ajouter 2 wedges au sac</div></div>""")

# 10 — driver
page("10-driver", topbar("Driver", "back", '<span class="count">9/14</span>') + f"""
<div class="body">
  <div class="label">Marque et modèle</div>
  {model_filled('Titleist TSR3', 'Driver · 2022')}
  <div class="label">Loft</div>
  <div class="seg"><div>8°</div><div>9°</div><div class="on">10°</div><div>11°</div></div>
  <div class="hint">{ic('information-outline',16)} Réglage de hosel : choisissez le loft affiché sur la bague</div>
  <div class="label">Shaft</div>
  <div class="field"><div class="input filled"><span>HZRDUS Black 4G 60</span></div><div class="scan ghost">{ic('camera-outline',24)}</div></div>
  <div class="label">Flex</div>
  <div class="seg"><div>L</div><div>A</div><div>R</div><div class="on">S</div><div>X</div><div class="help">{ic('help-circle-outline',16)} aide</div></div>
</div>
<div class="footer"><div class="cta">{ic('check',22)} Ajouter le driver</div></div>""")

# 11 — bag cards (current app style)
def bag_header(sub):
    return f"""<div class="top" style="background:rgba(255,255,255,.78);height:64px">
<div class="iconbtn">{ic('arrow-left',22)}</div>
<div style="flex:1"><div style="font-size:20px;font-weight:800;letter-spacing:-.4px">Mon sac</div><div style="font-size:12px;font-weight:600;color:#64748B;margin-top:1px">{sub}</div></div>
<div class="iconbtn">{ic('plus',24)}</div><div class="iconbtn">{ic('cog-outline',22)}</div></div>
<div style="display:flex;background:rgba(255,255,255,.78);border-bottom:1px solid rgba(15,23,42,.09)">
<div style="flex:1;text-align:center;padding:11px 0;font-weight:700;font-size:14px;position:relative">Clubs<div style="position:absolute;left:0;right:0;bottom:-1px;height:2.5px;background:#1D4ED8"></div></div>
<div style="flex:1;text-align:center;padding:11px 0;font-weight:700;font-size:14px;color:#64748B">Profil</div></div>"""

def card(img, name, model, loft, carry=None, speed=None, sel=False, measure=False):
    loft_bg = "#1D4ED8" if sel else "#EEF2F7"; loft_fg = "#fff" if sel else "#475569"
    m = f'<span style="color:#1D4ED8">{carry} m</span>' if carry else '<span style="color:#94A3B8">—</span>'
    sp = f'{speed} mph' if speed else ''
    ruler = f'<span style="position:absolute;left:12px;top:12px">{ic("ruler",14,"#C2410C")}</span>' if measure else ""
    return f"""<div style="position:relative;height:148px;border-radius:20px;border:1.5px solid {'#1D4ED8' if sel else 'rgba(15,23,42,.08)'};background:{'#EBF2FF' if sel else 'rgba(255,255,255,.88)'};padding:12px 13px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 6px 12px rgba(15,23,42,.06)">
<div style="display:flex;justify-content:space-between;align-items:flex-start"><img src="{VIS}{img}" style="width:62px;height:56px;object-fit:contain"><span style="background:{loft_bg};color:{loft_fg};font-size:11.5px;font-weight:800;padding:4px 9px;border-radius:999px">{loft}</span></div>
<div><div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px"><span style="font-size:15px;font-weight:800;letter-spacing:-.2px">{name}</span><span style="font-size:14px;font-weight:800">{m}</span></div>
<div style="font-size:11.5px;color:#64748B;margin-top:3px;display:flex;justify-content:space-between"><span>{model}</span><span>{sp}</span></div></div></div>"""

CARDS = [
 ("club-driver.png","Driver","Titleist TSR3","10°",228,104),
 ("club-wood.png","Bois 3","TaylorMade Qi10","15°",205,99),
 ("club-wood.png","Bois 5","TaylorMade Qi10","18°",None,None),
 ("club-iron.png","Fer 5","Mizuno Pro 245","24°",172,89),
 ("club-iron.png","Fer 6","Mizuno Pro 245","27°",163,87),
 ("club-iron.png","Fer 7","Mizuno Pro 245","30°",151,84),
 ("club-iron.png","Fer 8","Mizuno Pro 245","34°",140,82),
 ("club-iron.png","Fer 9","Mizuno Pro 245","39°",128,80),
 ("club-wedge.png","Pitching","Mizuno Pro 245","44°",115,78),
 ("club-wedge.png","Gap wedge","Mizuno Pro 245","50°",None,None),
 ("club-wedge.png","Wedge 54°","Vokey SM10","54°",90,74),
 ("club-wedge.png","Wedge 58°","Vokey SM10","58°",None,None),
 ("club-putter.png","Putter","Scotty Cameron","3°",None,None),
]
page("11-sac-cartes", bag_header("13 / 14 clubs") + f"""
<div style="padding:14px 14px 0;display:grid;grid-template-columns:1fr 1fr;gap:11px">
{''.join(card(*c, sel=(c[1]=='Fer 7'), measure=(c[1] in ('Driver','Fer 7'))) for c in CARDS[:8])}
</div>
<div style="position:absolute;left:0;right:0;bottom:0;height:60px;background:linear-gradient(to top,#EDF1F4,rgba(237,241,244,0))"></div>""")

# 12 — club detail
def spec(k, v, extra=""):
    return f'<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid rgba(15,23,42,.07)"><span style="font-size:14px;color:#64748B">{k}</span><span style="font-size:14.5px;font-weight:700;display:flex;align-items:center;gap:6px">{v}{extra}</span></div>'

def metric(label, val, unit, prov):
    pc = {"Mesuré":("#DBEAFE","#1D4ED8"),"Estimé":("#FFF1EB","#C2410C"),"Indicatif":("#F1F5F9","#64748B")}[prov]
    return f'<div style="background:#fff;border-radius:14px;padding:11px 12px;border:1px solid rgba(15,23,42,.06)"><div style="font-size:12px;color:#64748B">{label}</div><div style="display:flex;align-items:baseline;gap:3px;margin-top:4px"><span style="font-size:22px;font-weight:800">{val}</span><span style="font-size:12px;color:#64748B">{unit}</span></div><span style="display:inline-block;margin-top:6px;font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:{pc[0]};color:{pc[1]}">{prov}</span></div>'

page("12-club-detail", f"""<div class="top" style="background:rgba(255,255,255,.78)"><div class="iconbtn">{ic('arrow-left',22)}</div><h1>Fer 7</h1><div style="font-size:13px;font-weight:700;color:#1D4ED8;background:#DBEAFE;padding:6px 12px;border-radius:999px;display:flex;gap:5px;align-items:center">{ic('pencil-outline',15)} Modifier</div></div>
<div class="body" style="padding-top:12px">
  <div class="card" style="display:flex;gap:14px;align-items:center">
    <img src="{VIS}club-iron.png" style="width:78px;height:70px;object-fit:contain">
    <div style="flex:1"><div style="font-size:20px;font-weight:800">Fer 7 · 30°</div><div style="font-size:13.5px;color:#64748B;margin-top:3px">Mizuno Pro 245 · 2024</div><div style="font-size:13px;color:#64748B;margin-top:2px">Acier · Stiff (S)</div></div>
  </div>
  <div class="label">Spécifications</div>
  <div class="card" style="padding:2px 14px">
    {spec('Shaft','N.S. Pro Modus3 Tour 105')}
    {spec('Loft · Lie','30° · 62,5°')}
    {spec('Longueur','37,0″', '<span style="font-size:11px;font-weight:700;color:#C2410C;background:#FFF1EB;padding:3px 8px;border-radius:999px">catalogue · à mesurer</span>')}
    {spec('Capteur','Embase n°7', '<span style="color:#22C55E">●</span>')}
  </div>
  <div style="display:flex;align-items:center;margin:18px 0 8px"><div class="label" style="margin:0;flex:1">Moyennes · 24 coups</div><span style="font-size:12.5px;font-weight:600;color:#1D4ED8">30 derniers jours {ic('chevron-down',16)}</span></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">
    {metric('Vitesse de tête','84','mph','Mesuré')}
    {metric('Tempo','3,1:1','','Mesuré')}
    {metric('Portée','151','m','Indicatif')}
    {metric('Dispersion','±7,5','m','Estimé')}
  </div>
  <div style="text-align:center;margin-top:16px;font-size:13.5px;font-weight:600;color:#1D4ED8">Voir les coups de ce club {ic('chevron-right',16)}</div>
</div>""")
print("ok")
