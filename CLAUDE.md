# crystal.black

Personal blog of Brandon Massie, live at https://crystal.black. Static HTML, CSS and JS served by GitHub Pages straight from the root of `main` in `Rakeda/crystal.black`. There is no build step, no framework and no external dependency: what is in the repo is what is served.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Home page: hero crystal, intro, post cards |
| `posts/<slug>/index.html` | One post per folder |
| `posts.json` | The list of posts. Single source of truth for the home cards, the Word Network and the share images |
| `network/index.html` | Word Network page |
| `about/index.html` | About Me page: hero with the corgi wireframe, then a prose bio |
| `assets/style.css` | The whole theme, all pages |
| `assets/site.js` | Wireframe animations, home card rendering, post backdrop, reading progress |
| `assets/network.js` | Word Network: reads posts, counts words, lays out and draws the map |
| `assets/og/` | Generated share images plus `manifest.json`. Do not edit by hand |
| `tools/og.py`, `tools/og.html` | Share image generator and its template |
| `.github/workflows/og.yml` | Runs the generator on push and commits the result |
| `CNAME` | Contains `crystal.black`. Deleting it disconnects the domain |
| `.nojekyll` | Stops Pages running Jekyll |

All asset links are relative (`assets/…`, `../../assets/…`), so the site works from any base path and from a local server.

## Theme

Dark HUD look: near-black background with a faint 56px grid, glass panels, thin green wireframes, mono uppercase telemetry labels. Colours and fonts are CSS variables at the top of `assets/style.css` (`--green #6ff59a`, `--warn #ff6b3d`, `--bg #07080a`, `--mono`, `--sans`). Use those rather than new literals. Breakpoints are 1099px, 900px and 760px; `.hide-s` hides an element on phones. Everything must work on both desktop and phone widths.

## Header (`.dock`)

Every page has the same header: three pills in a row, the brand mark (`data-drop="l"`), the nav (`data-drop="c"`: Home / Word Network / About Me) and a status pill (`data-drop="r"`: clock, or log number and read % on posts). The markup is repeated in each page, so a nav change has to be made in all of them. Posts mark Home as `.on`.

`site.js` adds `.goo` and draws the pill backgrounds on a separate `.dock-goo` layer behind an SVG blur-and-threshold filter, so they fuse like liquid. Past 28px of scroll the dock gets `.merged`: the side pills slide in (`--dl`, `--dr`, measured in `place()`) and join the nav as one blob, each trailed by a smaller `.tail` blob; back at the top it gets `.split` and they part. Without JS the pills keep their own backgrounds. On phones the status pill is hidden and the nav labels shorten via `.hide-s`.

## About page

`about/index.html` is laid out after a reference design: name, role and tagline on the left, social links in a column, two link cards at the bottom left, the corgi on the right and the name set vertically behind it (`.me-*` rules in `style.css`). The bio below is ordinary `.prose` plus a `.trace` timeline. It names no employers other than the Air Force and Winter Fox, and carries no phone, email or address; keep it that way unless asked.

The artwork is the `corgi` wire, chosen over a portrait of the author. The copy is deliberately friendly and humble in tone; keep new text on this page that way.

## Wireframes (`assets/site.js`)

Any `<canvas data-wire="hero|card|wall|pawn|belt|corgi" data-seed="…">` becomes an animated canvas 2D wireframe (class `Wire`). The canvas fills its parent, so the parent sets the size.

- `hero`: the large crystal on the home page, with callout labels and orbit rings.
- `card`: a smaller crystal whose shape is generated from `data-seed` (FNV hash into a seeded RNG), so each post slug gets its own stable shape.
- `wall`: the brick wall for "The Walls We Accept". It swings side to side rather than spinning fully, green arrows route around it, red arrows hit a brick on the viewer-facing side and shatter.
- `pawn`: the chess pawn for "Leaving Room for Understanding". A lathed profile (`PAWN`) that spins slowly while likes, hearts (green), dislikes and frowns (red) fly in to its head and out from it (`drawReactions`); even slots receive, odd slots give.
- `belt`: the conveyor for "The Self-Healing Human" (`drawBelt`). An indexing belt: each cycle it advances one station, stops, and three gantry pistons lower the next part (torso, head, antenna) onto the toy robot beneath them. A finished robot turns green and hops before leaving. It swings gently rather than spinning.
- `corgi`: the dog on the About page. Built in `buildCorgi()` from a list of ellipsoids (`CORGI`) plus two ear pyramids; edges inside another part are dropped so only the outer surface shows. It spins fully, wags its tail nub, and its eyes and nose are green dots (`CORGI_FACE`).

Rotation advances by elapsed time (`this.dt`), not frame count, so speed is the same at 60 and 144 Hz. Wires only draw while on screen. With `prefers-reduced-motion` everything renders one static frame (`REDUCE`); keep that path working, since the share images and any headless screenshot depend on it.

The post page also has `<canvas class="bg-fx" data-bg>`: faint pulses along the grid and blinking crosshair markers. It has no scan line (removed on request).

## Posts

A post is a folder with one `index.html`: split hero (`.post-hero`: date, title, `.post-sub`, `.author`, and `.post-visual` holding the wire canvas), then `<article class="prose">` in a single centred column. First paragraph gets a drop cap. Quotes are `<blockquote><p>…</p><cite>— Name</cite></blockquote>` and render as pull quotes.

### Adding a post

1. Copy `posts/the-walls-we-accept/` to `posts/<new-slug>/` and replace the content, `<title>` and `<meta name="description">`. For the artwork use `data-wire="card" data-seed="<new-slug>"` unless a custom wire is built.
2. Add an entry to `posts.json`:
   `slug`, `title`, `date` (YYYY-MM-DD), `minutes`, `kind`, `excerpt`; optional `wire` (`"wall"`, `"pawn"`, `"belt"`, or omit for a crystal) and `tag` (small label on the card).
3. Commit and push.

Nothing else needs editing. The home page builds its cards, entry count and "last write" date from `posts.json` at load (the cards written into `index.html` are only a no-JS fallback). A new custom wire kind also has to be added to `CUSTOM_WIRES` in `site.js` and to the `wire=` line in `tools/og.py`. The Word Network picks the post up on its own. The share image and meta tags are generated by the Action.

## Word Network (`assets/network.js`)

Runs entirely in the browser. It fetches `posts.json`, fetches each post's HTML, takes the text of `.prose`, lowercases and tokenises it, drops stopwords (the list includes "brandon" and "massie"; "no" is kept on purpose), and folds simple plurals. Each post becomes an orb filled with one point per distinct word, sized by frequency. Posts that share vocabulary are joined by arcs labelled with the shared words. Clicking an orb or a word pins it and fills the detail panel. Because it reads `.prose`, a post without that class will show up empty.

## Share images (`tools/og.py`)

GitHub Pages is static and social crawlers do not run JavaScript, so preview images cannot be produced per request. They are pre-rendered instead.

- `tools/og.py` builds a list of pages (home, network, about, and every post in `posts.json`), renders `tools/og.html?title=…&wire=…` at 1200x630 in headless Chrome with reduced motion forced, and saves `assets/og/<name>.png`. The template loads the real `style.css` and `site.js`, so the image shows the same wireframe as the page.
- It then rewrites the block between `<!-- og:start -->` and `<!-- og:end -->` in each page's `<head>` (canonical, Open Graph, Twitter card). Post title and description come from `posts.json`; home and network text is set in `pages()` in the script. Never hand-edit that block: change the source and re-run.
- `assets/og/manifest.json` stores a hash of each image's inputs (template params plus `og.html`, `style.css`, `site.js`). Unchanged pages are skipped, so the script is idempotent. The image URL carries `?v=<hash>` so platforms refetch when it changes.
- `.github/workflows/og.yml` runs the script on pushes that touch posts, the template or the theme, and commits any changes as `github-actions[bot]`; that push publishes like any other. After it runs, `git pull` before the next local commit.

Run locally with `python3 tools/og.py` (`--force` re-renders all; `CHROME=/path` picks the browser). Standard library only.

## Working on the site

- Preview: `python3 -m http.server 8765` in the repo root, then http://localhost:8765/. Opening files directly will not work because pages `fetch` `posts.json`.
- Deploy: push to `main`. Pages publishes within a minute or two; check the live URL rather than assuming.
- Headless screenshots only capture a still frame. Use `--force-prefers-reduced-motion` to get the finished state; motion has to be checked in a real browser.
- Commits use the GitHub noreply address `1446783+Rakeda@users.noreply.github.com` so no personal email lands in the public repo.
- Keep it dependency-free: no bundler, no npm, no CDN scripts or web fonts.
