# Hillside Paddy Sluices

**Version:** `1.0.0`

A 2D HTML5 Canvas strategy-stealth puzzle game set across nine terraced monsoon hillsides. Rotate optical prism stalks to align periscope beams and reveal safe paths, rotate wooden sluice gates before rising runoff floods corridors, adapt to 90° clockwise gravity shifts every 5 actions, and slip past patrolling sentries to reach each terrace exit.

---

## Core Gameplay & Features

- **9 Progressive Terraced Levels**: Distinct terrace layouts, obstacles, sluice channels, prism/periscope networks, patrol routes, and escalating monsoon intensity (`Cloudbreak Ridge` through `Grand Monsoon`).
- **Optical Prism & Periscope Vision**: Rotate crystal prism stalks (`90°` clockwise) to redirect periscope sightlines across terraces, revealing safe corridors and hidden bridges (`VisionSystem`).
- **5-Action Clockwise Gravity Cycle**: Every 5 prism or sluice actions, gravity rotates `90°` clockwise (`Down → Left → Up → Right`), redirecting channel flow direction, shifting movable crates cleanly without overlap, and displaying a clear pre-shift HUD and canvas warning.
- **Monsoon Runoff & Overflow Physics**: Water drains safely through gravity-aligned sluice gates; misaligned channels back up, flood nearby corridors, and trigger `GAME_OVER` if total water level reaches `100%` (with high-runoff warnings at `70%+` and `85%+`).
- **Stealth & Responsive Movement**: Move smoothly along revealed safe corridors using keyboard, mouse, or touch controls while avoiding sentry body collisions and directional lantern danger cones.
- **Scoring, Star Ratings & Persistence**: Earn base completion points plus action-efficiency, stealth/water-avoidance, and time bonuses (`1–3 ★` per level, `-150` pts failed-attempt penalty), automatically persisted to `localStorage`.
- **Procedural Monsoon Audio**: Built-in Web Audio calm monsoon rain and pentatonic ambience, water flow bed, and cooldown-protected UI/gameplay SFX with HUD mute toggle and independent Music / SFX volume sliders.
- **Desktop & Mobile Responsive UI**: Fixed `1280 × 720` logical board scaled dynamically with DPR awareness for portrait and landscape viewports, `localStorage` one-time tutorial (`How to Play`), confirmation dialogs for mid-run restarts/menu exits, and clean `PAUSED` / `LEVEL_COMPLETE` / `GAME_OVER` overlays.

---

## Controls

| Action | Desktop (Mouse & Keyboard) | Mobile / Touch |
| --- | --- | --- |
| **Select Prism Stalk** | Click prism or press `Q` / `E` / `[` / `]` / `1–9` | Tap any prism stalk |
| **Rotate Selected Prism (`+90°` CW)** | Click prism or press `R` / `Space` / `Enter` | Tap prism stalk |
| **Rotate Wooden Sluice Gate** | Click sluice gate | Tap sluice gate |
| **Move Character** | `WASD` / `Arrow Keys` or click a safe corridor | Tap or drag along revealed safe corridors |
| **Pause / Resume** | `P` / `Esc` or HUD `Pause` button | HUD `Pause` button |
| **Audio Mute & Volume** | HUD `Sound` button & sliders icon | HUD `Sound` button & sliders icon |

---

## Running Locally

**Hillside Paddy Sluices** has zero build steps and zero external runtime dependencies.

### Option 1 — Open Directly in Browser
1. Clone or download this repository.
2. Open `index.html` directly in any modern browser (Chrome, Edge, Firefox, or Safari).

### Option 2 — Serve Over a Local Static Server
Serve the project root directory with any static HTTP server, for example:
- **VS Code Live Server**: Right-click `index.html` → **Open with Live Server**.
- **Node (`serve`)**: `npx serve .`
- **Python**: `python -m http.server 8080` (then open `http://localhost:8080`).

---

## Project Structure

```text
.
├── index.html          # Viewport, HUD bar, game canvas stage, menus & modal overlays
├── style.css           # Monsoon theme, responsive portrait/landscape HUD & overlay styles
├── README.md           # Project overview, controls, setup, and architecture notes
└── src/
    ├── constants.js    # Version (1.0.0), canonical states, gravity vectors, palette
    ├── levels.js       # 9 unique terraced levels, channels, prisms, sentries & objectives
    ├── scoring.js      # Score breakdown, failure penalty, and 1–3 star calculation
    ├── state.js        # GameStateManager + localStorage progress & audio persistence
    ├── audio.js        # Zero-dependency Web Audio monsoon music, water bed, and SFX
    ├── collision.js    # Walkable terrain containment, crate sliding & sentry detection
    ├── vision.js       # Periscope ray-casting, prism redirection & corridor revealing
    ├── water.js        # Gravity-driven runoff simulation, sluice alignment & splashes
    ├── board.js        # Entity simulation coordinator & level completion evaluation
    ├── renderer.js     # DPR-aware Canvas 2D renderer with offscreen backdrop caching
    ├── ui.js           # HUD metrics, level selector, tutorial, audio & confirm dialogs
    ├── game.js         # Top-level frame loop, input listeners & state orchestration
    └── main.js         # Bootstrap entrypoint
```
