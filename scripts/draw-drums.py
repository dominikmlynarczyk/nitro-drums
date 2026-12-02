"""Generates the cartoon drum parts in src/assets/drums. Run: python3 scripts/draw-drums.py

Every part shares a 64x64 canvas, so the parts of one instrument line up when stacked.
Sticks are drawn from the canvas center outward, so rotating the image swings the stick
around its butt. Only plain shapes are used, so Xcode's asset catalog keeps them as vectors.
"""
import math
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'drums')
INK = '#16161f'
HEAD = '#fff1dc'
METAL = '#dfe3ee'
GOLD = '#f7c948'
GOLD_DARK = '#c98f14'
WOOD = '#f4cf8e'
WHITE = '#ffffff'
VOICE = {
    'kick': '#ff4d5a', 'snare': '#ff9534', 'clap': '#ffd23f', 'hat': '#5ee08f',
    'open': '#2fd3c9', 'tom': '#4d9de0', 'rim': '#a070f0', 'bell': '#f15bb5',
}


def svg(body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">{body}</svg>\n'


def stroke(width=3, color=INK):
    return f'stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"'


def line(x1, y1, x2, y2, width=3, color=INK, opacity=None):
    o = f' stroke-opacity="{opacity}"' if opacity else ''
    return f'<path d="M{x1:.2f} {y1:.2f} L{x2:.2f} {y2:.2f}" fill="none" {stroke(width, color)}{o}/>'


def ellipse_y(cy, rx, ry, x, cx=32):
    """Lower edge of an ellipse at x, for rods that follow the drum's curve."""
    return cy + ry * math.sqrt(max(0, 1 - ((x - cx) / rx) ** 2))


def shell(color, top, bottom, rx, ry, rods, legs=False):
    """A drum seen from slightly above: body, tension rods, lower hoop and the head."""
    left, right = 32 - rx, 32 + rx
    parts = []
    if legs:
        parts.append(line(left + 4, bottom + ry - 2, left - 1, 61, 3.5))
        parts.append(line(right - 4, bottom + ry - 2, right + 1, 61, 3.5))
    parts.append(f'<path d="M{left} {top} L{left} {bottom} A{rx} {ry} 0 0 0 {right} {bottom} L{right} {top} Z" fill="{color}" {stroke(3)}/>')
    for x in rods:
        parts.append(line(x, ellipse_y(top, rx, ry, x) + 2, x, ellipse_y(bottom, rx, ry, x) - 1, 2.4, METAL))
    parts.append(f'<path d="M{left} {bottom - 3} A{rx} {ry} 0 0 0 {right} {bottom - 3}" fill="none" {stroke(2)}/>')
    parts.append(line(left + 3, top + ry * 0.6 + 2, left + 3, bottom - 4, 2.6, WHITE, 0.65))
    parts.append(f'<ellipse cx="32" cy="{top}" rx="{rx}" ry="{ry}" fill="{HEAD}" {stroke(3)}/>')
    parts.append(f'<ellipse cx="{32 - rx * 0.35:.1f}" cy="{top - ry * 0.25:.1f}" rx="{rx * 0.22:.1f}" ry="{ry * 0.3:.1f}" fill="{WHITE}"/>')
    return ''.join(parts)


def sparkle(cx, cy, r):
    """A four-point star."""
    pts = []
    for i in range(8):
        rr = r if i % 2 == 0 else r * 0.32
        a = math.radians(-90 + i * 45)
        pts.append(f'{cx + rr * math.cos(a):.2f},{cy + rr * math.sin(a):.2f}')
    return f'<polygon points="{" ".join(pts)}" fill="{WHITE}" {stroke(1.2)}/>'


def bolt(cx, cy, k):
    """A chunky rock lightning bolt, scaled by k around (cx, cy)."""
    raw = [(35, 13), (44, 13), (37, 25), (43, 25), (27, 49), (31, 32), (24, 32)]
    pts = ' '.join(f'{cx + (x - 32) * k:.2f},{cy + (y - 31) * k:.2f}' for x, y in raw)
    shine = line(cx + (35.8 - 32) * k, cy + (15.5 - 31) * k, cx + (31.5 - 32) * k, cy + (24 - 31) * k, 1.4, WHITE, 0.85)
    return f'<polygon points="{pts}" fill="#ffd23f" {stroke(2)}/>' + shine


def kick():
    shell_red = '#d4202e'
    parts = [line(17, 50, 8, 61, 3.5), line(47, 50, 56, 61, 3.5)]
    parts.append(f'<circle cx="32" cy="31" r="27" fill="{shell_red}" {stroke(3)}/>')
    parts.append(f'<path d="M11.2 18 A24.5 24.5 0 0 1 19 10.2" fill="none" {stroke(3, WHITE)} stroke-opacity="0.55"/>')
    parts.append(f'<circle cx="32" cy="31" r="21.5" fill="{METAL}" {stroke(2.5)}/>')
    for i in range(8):
        a = math.radians(22.5 + i * 45)
        parts.append(f'<circle cx="{32 + 24.3 * math.cos(a):.2f}" cy="{31 + 24.3 * math.sin(a):.2f}" r="2.3" fill="{METAL}" {stroke(1.5)}/>')
    parts.append(f'<circle cx="32" cy="31" r="18" fill="{HEAD}" {stroke(2)}/>')
    parts.append(f'<ellipse cx="24" cy="21.5" rx="4" ry="2.3" fill="{WHITE}"/>')
    parts.append(f'<circle cx="41.5" cy="41" r="3.3" fill="#2a1a1a" {stroke(1.4)}/>')
    parts.append(bolt(32, 31, 0.74))
    parts.append(sparkle(21.5, 37, 3.6))
    parts.append(sparkle(44.5, 30.5, 3))
    return svg(''.join(parts))


def snare():
    return svg(shell(VOICE['snare'], 30, 42, 22, 7, [15, 23.5, 32, 40.5, 49]))


def tom():
    return svg(shell(VOICE['tom'], 20, 44, 18, 6, [18, 25, 32, 39, 46], legs=True))


def rim():
    return svg(shell(VOICE['rim'], 36, 46, 22, 7, [15, 23.5, 32, 40.5, 49]))


def stick(length):
    """A drumstick hanging straight down from the canvas center, its butt at the center."""
    end = 32 + length
    return svg(
        line(32, 32, 32, end, 7.5)
        + line(32, 32, 32, end, 4.2, WOOD)
        + f'<ellipse cx="32" cy="{end:.1f}" rx="3.3" ry="3.9" fill="{WOOD}" {stroke(2)}/>'
        + line(30.6, 35, 30.6, end - 6, 1.2, WHITE, 0.7)
    )


SKIN = '#ffd08a'
SKIN_LINE = '#c98a3d'
SLEEVE = '#3b4a6b'


def hand(mirror):
    """One hand seen from the thumb side, palm facing the other hand, fingers up.

    The right hand is drawn; the left one mirrors it. Pieces are round-capped strokes:
    all ink outlines first, then all fills, so they merge into one outlined silhouette.
    """
    def x(v):
        return 64 - v if mirror else v

    skin = [
        (45.5, 56, 44.5, 44, 10),
        (44, 41, 41.2, 17, 12.5),
        (39.6, 30, 37.6, 14.5, 5.2),
        (40, 41, 33.5, 31, 6),
    ]
    sleeve = (46, 66, 45.8, 55, 15)
    ink = line(x(sleeve[0]), sleeve[1], x(sleeve[2]), sleeve[3], sleeve[4] + 3.2)
    ink += ''.join(line(x(a), b, x(c), d, w + 3.2) for a, b, c, d, w in skin)
    fill = ''.join(line(x(a), b, x(c), d, w, SKIN) for a, b, c, d, w in skin)
    fill += line(x(sleeve[0]), sleeve[1], x(sleeve[2]), sleeve[3], sleeve[4], SLEEVE)
    fill += line(x(39.5), 55.2, x(52), 55.2, 2, INK)
    details = (
        line(x(46.6), 19.5, x(44.6), 20.2, 1.5, SKIN_LINE)
        + line(x(47), 25, x(44.8), 25.6, 1.5, SKIN_LINE)
        + line(x(46.8), 30.5, x(44.6), 31, 1.5, SKIN_LINE)
        + line(x(40.2), 32, x(42), 21, 1.3, SKIN_LINE)
        + line(x(37.2), 36.6, x(38.6), 34.8, 1.3, SKIN_LINE)
        + line(x(42.6), 16, x(42.2), 21, 1.4, WHITE, 0.75)
    )
    return svg(ink + fill + details)


def crossed_sticks():
    def one(x1, y1, x2, y2):
        return (line(x1, y1, x2, y2, 7.5) + line(x1, y1, x2, y2, 4.2, WOOD)
                + f'<ellipse cx="{x2}" cy="{y2}" rx="3.6" ry="3.6" fill="{WOOD}" {stroke(2)}/>')
    return svg(one(12, 57, 50, 9) + one(52, 57, 14, 9))


def clap_lines():
    return svg(line(32, 2.5, 32, 8.5, 3, WHITE) + line(23, 5, 25.8, 10, 3, WHITE) + line(41, 5, 38.2, 10, 3, WHITE))


def cymbal(y, bell_up):
    """Side view of a cymbal: a thin lens with a bell on one side."""
    bell_y = y - 3 if bell_up else y + 3
    lift = -6 if bell_up else 6
    return (
        f'<ellipse cx="32" cy="{bell_y}" rx="5.5" ry="3" fill="{GOLD}" {stroke(2)}/>'
        + f'<path d="M5 {y} Q32 {y + lift} 59 {y} Q32 {y - lift * 0.55} 5 {y} Z" fill="{GOLD}" {stroke(2.5)}/>'
        + f'<path d="M12 {y + (-1.6 if bell_up else 0.2)} Q20 {y + lift * 0.42} 27 {y + lift * 0.52}" fill="none" {stroke(1.6, WHITE)} stroke-opacity="0.85"/>'
        + line(40, y + lift * 0.3 + 0.6, 52, y + lift * 0.12 + 0.6, 1.4, GOLD_DARK)
    )


def hat_stand(color):
    return svg(
        line(32, 50, 18, 61, 3.2) + line(32, 50, 46, 61, 3.2) + line(32, 50, 32, 61, 3.2)
        + line(32, 33, 32, 52, 5) + line(32, 33, 32, 52, 2, METAL)
        + f'<rect x="28.5" y="46" width="7" height="4.5" rx="1.5" fill="{color}" {stroke(1.6)}/>'
        + cymbal(32.5, bell_up=False)
    )


def hat_top(color):
    return svg(
        line(32, 9, 32, 27, 4.2) + line(32, 9, 32, 27, 1.6, METAL)
        + cymbal(28, bell_up=True)
        + f'<rect x="28.5" y="14" width="7" height="4.5" rx="1.5" fill="{color}" {stroke(1.6)}/>'
    )


def bell():
    """A cowbell: tall tapered body, open mouth at the bottom, bolted clamp on top."""
    c = VOICE['bell']
    return svg(
        f'<rect x="24" y="7" width="16" height="7" rx="2" fill="{METAL}" {stroke(2.5)}/>'
        + f'<circle cx="32" cy="10.5" r="1.5" fill="{INK}"/>'
        + f'<path d="M21 13 L43 13 Q45 13 45.5 15 L51 49 Q32 55 13 49 L18.5 15 Q19 13 21 13 Z" fill="{c}" {stroke(3)}/>'
        + line(22.5, 19, 18.5, 44, 3, WHITE, 0.6)
        + line(36.5, 17, 40.5, 46, 2.2, '#b8327f')
        + line(19, 24, 45, 24, 2)
        + f'<ellipse cx="32" cy="49.5" rx="19" ry="4.4" fill="#2a1530" {stroke(2.5)}/>'
    )


def cymbal_stand(color):
    """A straight cymbal stand. The cymbal is a separate part, so it can swing on top."""
    return svg(
        line(32, 50, 18, 61, 3.2) + line(32, 50, 46, 61, 3.2) + line(32, 50, 32, 61, 3.2)
        + line(32, 20, 32, 52, 5) + line(32, 20, 32, 52, 2, METAL)
        + f'<rect x="28.5" y="44" width="7" height="4.5" rx="1.5" fill="{color}" {stroke(1.6)}/>'
    )


def wide_cymbal(half, tilt, bell_rx, bell_ry, fill, dark, extra=''):
    """A single cymbal centered on the canvas, seen from slightly above: edge, bow, a groove
    ring, the bell, and a highlight."""
    return svg(
        f'<ellipse cx="32" cy="34" rx="{half}" ry="{tilt}" fill="{dark}" {stroke(2.5)}/>'
        + f'<ellipse cx="32" cy="32" rx="{half}" ry="{tilt}" fill="{fill}" {stroke(2.5)}/>'
        + f'<ellipse cx="32" cy="32" rx="{half * 0.62:.1f}" ry="{tilt * 0.62:.1f}" fill="none" stroke="{dark}" stroke-width="1.3"/>'
        + f'<ellipse cx="32" cy="{32 - bell_ry * 0.35:.1f}" rx="{bell_rx}" ry="{bell_ry}" fill="{fill}" {stroke(2.2)}/>'
        + f'<ellipse cx="{32 - bell_rx * 0.3:.1f}" cy="{32 - bell_ry * 0.75:.1f}" rx="{bell_rx * 0.35:.1f}" ry="{bell_ry * 0.32:.1f}" fill="{WHITE}" fill-opacity="0.85"/>'
        + f'<path d="M{32 - half + 5} {32 - tilt * 0.25:.1f} Q{32 - half * 0.6:.1f} {32 - tilt * 0.85:.1f} {32 - half * 0.25:.1f} {32 - tilt * 0.92:.1f}" fill="none" {stroke(1.8, WHITE)} stroke-opacity="0.9"/>'
        + extra
    )


def crash():
    """A big, bright crash cymbal with a couple of sparkles flying off it."""
    return wide_cymbal(28, 8, 5.5, 3.2, GOLD, GOLD_DARK, sparkle(7, 20, 3.6) + sparkle(57, 19, 3))


def ride():
    """A wide, flatter, darker ride cymbal with a big bell to ping."""
    return wide_cymbal(29, 7, 8, 4.5, '#e2ac47', '#a8731b')


def ring():
    """A comic impact ring, drawn white and tinted per pad by opacity."""
    rays = ''
    for i in range(12):
        a = math.radians(i * 30 + 15)
        r1, r2 = 24, 30 if i % 2 == 0 else 28
        rays += line(32 + r1 * math.cos(a), 32 + r1 * math.sin(a), 32 + r2 * math.cos(a), 32 + r2 * math.sin(a), 2.6, WHITE)
    return svg(rays)


FILES = {
    'kick.svg': kick(),
    'snare.svg': snare(),
    'tom.svg': tom(),
    'rim.svg': rim(),
    'stick.svg': stick(26),
    'stick-long.svg': stick(30),
    'hand-left.svg': hand(mirror=True),
    'hand-right.svg': hand(mirror=False),
    'sticks-crossed.svg': crossed_sticks(),
    'clap-lines.svg': clap_lines(),
    'hat-stand.svg': hat_stand(VOICE['hat']),
    'hat-top.svg': hat_top(VOICE['hat']),
    'open-stand.svg': hat_stand(VOICE['open']),
    'open-top.svg': hat_top(VOICE['open']),
    'bell.svg': bell(),
    'cymbal-stand.svg': cymbal_stand(VOICE['clap']),
    'ride-stand.svg': cymbal_stand(VOICE['rim']),
    'crash.svg': crash(),
    'ride.svg': ride(),
    'burst.svg': ring(),
}

os.makedirs(OUT, exist_ok=True)
for name, content in FILES.items():
    with open(os.path.join(OUT, name), 'w') as f:
        f.write(content)
print(f'wrote {len(FILES)} files to {os.path.normpath(OUT)}')
