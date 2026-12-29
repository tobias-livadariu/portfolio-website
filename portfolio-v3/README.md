# portfolio-v3

This directory contains `portfolio-v3`, the current React and Three.js version
of Tobias Livadariu's portfolio. It is separate from `../portfolio-v2`; the
commands and paths below apply to v3 only.

The landing view is a space scene with a top-left menu. Its render switch moves
between 3D, 2D, and ASCII versions of the background. Opening a menu item, or
scrolling past the landing view, reveals a terminal-styled document containing
the About, Resume, Portfolio, and Contact Me sections.

## Run it locally

```sh
npm ci
npm run dev
```

Vite serves the site with `/portfolio/` as its base path. The other useful
commands are:

```sh
npm run build         # type-check and create dist/
npm run preview       # serve the production build locally
npm run lint
npm run format:check
npm run test:e2e      # Playwright tests
```

## Refresh generated document posters

When `public/resume.pdf` changes, regenerate the complete SVG preview with:

```sh
npm run resume:svg
```

The SVG draws the résumé throughout the visit. Its transparent background
lets the site use the terminal's text and background colors. PDF.js adds
selection and links over it, so the SVG and PDF must stay in sync.

The script supports multiple PDF pages, combines them into one continuous SVG,
and writes `public/resume.svg` atomically. It requires Poppler's `pdfinfo` and
`pdftocairo` commands (`brew install poppler` on macOS). Alternative input and
output paths may be supplied as positional arguments:

```sh
npm run resume:svg -- path/to/resume.pdf public/resume.svg
```

The three modal scene posters are neutral-pointer captures of the real shared
renderer, so they go stale whenever that renderer changes — not just when the
art does. A poster that no longer matches shows up as a thumbnail that reads
darker or blurrier than the scene it stands in for. With the development server
running, refresh them after changing scene art, layout, or the ASCII render
path:

```sh
npm run modal-posters -- http://127.0.0.1:5173/portfolio/
```

## Refresh the link preview picture

`public/images/link-preview.jpg` is the picture that chat apps, LinkedIn and
search results show beside a link to the site. `index.html` points at it
through its `og:image` tag. It is a capture of the real landing view, so
refresh it after changing how that view looks. With the development server
running:

```sh
npm run link-preview -- http://127.0.0.1:5173/portfolio/
```

Planet positions are random on every load. Run it again if a planet lands
behind the name.

## Regenerate the résumé viewer's pdf.js styles

pdf.js ships one stylesheet for its whole viewer application, about 230 KB.
The résumé viewer uses only its text layer and link layer, so it imports
`src/modals/resume/pdf-layers.css`, a copy of just those rules. Regenerate the
copy after changing the `pdfjs-dist` version:

```sh
npm run pdf-layer-styles
```

## Repack the planet sprite sheets

`public/rotating-planet-spritesheets/` is built from the lossless strips in
`assets/planet-sources/`. After changing a strip, rebuild the packed grids and
their atlas JSON with:

```sh
npm run planet-spritesheets
```

Frames are relocated, never resampled, and the script fails if any sheet would
exceed `MAXIMUM_SHEET_DIMENSION_PX`. Both rules exist for the same reason: a
sheet past a device's `MAX_TEXTURE_SIZE` is downscaled by three.js on the main
thread at first upload, which costs a hitch _and_ shrinks that planet type's
texels while `sourceSize` keeps drawing it at full size — so it ends up with
visibly chunkier pixels than the planets beside it. `FRAME_SCALE` is the one
supported way to trade sharpness for texture memory, and it has to move every
planet type together.

## Project map

- `src/background/` owns render-mode state, the mode switch, and the diamond
  transition between modes.
- `src/scene/` contains the React Three Fiber canvas, cameras, lighting,
  post-processing, the 3D menu, and both starfield implementations.
- `src/landing/` contains the landing menu as ordinary HTML. It is invisible
  while the 3D menu is on screen: it gives the page its heading, takes
  keyboard focus on the 3D menu's behalf, and is shown in its place when the
  3D menu cannot be drawn.
- `src/modals/` contains the modal state and document layer. Its section
  folders hold the copy and layouts; `components/` holds the terminal, static
  image-to-ASCII renderer, and holographic portfolio scenes shared by them.
- `src/theme/` is the small shared palette and runtime Three.js font registry.
- `src/utility/` holds path and ASCII glyph-size helpers used across renderers.
- `public/` contains files needed by the browser at runtime: planet atlases,
  images, resume files, and active fonts.
- `assets/` contains authoring copies of fonts and lossless source images.
  They are intentionally outside `public/`, so Vite does not copy source and
  delivery formats into `dist/` together.
- `tests/e2e/` covers mode switching, modal navigation, scrolling, and the
  responsive cases that have caused regressions.
- `deployment/` contains the Nginx and systemd files used by the deployed site.
- `docs/` contains completed design plans kept for implementation history.

## Common edit points

| Change                                                 | Start here                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| 3D or ASCII star and planet density, depth, and motion | `src/scene/starfield/starfield.constants.ts`                |
| 2D star and planet behavior                            | `src/scene/starfield2d/starfield2d.constants.ts`            |
| Landing menu scale, position, and materials            | `src/scene/ui3d/main-menu.constants.ts`                     |
| Header globe projection and material palettes          | `src/modals/components/ascii-globe.ts`                      |
| Full-scene ASCII cell sizing                           | `src/scene/postprocessing/AsciiPass.ts`                     |
| Portfolio-modal ASCII cell sizing                      | `src/scene/hooks/usePortfolioAsciiGlyphSize.ts`             |
| Portrait and raster ASCII conversion                   | `src/modals/components/ascii-image-profiles.ts`             |
| Modal text and section-specific settings               | `src/modals/about/`, `resume/`, `portfolio/`, or `contact/` |
| Terminal and modal styling                             | `src/modals/modals.css`                                     |

The tunable values are generally grouped near the top of their constants or
component file. Before adding a new control, check whether that render mode
already has a separate 2D, 3D, or ASCII profile; those profiles are kept apart
where matching one mode would make another look worse.

## Planet fidelity on constrained devices

Every sprite sheet is served at full fidelity, so the number of _variants_ a
visitor downloads is what scales with their hardware rather than the sharpness
of any individual planet. `src/scene/device-tier.ts` reads `deviceMemory`,
`hardwareConcurrency` and the Network Information hints, takes the worst
verdict of the three, and sizes the atlas budget from it:

| tier   | variants | sheets | download | resident textures |
| ------ | -------- | ------ | -------- | ----------------- |
| high   | 5        | 60     | 2.91 MB  | 260 MB            |
| medium | 3        | 36     | 1.77 MB  | 156 MB            |
| low    | 2        | 24     | 1.18 MB  | 104 MB            |

Fewer variants costs visual variety, never sharpness — a chunky planet beside a
crisp one is the exact inconsistency the sheet packing already avoids. Adjust
`DEVICE_TIER_TUNING` to move the thresholds or the budgets; the budget is
clamped to `PLANET_ATLASES.variantsPerType`, which is how many variants exist
in `public/`.
