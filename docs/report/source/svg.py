"""Tiny SVG diagram helper: boxes with 1-3 text lines and orthogonal arrows."""
import html
HEAD = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" font-family="Helvetica, Arial, sans-serif" font-size="14" fill="#17140f">
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#48423a"/></marker></defs>
<rect width="{w}" height="{h}" fill="#fff"/>'''
STY = {'n': 'fill="#f2ede4" stroke="#48423a"', 'h': 'fill="#fbefeb" stroke="#c8341b"', 'g': 'fill="#eaf3ec" stroke="#2f7d45"', 'r': 'fill="#fdecea" stroke="#b3261e"', 'y': 'fill="#fdf6e3" stroke="#b07d00"'}
class Svg:
    def __init__(s, w, h): s.w, s.h, s.out = w, h, []
    def box(s, x, y, w, h, lines, kind='n', db=False):
        r = 14 if db else 8
        s.out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" {STY[kind]} stroke-width="1.6"/>')
        n = len(lines); cy = y + h / 2 - (n - 1) * 9
        for i, t in enumerate(lines):
            wt = ' font-weight="700"' if i == 0 else ' font-size="12" fill="#48423a"'
            s.out.append(f'<text x="{x + w / 2}" y="{cy + i * 18 + 5}" text-anchor="middle"{wt}>{html.escape(t)}</text>')
    def arrow(s, pts, label=None, at=None, dash=False):
        d = 'M' + 'L'.join(f'{x} {y}' for x, y in pts)
        s.out.append(f'<path d="{d}" fill="none" stroke="#48423a" stroke-width="1.6" marker-end="url(#a)"{" stroke-dasharray=\"5 4\"" if dash else ""}/>')
        if label:
            x, y, anchor = at
            s.out.append(f'<text x="{x}" y="{y}" font-size="12" fill="#6b6458" text-anchor="{anchor}">{html.escape(label)}</text>')
    def text(s, x, y, t, color='#c8341b', size=13, bold=True):
        s.out.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}"{" font-weight=\"700\"" if bold else ""}>{html.escape(t)}</text>')
    def save(s, path): open(path, 'w').write(HEAD.format(w=s.w, h=s.h) + '\n'.join(s.out) + '</svg>')
