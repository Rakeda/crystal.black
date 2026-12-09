#!/usr/bin/env python3
"""Build the social share (Open Graph / Twitter) images and meta tags.

For the home page, the Word Network page, the About page and every post in posts.json this:
  1. renders tools/og.html at 1200x630 in headless Chrome -> assets/og/<name>.png
  2. rewrites the block between <!-- og:start --> and <!-- og:end --> in the
     page's <head> so it points at that image.

It only re-renders an image when its inputs change (see assets/og/manifest.json),
so running it twice is a no-op. Standard library only.

    python3 tools/og.py            # build what changed
    python3 tools/og.py --force    # re-render everything
    CHROME=/path/to/chrome python3 tools/og.py
"""
import functools, glob, hashlib, html, http.server, json, os, re, shutil, struct, subprocess, sys, threading, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://crystal.black'
NAME = 'crystal.black'
AUTHOR = 'Brandon Massie'
OUT = os.path.join(ROOT, 'assets', 'og')
MANIFEST = os.path.join(OUT, 'manifest.json')
W, H = 1200, 630


def find_chrome():
    cands = [os.environ.get('CHROME')]
    cands += sorted(glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')), reverse=True)
    cands += [shutil.which(n) for n in ('chrome-headless-shell', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser')]
    for c in cands:
        if c and os.path.exists(c):
            return c
    sys.exit('No Chrome found. Set CHROME=/path/to/chrome.')


def pages():
    """Every page that gets a share image: (name, html file, template params, meta)."""
    posts = json.load(open(os.path.join(ROOT, 'posts.json'), encoding='utf-8'))
    out = [
        dict(name='home', file='index.html', url='/', type='website',
             title=NAME, desc='The personal blog of %s: out-of-the-box thinking, problems taken apart, and amateur philosophy.' % AUTHOR,
             tpl=dict(label='Personal log', title=NAME, sub='Out-of-the-box thinking, problems taken apart, and amateur philosophy.',
                      foot='%s|%d %s' % (AUTHOR, len(posts), 'entry' if len(posts) == 1 else 'entries'),
                      wire='hero', seed=NAME, tl='crystal.01', br='signal ok')),
        dict(name='network', file='network/index.html', url='/network/', type='website',
             title='Word Network — ' + NAME, desc='A live map of the words in every post and the vocabulary that links them.',
             tpl=dict(label='Word Network', title='Word Network', sub='A live map of the words in every post and the vocabulary that links them.',
                      foot='%s|%d %s mapped' % (NAME, len(posts), 'entry' if len(posts) == 1 else 'entries'),
                      wire='network', tl='lexicon', br='live')),
    ]
    out.append(dict(name='about', file='about/index.html', url='/about/', type='website',
                    title='About Me — ' + NAME, desc='%s: platform engineer, Air Force veteran and amateur philosopher. The person behind the field notes.' % AUTHOR,
                    tpl=dict(label='About me', title=AUTHOR, sub='Platform engineer, Air Force veteran and amateur philosopher. The person behind the field notes.',
                             foot='%s|Ordinary human' % NAME, wire='portrait', seed='about', tl='subject.00', br='tracking')))
    for i, p in enumerate(sorted(posts, key=lambda p: p.get('date', ''))):
        slug = p['slug']
        foot = [AUTHOR, p.get('date', '')]
        if p.get('minutes'):
            foot.append('%s min read' % p['minutes'])
        out.append(dict(name=slug, file='posts/%s/index.html' % slug, url='/posts/%s/' % slug, type='article',
                        title=p['title'], desc=p.get('excerpt', ''), date=p.get('date'),
                        tpl=dict(label='Log %03d // %s' % (i + 1, p.get('kind', 'Entry')), title=p['title'], sub=p.get('excerpt', ''),
                                 foot='|'.join(f for f in foot if f),
                                 wire=p['wire'] if p.get('wire') in ('wall', 'pawn') else 'card', seed=slug,
                                 tl=p.get('tag', slug[:14]), br='log %03d' % (i + 1))))
    return out


def source_hash():
    h = hashlib.sha256()
    for f in ('tools/og.html', 'assets/style.css', 'assets/site.js', 'assets/portrait.js'):
        h.update(open(os.path.join(ROOT, f), 'rb').read())
    return h.hexdigest()


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def render(chrome, port, tpl, dest):
    url = 'http://127.0.0.1:%d/tools/og.html?%s' % (port, urllib.parse.urlencode(tpl))
    cmd = [chrome, '--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-prefers-reduced-motion',
           '--force-device-scale-factor=1', '--virtual-time-budget=4000', '--window-size=%d,%d' % (W, H),
           '--screenshot=' + dest, url]
    subprocess.run(cmd, check=True, timeout=120, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with open(dest, 'rb') as f:
        head = f.read(24)
    size = struct.unpack('>II', head[16:24])
    if head[:8] != b'\x89PNG\r\n\x1a\n' or size != (W, H):
        sys.exit('%s: expected a %dx%d PNG, got %r' % (dest, W, H, size))


def meta_block(p, img):
    e = lambda s: html.escape(s, quote=True)
    url = SITE + p['url']
    lines = [
        '<!-- og:start (generated by tools/og.py; edit posts.json or tools/og.py, not this block) -->',
        '<link rel="canonical" href="%s">' % url,
        '<meta property="og:site_name" content="%s">' % NAME,
        '<meta property="og:type" content="%s">' % p['type'],
        '<meta property="og:url" content="%s">' % url,
        '<meta property="og:title" content="%s">' % e(p['title']),
        '<meta property="og:description" content="%s">' % e(p['desc']),
        '<meta property="og:image" content="%s">' % img,
        '<meta property="og:image:type" content="image/png">',
        '<meta property="og:image:width" content="%d">' % W,
        '<meta property="og:image:height" content="%d">' % H,
        '<meta property="og:image:alt" content="%s">' % e(p['title'] + (' — ' + NAME if NAME not in p['title'] else '')),
    ]
    if p['type'] == 'article':
        if p.get('date'):
            lines.append('<meta property="article:published_time" content="%s">' % p['date'])
        lines.append('<meta property="article:author" content="%s">' % AUTHOR)
    lines += [
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="%s">' % e(p['title']),
        '<meta name="twitter:description" content="%s">' % e(p['desc']),
        '<meta name="twitter:image" content="%s">' % img,
        '<!-- og:end -->',
    ]
    return '\n'.join(lines)


BLOCK = re.compile(r'<!-- og:start.*?<!-- og:end -->', re.S)
LOOSE = re.compile(r'^[ \t]*<meta (?:property="(?:og|article):|name="twitter:)[^>]*>\n', re.M)


def write_meta(p, img):
    path = os.path.join(ROOT, p['file'])
    if not os.path.exists(path):
        print('  ! %s is in posts.json but %s does not exist; skipped' % (p['name'], p['file']))
        return False
    src = open(path, encoding='utf-8').read()
    block = meta_block(p, img)
    if BLOCK.search(src):
        new = BLOCK.sub(lambda m: block, src, count=1)
    else:
        new = LOOSE.sub('', src)  # drop hand-written og/twitter tags; the block replaces them
        new = re.sub(r'(<link rel="icon")', lambda m: block + '\n' + m.group(1), new, count=1)
        if block not in new:
            new = new.replace('</head>', block + '\n</head>', 1)
    if new != src:
        open(path, 'w', encoding='utf-8', newline='\n').write(new)
        print('  meta   ' + p['file'])
    return True


def main():
    force = '--force' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    old = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    src, new, chrome, srv = source_hash(), {}, None, None
    for p in pages():
        key = hashlib.sha256((src + json.dumps(p['tpl'], sort_keys=True)).encode()).hexdigest()[:12]
        dest = os.path.join(OUT, p['name'] + '.png')
        if force or old.get(p['name']) != key or not os.path.exists(dest):
            if os.path.exists(os.path.join(ROOT, p['file'])):
                chrome = chrome or find_chrome()
                srv = srv or serve()
                render(chrome, srv.server_address[1], p['tpl'], dest)
                print('  image  assets/og/%s.png' % p['name'])
        # ?v= changes whenever the image does, so social platforms drop their cached copy
        if write_meta(p, '%s/assets/og/%s.png?v=%s' % (SITE, p['name'], key[:8])):
            new[p['name']] = key
    for f in os.listdir(OUT):  # images for posts that no longer exist
        if f.endswith('.png') and f[:-4] not in new:
            os.remove(os.path.join(OUT, f))
            print('  remove assets/og/' + f)
    if new != old:
        json.dump(new, open(MANIFEST, 'w'), indent=2, sort_keys=True)
        open(MANIFEST, 'a').write('\n')
    print('share images up to date (%d pages)' % len(new))


if __name__ == '__main__':
    main()
