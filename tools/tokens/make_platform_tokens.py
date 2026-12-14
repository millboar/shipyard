"""Top-down tokens for the four official defence platforms (there are no renders of them).

Drawn in greyscale on a transparent background like the ship tokens, so the Battle page can tint them per side.
The fore arc points up the image. Writes tokens/defence-platforms/<name>.webp and adds the entries to
tokens/manifest.json. Run from the repo root: python3 tools/tokens/make_platform_tokens.py
"""
import io, json, math, os
import cairocffi as cairo
from PIL import Image

OUT = 'tokens/defence-platforms'
SS = 4                      # drawn at 4x, then scaled down
PXMM = 3.5                  # the manifest's pixels per millimetre
# model sizes in millimetres (across the widest part); bases are 40, 60, 60 and 80 mm
SIZES = {'sentinel': 30, 'bulwark': 46, 'spire': 44, 'citadel': 72}

G = lambda v: (v, v, v)
BODY, PANEL, DARK, LIGHT, LINE = G(0.66), G(0.56), G(0.34), G(0.82), G(0.28)


def poly(c, pts):
    c.move_to(*pts[0])
    for p in pts[1:]:
        c.line_to(*p)
    c.close_path()


def ngon(cx, cy, r, n, rot=0.0):
    return [(cx + r * math.cos(rot + 2 * math.pi * k / n), cy + r * math.sin(rot + 2 * math.pi * k / n)) for k in range(n)]


def fill(c, col, line=LINE, w=1.2):
    c.set_source_rgb(*col); c.fill_preserve(); c.set_source_rgb(*line); c.set_line_width(w); c.stroke()


def disc(c, x, y, r, col, line=LINE, w=1.2):
    c.new_sub_path(); c.arc(x, y, r, 0, 2 * math.pi); fill(c, col, line, w)


def shade(c, x, y, r):
    # a soft light from the upper left over a round part
    g = cairo.RadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r)
    g.add_color_stop_rgba(0, 1, 1, 1, 0.22); g.add_color_stop_rgba(1, 0, 0, 0, 0.18)
    c.new_sub_path(); c.arc(x, y, r, 0, 2 * math.pi); c.set_source(g); c.fill()


def turret(c, x, y, r, barrels=2, up=True):
    for k in range(barrels):
        off = (k - (barrels - 1) / 2) * r * 0.55
        c.rectangle(x + off - r * 0.12, y - r * 1.9 if up else y, r * 0.24, r * 1.9); fill(c, DARK, LINE, 0.8)
    disc(c, x, y, r, LIGHT); shade(c, x, y, r); disc(c, x, y, r * 0.35, PANEL, LINE, 0.8)


def cells(c, x, y, cols, rows, s):
    for i in range(cols):
        for j in range(rows):
            c.rectangle(x + i * s, y + j * s, s * 0.8, s * 0.8); fill(c, DARK, LINE, 0.5)


def sentinel(c, S):
    cx = cy = S / 2; r = S * 0.30
    for a in range(4):   # four sensor arms
        ang = math.pi / 4 + a * math.pi / 2
        c.save(); c.translate(cx, cy); c.rotate(ang)
        c.rectangle(r * 0.6, -S * 0.035, S * 0.40 - r * 0.6, S * 0.07); fill(c, PANEL)
        c.rectangle(S * 0.36, -S * 0.07, S * 0.08, S * 0.14); fill(c, LIGHT)
        c.restore()
    poly(c, ngon(cx, cy, r, 6, math.pi / 6)); fill(c, BODY, LINE, 1.6)
    poly(c, ngon(cx, cy, r * 0.7, 6, math.pi / 6)); fill(c, PANEL)
    # the sensor dish, facing fore
    disc(c, cx, cy - r * 0.15, r * 0.42, LIGHT); shade(c, cx, cy - r * 0.15, r * 0.42)
    disc(c, cx, cy - r * 0.15, r * 0.1, DARK)
    turret(c, cx, cy + r * 0.55, r * 0.18, 1)


def bulwark(c, S):
    cx = cy = S / 2; r = S * 0.44
    poly(c, ngon(cx, cy, r, 8, math.pi / 8)); fill(c, BODY, LINE, 2)
    poly(c, ngon(cx, cy, r * 0.82, 8, math.pi / 8)); fill(c, PANEL)
    for k in range(8):   # armour plates around the rim
        a0 = math.pi / 8 + 2 * math.pi * k / 8
        p = ngon(cx, cy, r, 8, math.pi / 8)
        q = ngon(cx, cy, r * 0.82, 8, math.pi / 8)
        poly(c, [p[k], p[(k + 1) % 8], q[(k + 1) % 8], q[k]]); fill(c, BODY if k % 2 else LIGHT, LINE, 1)
    poly(c, ngon(cx, cy, r * 0.42, 8, math.pi / 8)); fill(c, BODY, LINE, 1.4)
    disc(c, cx, cy, r * 0.22, LIGHT); shade(c, cx, cy, r * 0.22)
    # the mass driver battery (fore and port) and point defence
    turret(c, cx - r * 0.38, cy - r * 0.45, r * 0.16, 2)
    turret(c, cx + r * 0.38, cy - r * 0.45, r * 0.16, 2)
    c.save(); c.translate(cx - r * 0.55, cy + r * 0.1); c.rotate(-math.pi / 2); turret(c, 0, 0, r * 0.14, 2); c.restore()
    for (dx, dy) in [(0.5, 0.45), (-0.2, 0.6), (0.62, 0.05)]:
        disc(c, cx + r * dx, cy + r * dy, r * 0.07, LIGHT, LINE, 0.8)


def spire(c, S):
    cx = cy = S / 2; r = S * 0.44
    for a in range(3):   # three launch arms
        ang = -math.pi / 2 + a * 2 * math.pi / 3
        c.save(); c.translate(cx, cy); c.rotate(ang)
        poly(c, [(r * 0.2, -r * 0.2), (r * 0.98, -r * 0.27), (r * 1.0, r * 0.27), (r * 0.2, r * 0.2)]); fill(c, BODY, LINE, 1.6)
        cells(c, r * 0.42, -r * 0.16, 4, 3, r * 0.11)
        c.rectangle(r * 0.9, -r * 0.3, r * 0.1, r * 0.6); fill(c, LIGHT)
        c.restore()
    poly(c, ngon(cx, cy, r * 0.36, 12)); fill(c, PANEL, LINE, 1.6)
    disc(c, cx, cy, r * 0.24, LIGHT); shade(c, cx, cy, r * 0.24)
    disc(c, cx, cy, r * 0.09, DARK)
    for a in range(3):
        ang = math.pi / 6 + a * 2 * math.pi / 3
        disc(c, cx + r * 0.3 * math.cos(ang), cy + r * 0.3 * math.sin(ang), r * 0.06, LIGHT, LINE, 0.8)


def citadel(c, S):
    cx = cy = S / 2; R = S * 0.46
    # outer ring
    c.new_sub_path(); c.arc(cx, cy, R * 0.9, 0, 2 * math.pi); c.new_sub_path(); c.arc_negative(cx, cy, R * 0.72, 2 * math.pi, 0)
    c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); fill(c, BODY, LINE, 2); c.set_fill_rule(cairo.FILL_RULE_WINDING)
    for k in range(24):   # ring panels
        a = 2 * math.pi * k / 24
        c.move_to(cx + R * 0.72 * math.cos(a), cy + R * 0.72 * math.sin(a)); c.line_to(cx + R * 0.9 * math.cos(a), cy + R * 0.9 * math.sin(a))
        c.set_source_rgb(*LINE); c.set_line_width(0.8); c.stroke()
    for k in range(4):   # spokes
        c.save(); c.translate(cx, cy); c.rotate(math.pi / 4 + k * math.pi / 2)
        c.rectangle(R * 0.3, -R * 0.06, R * 0.44, R * 0.12); fill(c, PANEL); c.restore()
    for k in range(8):   # bastions on the ring
        a = -math.pi / 2 + 2 * math.pi * k / 8
        x, y = cx + R * 0.81 * math.cos(a), cy + R * 0.81 * math.sin(a)
        poly(c, ngon(x, y, R * 0.14, 6, a)); fill(c, LIGHT, LINE, 1.4)
        c.save(); c.translate(x, y); c.rotate(a + math.pi / 2); turret(c, 0, 0, R * 0.06, 2); c.restore()
    # docking bays
    for k in range(4):
        a = 2 * math.pi * k / 4
        c.save(); c.translate(cx + R * 0.52 * math.cos(a), cy + R * 0.52 * math.sin(a)); c.rotate(a)
        c.rectangle(-R * 0.07, -R * 0.1, R * 0.14, R * 0.2); fill(c, DARK); c.restore()
    poly(c, ngon(cx, cy, R * 0.34, 8, math.pi / 8)); fill(c, BODY, LINE, 1.8)
    poly(c, ngon(cx, cy, R * 0.24, 8, math.pi / 8)); fill(c, PANEL)
    disc(c, cx, cy, R * 0.14, LIGHT); shade(c, cx, cy, R * 0.14)
    turret(c, cx, cy - R * 0.25, R * 0.07, 2)


def render(name, mm):
    px = round(mm * PXMM); S = px * SS
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(surf)
    c.set_line_join(cairo.LINE_JOIN_ROUND)
    globals()[name](c, S)
    buf = io.BytesIO(); surf.write_to_png(buf); buf.seek(0)
    im = Image.open(buf).convert('RGBA').resize((px, px), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    im.save(f'{OUT}/{name}.webp', 'WEBP', quality=90, method=6)
    return {'aspect': 1.0, 'file': f'defence-platforms/{name}.webp', 'h': px, 'mm': float(mm), 'pack': 'defence-platforms', 'w': px}


if __name__ == '__main__':
    man = json.load(open('tokens/manifest.json'))
    for n, mm in SIZES.items():
        man['ships'][n] = render(n, mm)
    json.dump(man, open('tokens/manifest.json', 'w'), indent=0, sort_keys=True)
    print('wrote', ', '.join(SIZES))
