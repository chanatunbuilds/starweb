# Starweb

A minimalist dark-space real-time grand strategy / galaxy-conquest game built with HTML5 Canvas, vanilla JavaScript, and a tiny Python backend for cross-browser auto-saving.

## Features

- **Procedural Galaxy (`GALAXY_CONFIG`)**: Asymmetric, swirling star web (~570 systems by default, adjustable `150–900`) with a soft multi-octave nebula glow, MST + pruned Gabriel hyperlanes, skewed local clusters, and strategic chokepoints.
- **12 Empires + Tribes**: Play as **Alpha** against 11 AI empires (**Bravo–Lima**, Easy/Normal/Hard), plus severely nerfed dark-grey **Tribes** (capped at 60 ships) that buffer early borders and reward absorption bounties.
- **Choose Your Spawn**: Click any star system on the zoomed-out galaxy map to found your capital.
- **Fog of War & Stellaris-Style Borders**: Full galaxy web is always visible; ship counts and translucent territory borders show for your systems and neighbors, while foreign capitals remain visible.
- **Empire Ethics**: Pick from **Militarist**, **Mercantile**, **Defensive**, **Expansionist**, or **Technocrat** — each with distinct bonuses and tradeoffs.
- **4-Path × 5-Tier Tech Tree**: Research **Military**, **Logistics**, **Industry**, and **Innovation** (1 active slot, accelerated `+25%` per **Research Center**). Innovation unlocks 5 new buildable structures.
- **Autonomous Militrade Fleet**: Convert ships + credits into patrol units that automatically patrol a 2-jump radius, raiding enemy convoys and defending yours with a `2×` defense bonus.
- **Economy & Buildings**: Free ship production paired with a separate credit economy driven by Trade Posts, long-distance trade convoys (max 2 outbound per post, 3 for Mercantile), treasury interest, capture bounties, dynamic building cost scaling, and per-second upkeep.
- **Stellaris-Style Warp Gates**: Expensive, timed construction (`25s`), instantly teleporting fleets and supply lines between any two owned Warp Gates.
- **Auto-Save (Host + Browser)**: Saves every 10 seconds and on tab close to `save.json` via `server.py` (plus `localStorage` fallback) so you can resume on any device.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / Arrow keys / Right-drag | Pan camera |
| `R` / `F` / Mouse wheel | Zoom in / out |
| Left-click / `Shift`+click | Select / multi-select systems |
| Drag **Top → Bottom** | Box-select all owned systems |
| Drag **Bottom → Top** | **Snip mode** (selects owned systems with `≥20` ships or an active supply line) |
| `Z` | Deselect all |
| `Q` / `E` (hover target) | Send ships (multi-hop friendly paths & Warp Gate teleports) |
| `T` / `G` | Adjust send percentage (`10%–100%`) |
| `0`–`9` / `Backspace` | Type exact ship send count |
| `C` (hover target / empty) | Set multi-hop supply line / clear supply lines |
| `1`–`5` | Build Artillery, Shipyard, Trade Post, Warp Gate, Research Center |
| `M` | Convert ships into autonomous Militrade units (`15 Cr / ship`) |
| Click top-left minimap | Jump camera to location |

## Running Locally

```bash
python3 server.py 8000 127.0.0.1
```

Then open `http://127.0.0.1:8000` in your browser.

## Running Over Tailscale

```bash
./serve-tailscale.sh 8000
```

Binds `server.py` strictly to your Tailscale IPv4 interface and prints both IP and MagicDNS URLs so you can play and resume saves from any device on your tailnet.
