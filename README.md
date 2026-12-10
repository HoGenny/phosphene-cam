<picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.webp" /><img src="docs/banner-light.webp" width="100%" alt="Phosphene Cam: retinal implant vision, simulated in your browser. The simulator, and a street scene shown as 1,000, 378 (PRIMA-like) and 60 (Argus II-like) electrodes" /></picture>

**See your webcam the way a retinal prosthesis user might.**

> 2026.12 · Personal project

A retinal implant stimulates the retina with a small grid of electrodes, and each electrode is perceived as a spot of light called a *phosphene*. Current devices have tens to a few hundred electrodes, so the whole visual world has to fit into a few hundred dots. Phosphene Cam renders your camera, an image or a video that way in real time, so you can feel how much information is lost and what is worth keeping.

**Live demo:** https://hogenny.github.io/phosphene-cam/

## What you can change

| Group | Setting | What it simulates |
| --- | --- | --- |
| Electrodes | Count (16 – 4,096), presets | Argus II-like 60 square grid, PRIMA-like 378 hexagonal grid, and higher-resolution future devices |
| | Hexagonal / square layout, full frame / circular field | How electrodes are arranged and how wide the visual field is |
| Encoding | Brightness / edges | Whether each electrode reports the mean brightness of its patch or the strength of edges in it |
| | Brightness levels (2 – 10), invert | Implants can only produce a few distinguishable brightness steps |
| Appearance | Size, blur, warm / white | How large and how sharp each phosphene looks |
| | Persistence | Phosphenes fading in and out instead of switching instantly |
| Imperfections | Dead electrodes | Electrodes that produce no percept |
| | Size variation | Phosphenes of uneven size across the array |
| | Position error | Phosphenes appearing away from where their electrode samples the scene |

Settings are kept in the URL, so **Copy link to these settings** shares an exact configuration. **Save snapshot** downloads the simulated view as a PNG.

## How it works

Each frame goes through three steps ([`src/main.ts`](src/main.ts), [`src/phosphene.ts`](src/phosphene.ts)):

1. **Analyse.** The frame is drawn at 192 px wide, converted to luminance, then either auto-contrasted (brightness mode) or passed through a Sobel filter (edge mode).
2. **Sample.** Every electrode averages the patch of the image it covers, using a summed-area table so each lookup costs O(1). The value is quantised to the chosen number of brightness levels and blended with the previous frame for persistence.
3. **Render.** Each phosphene is drawn as a pre-rendered Gaussian-like sprite with additive blending, so overlapping phosphenes brighten each other.

Electrode positions are generated for exactly *n* electrodes: the spacing is estimated from the available area, shrunk until enough cells fit, and the cells farthest from the centre are dropped. Dead electrodes, size variation and position error use fixed random values per electrode, so they stay in place from frame to frame like a real implant.

## Limitations

This is a **scoreboard model**: every electrode maps to one round, independent spot. Real prosthetic vision is messier. Stimulating retinal ganglion cell axons produces elongated streaks, phosphenes change with stimulus amplitude, frequency and pulse duration, and percepts vary a lot between patients. For biophysically grounded simulation, see [pulse2percept](https://github.com/pulse2percept/pulse2percept). This project is meant for intuition and demonstration, not clinical prediction.

## Privacy

Everything runs in the browser. Camera frames are processed locally and never uploaded.

## Run locally

```bash
npm install
npm run dev
```

Camera access needs HTTPS or `localhost`. `npm run build` writes a static site to `dist/`, and the included GitHub Actions workflow deploys it to GitHub Pages on every push to `main` (enable Pages with **Source: GitHub Actions** in the repository settings).

## Background

Built alongside my research on choosing which visual information to keep for retinal prosthesis users who see only a few hundred phosphenes.
