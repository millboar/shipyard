#!/usr/bin/env python3
"""Build the battle viewer's ship and small craft tokens from Riley's render sheets.

Usage: python3 tools/tokens/make_tokens.py "<path to FINAL BCRA>" tokens/

Ships: the dorsal panel of each class sheet (bottom left), cropped, turned bow-up,
saved as a greyscale image with transparency (WebP), about 3.5 pixels per mm of
model length. The viewer tints them per side at run time.
Small craft: the role discs of Silhouettes.png and the dorsal row of Gunships.png.
Writes tokens/manifest.json: { ships: {slug: {pack, file, mm, w, h}}, craft: {pack: {role: file}} }.
"""
import json, os, re, sys
import cv2
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
PXMM = 3.5

# pack id -> (sheet folder, layout); layout 'A': 2600 px sheet, dorsal bottom left, bow down;
# 'S': Solarian 3600 px sheet, dorsal bottom left, bow up
PACKS = {
    'kestrel-free-systems': ('Kestrel Free Systems/Renders/Fleet/Sheets', 'A'),
    'meridian-directorate': ('Meridian Directorate/Renders/Fleet/Sheets', 'A'),
    'peacekeepers': ('Peacekeepers/Peacekeepers-Square/Fleet/Sheets', 'A'),
    'solarian-remnant': ('Solarian Remnant/Solarian-Renders/Fleet/Sheets', 'S'),
    'thalassan-communion': ('Thalassan Communion/Thalassan Communion Gallery/Renders/Sheets', 'A'),
    'vantage-consortium': ('Vantage Coalition/Renders/Fleet/Sheets', 'A'),
    'veyr-ascendancy': ('Veyr Ascendancy/Veyr Ascendancy/Fleet/Sheets', 'A'),
}
CRAFT = {
    'kestrel-free-systems': 'Kestrel Free Systems/Renders/SmallCraft',
    'meridian-directorate': 'Meridian Directorate/Renders/SmallCraft',
    'peacekeepers': 'Peacekeepers/Peacekeepers-Square/SmallCraft',
    'solarian-remnant': 'Solarian Remnant/Solarian-Renders/Small Craft',
    'thalassan-communion': 'Thalassan Communion/Phareth/Renders/SmallCraft',
    'vantage-consortium': 'Vantage Coalition/Renders/SmallCraft',
    'veyr-ascendancy': 'Veyr Ascendancy/Veyr Ascendancy/Small Craft',
}
# fraction of the sheet that holds the dorsal view, below its label: x0, y0, x1, y1
REGION = {'A': (0.0, 0.565, 0.32, 0.995), 'S': (0.0, 0.545, 0.19, 0.935)}
ROLES = ['interceptor', 'fighter', 'fighter-bomber', 'bomber', 'torpedo', 'assault', 'recon', 'ew', 'decoy', 'swarm',
         'shuttle', 'sweeper', 'minelayer']
GUNSHIPS = ['gunship-light', 'gunship', 'gunship-heavy', 'gunship-interdictor', 'gunship-missile', 'gunship-pd']


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def load(path):
    im = cv2.imread(path, cv2.IMREAD_COLOR)
    if im is None:
        raise SystemExit('cannot read ' + path)
    return im


def cutout(bgr, thresh=10):
    """Grey + alpha for a model on a black background: holes inside the hull are filled."""
    grey = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    m = (grey > thresh).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    # keep the big parts only (labels and stray specks go)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return None
    big = st[1:, cv2.CC_STAT_AREA].max()
    keep = np.zeros(n, bool)
    keep[1:] = st[1:, cv2.CC_STAT_AREA] >= big * 0.02
    m = keep[lab].astype(np.uint8)
    # fill holes: flood the background from the border
    ff = np.pad(m, 1, constant_values=0) * 255
    mask = np.zeros((ff.shape[0] + 2, ff.shape[1] + 2), np.uint8)
    cv2.floodFill(ff, mask, (0, 0), 128)
    m = (ff[1:-1, 1:-1] != 128).astype(np.uint8)
    ys, xs = np.nonzero(m)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    pad = 4
    y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
    y1, x1 = min(m.shape[0], y1 + pad), min(m.shape[1], x1 + pad)
    a = cv2.GaussianBlur((m * 255).astype(np.uint8), (3, 3), 0)
    return grey[y0:y1, x0:x1], a[y0:y1, x0:x1], (y1 - y0 - 2 * pad)


def save(grey, alpha, path, target_h):
    h, w = grey.shape
    s = target_h / h
    size = (max(1, round(w * s)), max(1, round(h * s)))
    g = cv2.resize(grey, size, interpolation=cv2.INTER_AREA)
    a = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)
    rgba = cv2.merge([g, g, g, a])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    cv2.imwrite(path, rgba, [cv2.IMWRITE_WEBP_QUALITY, 88])
    return size


def mass_by_name():
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'official')
    out = {}
    for f in os.listdir(here):
        if f.endswith('.json'):
            for d in json.load(open(os.path.join(here, f)))['designs']:
                out[slug(d['name'])] = d['mass']
    return out


def length_mm(mass):   # the 125% size standard: 31.25 x (mass / 8) ^ 0.495, to 0.5 mm
    return round(31.25 * (mass / 8) ** 0.495 * 2) / 2


def ships(manifest):
    masses = mass_by_name()
    for pack, (folder, lay) in PACKS.items():
        d = os.path.join(SRC, folder)
        for f in sorted(os.listdir(d)):
            if not f.lower().endswith('.png'):
                continue
            stem = f[:-4]
            if stem.startswith('Thalassan Communion - '):
                name, mm = stem[len('Thalassan Communion - '):], None
            else:
                parts = [p.strip() for p in re.sub(r'^\d+\s+', '', stem).split(' - ')]
                name = parts[0]
                mm = float(parts[2][:-2]) if len(parts) > 2 and parts[2].endswith('mm') else None
            im = load(os.path.join(d, f))
            H, W = im.shape[:2]
            x0, y0, x1, y1 = REGION[lay]
            crop = im[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)]
            got = cutout(crop)
            if not got:
                print('NO SHIP', pack, f)
                continue
            grey, alpha, _ = got
            if lay in ('A', 'S'):   # bow down on these sheets (Solarian too, Riley 14 December 2026): turn bow up
                grey, alpha = cv2.rotate(grey, cv2.ROTATE_180), cv2.rotate(alpha, cv2.ROTATE_180)
            h, w = grey.shape
            length = mm or (length_mm(masses[slug(name)]) if slug(name) in masses else None)
            target = round((length or 60) * PXMM)
            rel = f'{pack}/{slug(name)}.webp'
            size = save(grey, alpha, os.path.join(OUT, rel), target)
            manifest['ships'][slug(name)] = {'pack': pack, 'file': rel, 'mm': length, 'w': size[0], 'h': size[1],
                                             'aspect': round(w / h, 4)}
            print(pack, name, length, size)


def discs(img, min_r, max_r):
    """Round bases on a black sheet: (x, y, r) of each, sorted in reading order."""
    grey = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    m = (grey > 25).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
    out = []
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if min_r * 2 <= w <= max_r * 2 and 0.85 < w / h < 1.15 and a > 0.6 * np.pi * (w / 2) ** 2:
            out.append((x + w / 2, y + h / 2, (w + h) / 4))
    out.sort(key=lambda c: c[1])
    rows, cur = [], []
    for c in out:
        if cur and abs(c[1] - cur[0][1]) > c[2]:
            rows.append(sorted(cur)); cur = []
        cur.append(c)
    if cur:
        rows.append(sorted(cur))
    return [c for r in rows for c in r]


def disc_token(img, c, path, size=128):
    x, y, r = c
    r = r + 2
    crop = img[int(y - r):int(y + r), int(x - r):int(x + r)]
    grey = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    a = np.zeros_like(grey)
    cv2.circle(a, (crop.shape[1] // 2, crop.shape[0] // 2), int(r - 2), 255, -1, cv2.LINE_AA)
    grey, a = cv2.rotate(grey, cv2.ROTATE_180), cv2.rotate(a, cv2.ROTATE_180)   # bows down on the sheets
    return save(grey, a, path, size)


def craft(manifest):
    for pack, folder in CRAFT.items():
        d = os.path.join(SRC, folder)
        files = os.listdir(d)
        sil = next(f for f in files if f.endswith('Silhouettes.png'))
        gun = next(f for f in files if f.endswith('Gunships.png'))
        res = {}
        im = load(os.path.join(d, sil))
        H = im.shape[0]
        cs = discs(im, H * 0.05, H * 0.12)
        if len(cs) != len(ROLES):
            print('CRAFT COUNT', pack, len(cs), [tuple(int(v) for v in c) for c in cs])
        for role, c in zip(ROLES, cs):
            rel = f'{pack}/craft-{role}.webp'
            disc_token(im, c, os.path.join(OUT, rel))
            res[role] = rel
        im = load(os.path.join(d, gun))
        H = im.shape[0]
        cs = [c for c in discs(im, H * 0.04, H * 0.10) if c[1] > H * 0.75]   # the dorsal row at the foot
        if len(cs) != len(GUNSHIPS):
            print('GUNSHIP COUNT', pack, len(cs))
        for role, c in zip(GUNSHIPS, cs):
            rel = f'{pack}/craft-{role}.webp'
            disc_token(im, c, os.path.join(OUT, rel))
            res[role] = rel
        manifest['craft'][pack] = res
        print(pack, 'craft', len(res))


if __name__ == '__main__':
    manifest = {'pxmm': PXMM, 'ships': {}, 'craft': {}}
    ships(manifest)
    craft(manifest)
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=0, sort_keys=True)
    print('ships', len(manifest['ships']), 'craft packs', len(manifest['craft']))
