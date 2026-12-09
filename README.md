# Pradi Consulting website

A one-page site drawn live in the browser. As you scroll, a paper aeroplane flies
from first light to dusk over real-time clouds:

1. **Go further.** Dawn over the cloud sea.
2. **Study in the UK.** A university on an island in the clouds.
3. **Cloud services.** A city of glass in full daylight.
4. **Software we make.** Four lanterns at dusk, one per product.

Below the flight are the company and contact sections.

## How it is built

- **Clouds and sky** are ray-marched in a shader (`src/live/clouds.js`) at reduced
  resolution, and the quality adapts to the device once a second.
- **The university and the glass city** are high-resolution cut-out images
  (`public/live/uni.webp`, `public/live/city.webp`) placed inside the 3D scene. They are
  drawn at full screen sharpness, and the live clouds pass in front of their bases.
  They always face the camera, so the camera can fly towards and past them but not
  round behind them.
- **The plane and the lanterns** are real 3D objects made in code.
- **three.js** is included as a file (`src/vendor/three.module.min.js`, MIT licence in
  `src/vendor/three.LICENSE`), so there is nothing extra to install.
- **Browsers without WebGL 2** get a still image with every section laid out to read.

Built with Vite and plain JavaScript. No framework, no backend, no API keys.

## Run it

```bash
npm install
npm run dev      # development server
npm run build    # production files in dist/
```

On Replit: press **Run** to preview, and publish as a **Static** deployment
(build `npm install && npm run build`, public folder `dist`).

## Things to change before you share the link

All of these are in `index.html`.

| What | Where |
| --- | --- |
| Contact email (currently `roledone@sparebay.co.uk`, temporary) | section `#contact` |
| "A UK company since 2012", "14 years", "based in London" | section `#company` |
| "Registered in England and Wales" | footer |
| What the study service covers | article `#study` |
| What the cloud service covers | article `#cloud` |
| Product names, one-liners and links | article `#products` |

Colours and fonts are at the top of `src/live/style.css`.

## Retiming the flight

Everything is keyed to scroll progress from 0 (top) to 1 (end of the flight).

| To change | Edit |
| --- | --- |
| When a block of text is on screen | `data-from` / `data-to` on its `<article>` in `index.html` |
| Where a menu link jumps to | `data-p` on the link in `index.html` |
| When each landmark is reached, its size and position | `LANDMARKS` in `src/live/main.js` |
| The camera path | `CAM_ANGLE`, `CAM_RADIUS`, `CAM_HEIGHT` in `src/live/main.js` |
| Time of day along the scroll | `DAY` and `KEYS` in `src/live/main.js` |
| Total scroll length | `#flight { height: 760vh }` in `src/live/style.css` |

Add `#hq` to the page address to pin the clouds at high quality while checking the look.

## Replacing a landmark image

Use a PNG or WebP with a transparent background, roughly 2000 pixels wide, with the
subject filling the frame. Save it over `public/live/uni.webp` or `public/live/city.webp`
and adjust `width` and `height` in `LANDMARKS` to match its proportions.

## The software constellation

At the end of the flight, each product is a cluster of lights round a central hub (`src/live/constellation.js`). The list of names and links is in `src/live/main.js` where `createConstellation` is called: add, remove or rename an entry there. The looping "AI agent at work" steps are plain HTML in the `agent` block of `index.html`.

## The riverside town

Between the opening and "Study in the UK" the plane passes a town on a floating island (`public/live/town.webp`). Its leaves sway and its water runs: the picture is still, and the movement is added by the `live` part of `paint()` in `src/live/clouds.js`. To give another landmark the same treatment, add `live: true` to its line in `LANDMARKS`.

## Universities guide

The address ending `#universities` shows a second view drawn by the same scene: seven universities, each with fees, English scores and start months taken from the university's own website.

- The words are in `index.html`, in the section with `id="unis"`. Each university has a "Checked on" date. Re-check the figures on the linked official page and update the date when you do.
- The pictures are illustrations, not photographs. They live in `public/live/unis/`.
- To add or move a university, edit the `LANDMARKS` list for the `unis` view in `src/live/main.js` and the matching `data-from` / `data-to` in `index.html`.
- The page says Pradi Consulting is independent of these universities. Keep that wording unless a signed agreement says otherwise.

## Left over from the earlier video version

These are no longer loaded by the page and can be deleted once you are happy with
the live version: `src/main.js`, `src/film.js`, `src/style.css`,
`scripts/make-frames.sh`, the `scripts/patch-*.mjs` files and `public/media/film/`.
Keep `public/media/scenes/` (used by the no-WebGL fallback) and `public/apps/`
(the Nutri Gym and Wellbeing pages).
