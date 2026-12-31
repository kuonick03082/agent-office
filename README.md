# agent-office

An isometric 3D office that shows project status as animated agents. Each desk is a project, each character is a department, and the city outside changes every day.

**Demo:** https://kuonick03082.github.io/agent-office/ · **Status:** Prototype · All data in this repository is fictional.

![The office with its city outside](assets/portfolio/og.png)

## Overview

I run several side projects at once, and each keeps a short status file. A list of status files is hard to read at a glance. This turns them into a place: walk past a desk and you see what that project is doing, who is working on it and what is waiting.

## My role

I designed the office, the characters and the panels, and chose between layout and character options from sketches (`sketches/`). AI coding agents wrote most of the code. I checked each change in the browser.

## Features

- An office with camera presets (office, top-down, low angle, follow a person) and zoom, and agents that walk between desks
- Panels for each place: today, next steps, filters
- Lighting that follows the time of day, and a different city and weather each day
- Bottom sheets on phones, keyboard focus styles, and an English and Chinese interface
- A message instead of a blank page when WebGL isn't available

## Design and development

- **One file to share.** `build.py` inlines every script and model into a single HTML file of about 2.9 MB, so the demo can be hosted anywhere. `docs/index.html` is that file.
- **A check before publishing.** The build scans the output for a list of private words and fails if it finds one. This repository ships a placeholder list in `tools/leak_words.txt`.
- **Models.** Characters and furniture are KayKit models, packed as base64 so the page needs no extra requests.

## Tech stack

Three.js r128 · vanilla JavaScript · Python build script

## Getting started

```
python build.py --portfolio
python -m http.server 8766 --directory dist/portfolio
```

Then open http://localhost:8766/. The build needs Python 3 and no other packages.

## Project status

Prototype. Known gaps: Three.js is an old release (r128), several files are over 1,000 lines, there are no automated tests, and the scene keeps rendering when the tab is hidden. Code comments and the development interface are partly in Chinese.

## Credits

Characters and furniture: [KayKit](https://www.kaylousberg.com) Adventurers and Furniture Bits by Kay Lousberg, CC0 (licenses in `assets/kaykit/`). 3D rendering: [Three.js](https://threejs.org).
