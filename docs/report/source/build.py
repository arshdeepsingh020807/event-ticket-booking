"""
Builds a print-ready HTML document from a source file with placeholders, then the PDF is rendered by Chromium.

Placeholders:
  {{code PATH :: REGEX}}           code block taken from PATH, starting at the line matching REGEX, through the
                                   matching closing brace (or end of statement)
  {{code PATH :: REGEX :: N}}      as above but exactly N lines
  {{img FILE | caption}}           figure from the images folder
"""
import html, pathlib, re, sys

REPO = pathlib.Path.home() / 'Desktop/event-ticket-booking'


def _block_end(text: str, start: int) -> int:
    """Index just past the block that starts at `start` (brace matching, aware of strings and comments)."""
    stack, i, n, seen, in_str = [], start, len(text), False, None
    while i < n:
        c = text[i]
        if in_str:
            if c == '\\':
                i += 2
                continue
            if in_str == '`' and text.startswith('${', i):
                stack.append('`'); in_str = None; i += 2; continue
            if c == in_str:
                in_str = None
            i += 1
            continue
        if text.startswith('//', i) or (c == '#' and not stack and text[i - 1] in '\n '):
            i = text.find('\n', i)
            if i < 0:
                return n
            if seen and not stack:
                return i + 1
            continue
        if text.startswith('/*', i):
            i = text.index('*/', i) + 2
            continue
        if c in '\'"`':
            in_str = c
        elif c in '{([':
            stack.append(c); seen = True
        elif c in '})]':
            top = stack.pop() if stack else None
            if top == '`':
                in_str = '`'
            if seen and not stack and c == '}':
                j = text.find('\n', i)
                return (j + 1) if j >= 0 else n
        elif c == ';' and not stack and seen:
            return i + 1
        i += 1
    return n


def code(path: str, pattern: str, lines: int | None = None) -> str:
    text = (REPO / path).read_text()
    m = re.search(pattern, text, re.M)
    if not m:
        raise SystemExit(f'pattern not found in {path}: {pattern}')
    all_lines = text.split('\n')
    first = j = text.count('\n', 0, m.start())
    while j > 0 and re.match(r'\s*(/\*\*|\*|//|#)', all_lines[j - 1]):  # include the doc comment directly above
        j -= 1
    start = sum(len(l) + 1 for l in all_lines[:j])
    if lines:
        body = '\n'.join(all_lines[j: first + lines])
    else:
        body = text[start:_block_end(text, m.start())]
    body = body.strip('\n').rstrip()
    indent = min((len(l) - len(l.lstrip()) for l in body.split('\n') if l.strip()), default=0)
    body = '\n'.join(l[indent:] for l in body.split('\n'))
    return f'<figure class="code"><figcaption>{html.escape(path)}</figcaption><pre><code>{html.escape(body)}</code></pre></figure>'


def render(src: str, images: str) -> str:
    def repl_code(m):
        parts = [p.strip() for p in m.group(1).split('::')]
        return code(parts[0], parts[1], int(parts[2]) if len(parts) > 2 else None)

    def repl_img(m):
        file, _, caption = m.group(1).partition('|')
        return f'<figure class="img"><img src="{images}/{file.strip()}"><figcaption>{caption.strip()}</figcaption></figure>'

    src = re.sub(r'\{\{code (.+?)\}\}', repl_code, src)
    return re.sub(r'\{\{img (.+?)\}\}', repl_img, src)


if __name__ == '__main__':
    source, out, images = sys.argv[1], sys.argv[2], sys.argv[3]
    body = render(pathlib.Path(source).read_text(), images).replace('IMG/', images + '/')
    css = (pathlib.Path(__file__).parent / 'style.css').read_text()
    fonts = REPO / 'node_modules/@fontsource-variable'
    css = css.replace('FONTS', fonts.as_uri())
    pathlib.Path(out).write_text(f'<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><style>{css}</style></head><body>{body}</body></html>')
    print('wrote', out)
