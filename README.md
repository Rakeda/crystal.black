# crystal.black

Personal blog of Brandon Massie. Plain static HTML, CSS and JS: no build step, hosted on GitHub Pages.

- `index.html` is the home page and post index
- `posts/<slug>/index.html` holds one post each
- `assets/site.js` draws the animated wireframes (`<canvas data-wire data-seed="...">`; each seed produces its own crystal)
- `assets/style.css` is the theme

- `network/` is the Word Network: it reads every post in the browser, counts its words, and links posts that share vocabulary
- `posts.json` is the list of posts; the home page cards and the Word Network are both built from it

## Adding a post

1. Copy an existing folder in `posts/` to `posts/<new-slug>/` and edit the content.
2. Add an entry for it to `posts.json` (`slug`, `title`, `date`, `minutes`, `kind`, `excerpt`).

That is all: the home page card, the entry count and the Word Network pick it up on their own.
