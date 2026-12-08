# crystal.black

Personal blog of Brandon Massie. Plain static HTML, CSS and JS: no build step, hosted on GitHub Pages.

- `index.html` is the home page and post index
- `posts/<slug>/index.html` holds one post each
- `assets/site.js` draws the animated wireframes (`<canvas data-wire data-seed="...">`; each seed produces its own crystal)
- `assets/style.css` is the theme

To add a post, copy an existing folder in `posts/`, edit the content, and add a card for it in `index.html`.
