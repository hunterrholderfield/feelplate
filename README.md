<div align="center">

<img src="icon.svg" width="88" alt="">

# Feelplate

**Make a flat touch panel you can feel.**

[![License: MIT](https://img.shields.io/github/license/hunterrholderfield/feelplate?color=0f4a54)](LICENSE)
[![Tests](https://img.shields.io/github/actions/workflow/status/hunterrholderfield/feelplate/ci.yml?branch=main&label=tests)](https://github.com/hunterrholderfield/feelplate/actions/workflows/ci.yml)
![Runs in the browser](https://img.shields.io/badge/runs%20in-the%20browser-0f4a54)
![No dependencies to install](https://img.shields.io/badge/install-nothing-0f4a54)

`accessibility` &nbsp; `braille` &nbsp; `3d-printing` &nbsp; `assistive-technology` &nbsp; `offline-friendly` &nbsp; `no-tracking`

**[Open Feelplate](https://hunterrholderfield.github.io/feelplate/)** · [How it works](#how-it-works) · [Run it](#run-it) · [Printing](#printing) · [Share a panel](#share-a-panel) · [What is not proven yet](#what-is-not-proven-yet)

<img src="docs/demo.gif" width="800" alt="A photo of a microwave panel being straightened, its buttons marked, and the finished overlay shown in 3D with raised orange rims and braille">

</div>

Microwaves and washing machines keep losing their knobs and buttons. For someone who can't see the panel, a sheet of smooth glass gives nothing to go on.

Feelplate turns a photo of that panel into a thin overlay you can 3D print and stick on. Each button gets a raised rim to find it by and a short braille label. It is a web page with no account, no server and no cost, and the photo never leaves your computer.

## How it works

1. **Straighten.** Take a photo, drag four handles to the corners of the panel, and type in its size from a ruler. That sets the scale.
2. **Mark.** Drag a box around each button and name it. Feelplate suggests a short braille code and finds room for it. A number pad takes one button and one click.
3. **Print.** Test the fit on ordinary paper first, then save the 3D file. An overlay longer than your printer bed is cut into pieces, never through a button.

You also get a written guide to the finished overlay, row by row, for a screen reader or to read aloud.

No photo? Type the sizes in instead. The whole page can be worked from the keyboard, and every button on the drawing is also in a list.

| Straighten | Mark | Print |
|:---:|:---:|:---:|
| <img src="docs/straighten.png" width="270" alt="Four handles on the corners of a photographed panel, with a magnifier"> | <img src="docs/mark.png" width="270" alt="The straightened panel with a box around each button and braille dots beside them"> | <img src="docs/print.png" width="270" alt="A 3D view of the overlay next to the print steps"> |

## Run it

Use it at **[hunterrholderfield.github.io/feelplate](https://hunterrholderfield.github.io/feelplate/)**, or run your own copy. You need [Node.js](https://nodejs.org) 20 or later, only to serve the files. There is nothing to install.

```sh
git clone https://github.com/hunterrholderfield/feelplate
cd feelplate
npm start
```

Then open <http://localhost:8080>.

To put your own copy online for free, fork this repository, open **Settings → Pages** and publish the `main` branch from `/ (root)`. Any other static host works too.

## Printing

| | Openings | Raised caps |
| --- | --- | --- |
| How you press | A finger goes through and touches the panel | You press through the overlay |
| Works on | Any flat panel that stays cool, touch glass included | Panels that give a little when pressed |
| Filament | TPU, PETG or PLA | Flexible TPU only |

Not sure which you have? Press a button with a pencil eraser. If nothing happens, use openings.

- Use layers of 0.15 mm or finer, a nozzle of 0.4 mm or smaller, and no supports.
- Stick it on with small pieces of removable double-sided tape. The slanted corner goes at the top right.
- **Keep it off hobs, oven doors, vents and anything else that gets hot.** PLA softens at around 60 °C.
- Anything you don't mark is covered, so mark every button that matters, Stop above all.

No 3D printer? Many libraries and makerspaces have one. The paper test also works as a template for placing stick-on bump dots.

## Share a panel

Someone else has your microwave. If your overlay fits, [share the panel file](https://github.com/hunterrholderfield/feelplate/issues/new?template=panel.yml) and they can skip straight to printing. It holds sizes and names, not your photo. The two panels in the list today are made-up examples, so yours could be the first real one.

## What is not proven yet

This is a first version, and it is worth knowing how far it has been tested.

- **Checked:** the 3D files are closed solids and slice in PrusaSlicer. The braille was compared with [liblouis](https://liblouis.io). Braille sizes follow the [2010 ADA Standards, table 703.3.1](https://www.corada.com/documents/2010ADAStandards/703-3-1). The page was driven from start to finish in Chrome, by mouse and by keyboard.
- **Not checked:** nobody has printed one and used it on a real appliance yet, no blind person has tested the page or an overlay, and it has not been tried with a real screen reader, in Safari or in Firefox.

If you can help with any of those, please [open an issue](https://github.com/hunterrholderfield/feelplate/issues). It is the most useful thing anyone could add. Labels are uncontracted (grade 1) Unified English Braille, with capitals left out.

## Where the idea comes from

[Facade](https://www.cs.cmu.edu/~jbigham/pubs/pdfs/2017/facade.pdf) (Guo and others, Carnegie Mellon, 2017) showed that overlays like these work: blind participants identified the braille labels with 98% accuracy. It relied on a phone app, a server and paid crowd workers. Feelplate shares no code with it, but borrows several of its findings, such as two-letter codes and a marker on the 5 key.

## How it is built

Plain JavaScript modules with no build step. The page asks for no permissions and its security policy blocks requests to any other site.

| Path | Contents |
| --- | --- |
| `src/warp.js` | Straightens the photo |
| `src/braille.js` | Text to braille cells, and the suggested codes |
| `src/layout.js` | Places rims, caps and braille, cuts large panels, finds problems |
| `src/mesh.js` | Builds the solids and writes STL |
| `src/paper.js` | The paper test and the SVG for cutters |
| `src/app.js`, `marker.js`, `straighten.js`, `viewer.js` | The page |
| `panels/` | Panels ready to print, as JSON |

`npm test` runs the tests. See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.

## Credits

[earcut](https://github.com/mapbox/earcut) by Mapbox (ISC license) fills shapes with triangles. The typeface is [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) by the Braille Institute (SIL Open Font License).

## License

Created and maintained by [ANOMALIZING LLC](https://anomaliz.ing). Released under the [MIT License](LICENSE). The files in `vendor/` and `fonts/` keep their own licenses, included beside them.
