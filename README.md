# Autonomous Typing Arm: project website

Project page for the CS580 (Intelligent Robotics, Fall 2026) final project. It's a static site (plain HTML, CSS and a little JavaScript) with no build step, deployed on Vercel.

The design is a dark editorial style: sections in two near-black shades, a single lime accent, DM Sans with Playfair Display italics, and scroll-in animations. A Light/Dark button in the header switches the whole page to two cream shades and remembers the choice.

The simulation code lives in [wang3458/Autonomous-Typing-Simulation](https://github.com/wang3458/Autonomous-Typing-Simulation).

## Files

```
index.html        the whole page: every section of the report
css/style.css     styles (light and dark mode)
js/main.js        equations, light/dark toggle, nav highlighting, scroll reveal,
                  number count-up, demo play button, placeholder counter
js/rover3d.js     the rotatable 3D rover/arm/keyboard in the hero (three.js)
js/vendor/three/  three.js r170, kept local so the page has no 3D CDN dependency
assets/model/     3D scene and meshes exported from Webots
tools/build_model.py  rebuilds assets/model/ from a Webots animation export
assets/img/       figures and screenshots
assets/video/     demo videos (.mp4)
```

## Editing

- **Placeholders** are wrapped in `<span class="todo">…</span>` and show highlighted in lime. Table cells still to fill have `class="todo-cell"`, and figure boxes still to replace have `class="placeholder"`. While any remain, a "N placeholders left" badge shows in the corner; it disappears once all are gone.
- **Guidance** for each section, including its rubric points, is in HTML comments in `index.html`. It's never shown on the site.
- **Images:** put the file in `assets/img/`, then replace a placeholder box with:
  ```html
  <figure class="media">
    <img src="assets/img/edges.png" alt="Sobel edge image of the keyboard">
    <figcaption>Figure 2a. …</figcaption>
  </figure>
  ```
- **Hero 3D model:** the hero shows the real Webots scene (rover, UR5e, keyboard) as a static model that visitors can drag to see from any angle. It is posed with the arm pressing a key and drawn in flat site colours (no simulation textures); the lime parts are the arm's joint caps and the key legends, and the colours follow the Light/Dark button. It loads from `assets/model/`. To refresh it after the simulation changes: add a supervisor robot to a *copy* of the world whose controller calls `animationStartRecording("<dir>/rover.html")`, runs a few seconds past the pose you want, then `animationStopRecording()`. Then run `python3 tools/build_model.py <dir> [pose time in s, default 4.0]`. To use a still image instead, replace the `<div class="rover3d">` in `<figure class="hero-media">` with `<img src="assets/img/hero.jpg" alt="...">`.
- **Cache:** after changing `css/style.css` or a `js/` file, bump the `?v=` number on its link in `index.html` so browsers that cached the old file pick up the new one.
- **Headline numbers:** the band after the Technical Approach shows four results. Put a plain number in each `<span class="stat-value">` (and remove its `todo` class); it counts up when scrolled into view. Change the labels or the unit in `<sup>` to match your results.
- **Sections** alternate two shades: `class="band"` and `class="band alt"`. In dark mode those are two darks; in light mode, two creams.
- **Video:** export H.264 `.mp4` and keep it under ~25 MB (GitHub refuses files over 100 MB). Put it in `assets/video/`, then in the Demo section (`#demo`) uncomment the `<video id="demo-video">` element and delete the placeholder box above it. The "Play demo" button then plays it. A poster image (`assets/img/demo-poster.jpg`) shows before playback.
- **Equations:** write LaTeX between `$…$` (inline) or `$$…$$` (display). KaTeX renders them.

## Preview locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy on Vercel

1. Push this repo to GitHub.
2. On vercel.com: **Add New → Project**, import `Autonomous-Typing-Website`.
3. Framework preset: **Other**. Leave the build command empty and the output directory as the repo root.
4. Deploy. Every push to `main` redeploys automatically.

## Rubric map (final project summary, 15 pts)

| Rubric category | Points | Section in `index.html` |
| --- | --- | --- |
| Overview (abstract) | 1.0 | `#overview` |
| Technical approach | 3.0 | `#approach` |
| Implementation details | 2.0 | `#implementation` |
| Experimental design | 2.0 | `#experiments` |
| Results and discussion | 3.0 | `#results` |
| Reflection and future work | 2.0 | `#future` |
| Writing quality and formatting (videos/demos for websites) | 2.0 | whole page |

## Before submitting (due 12/15, 5 pm)

- [ ] No placeholders left: the corner badge is gone, and searching `index.html` for `todo` and `placeholder` finds only the CSS and JavaScript.
- [ ] Demo video plays on the deployed site.
- [ ] The code link works for the grader (repo public, or access shared).
- [ ] Submit the Vercel URL on Canvas, and a zip of the simulation code.
- [ ] Don't push after the deadline: the site can't change after it, and every push redeploys.
