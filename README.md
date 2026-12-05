# Pradi Consulting website

A cinematic one-page site. The page stays pinned while one continuous film plays
as you scroll: a paper aeroplane leaves a ledge at dawn, arrives at a university
above the clouds (study in the UK), climbs to a glass city (cloud services) and
ends among four lanterns at dusk (software products). The film rests on each
scene while its words are on screen, then flies to the next.

The film was made with Higgsfield: four still scenes (GPT Image 2.6) joined by
three 6-second 1080p clips (the first on Seedance 2.5, the other two on Cinema
Studio Video, each using one scene as its first frame and the next as its last).
It is stored as 132 still frames and drawn to a canvas,
so it plays smoothly forwards and backwards with the scroll.

Built with Vite and plain JavaScript. No framework, no backend, no API keys.

## Run it on Replit

1. Create a new GitHub repository and upload everything in this folder
   (`node_modules` and `dist` are not in the zip and should not be uploaded).
2. In Replit: **Create App → Import from GitHub**, pick the repository.
3. Press **Run**. Replit runs `npm install && npm run dev` and opens the preview.
4. To publish: **Deploy → Static**. The build command and output folder are
   already set in `.replit` (`npm install && npm run build`, folder `dist`).

## Run it on your own machine

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production files in dist/
```

## Things to change before you share the link

All of these are in `index.html`.

| What | Where |
| --- | --- |
| Contact email (currently `hello@example.com`) | section `#contact` |
| "A UK company since 2012", "14 years", "based in London" | section `#company` |
| "Registered in England and Wales" | footer |
| What the study service covers | article `#study` |
| What the cloud service covers | article `#cloud` |
| Product names, one-liners and links | article `#products` |

Colours and fonts are at the top of `src/style.css`.

## How the scroll maps to the film

`src/main.js` has one list, `STOPS`, that says where the film rests and where it
flies, as fractions of the scroll. Each text block in `index.html` has
`data-from` and `data-to` saying when it is on screen. Change those numbers to
retime anything. The film section's total length is `height: 900vh` in
`src/style.css`; make it larger for a slower film.

## Replace the film

1. Make four still scenes and three clips on Higgsfield (clip 1 from scene 1 to
   scene 2, clip 2 from scene 2 to scene 3, clip 3 from scene 3 to scene 4).
   Keep the main subject a little right of centre so the words have room.
2. Download the three MP4s and run:

   ```bash
   npm run frames -- clip1.mp4 clip2.mp4 clip3.mp4
   ```

   This needs `ffmpeg`. It writes desktop and phone frames to
   `public/media/film/` and a `manifest.json`. The script stops with an error if
   a clip is missing or gives too few frames; it never writes a manifest for a
   half-made sequence.
3. Commit the new `public/media/film/` folder.

To make the download smaller or the picture sharper, set the size and quality
when you run it (these are the defaults):

```bash
LG_W=1440 LG_Q=54 SM_W=800 SM_Q=48 npm run frames -- clip1.mp4 clip2.mp4 clip3.mp4 44
```

`LG_` is the desktop set and `SM_` the phone set. `W` is the width in pixels, `Q`
is quality from 0 to 100, and the last number is frames per clip.

The four original stills are in `public/media/scenes/` for reference.

## Files

```
index.html              all the words on the page
src/main.js             scroll logic: which frame, which words
src/film.js             loads and draws the frame sequence
src/style.css           layout, type and colour
scripts/make-frames.sh  clips to frame sequence
public/media/film/      lg/ and sm/ frames plus manifest.json
public/media/scenes/    the four Higgsfield stills
```
