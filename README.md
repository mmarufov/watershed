# Watershed

Sculpt a landscape and watch rivers respond. The simulation runs locally in a WebGL 2 browser. It needs no API key or backend.

![An alpine valley with a braided river and live water coverage](docs/watershed.png)

## Run

Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm test` for the numerical and replay tests, or `npm run build` followed by `npm run preview` for the production build.

## Try a dam break

1. Start in Alpine valley. Press Space to pause, then 2 to raise terrain.
2. Paint a ridge across the central river below the fork. Resume and switch to Flow to see where the water goes. Blue indicates still water, cyan to orange indicates increasing discharge.
3. Press 3 and dig a breach. Use Rewind to return to the intact dam. Resume from that moment to test another breach. The sliders keep their current values.
4. Use Snapshot for a PNG or Export GLB for a static natural-color mesh. Tree rendering in exported models requires a viewer supporting `EXT_mesh_gpu_instancing`. The GLB approximates the shaders with vertex colors.

Other controls include 1 for orbit, 4 for smoothing, 5 to pour, and Z to undo a stroke. The camera supports drag and wheel or pinch. Restart regenerates the same seed with current settings. New terrain randomizes the seed. Both clear edits and history. State is held in memory and disappears on reload.

## Model

- **Terrain** uses seeded, domain-warped ridged noise and carved channels on a 160 × 160 grid. Every preset starts with primed channels and 340 warm-up steps.
- **Hydrology** advances at 30 fixed steps per simulated second. Each adjacent pair shares a signed flow driven by the water surface difference and damped by drag. Each donor caps its combined outflow before moving water and sediment into fresh buffers. Submerged boundary cells exchange water and sediment with the sea. Rain, springs and brushes add external inputs.
- **Erosion** exchanges material between the bed and the transported load according to a velocity-dependent capacity. All distances use map-width units. This is a qualitative model for exploration. It has no calibration against real watersheds, infiltration, groundwater or evaporation.
- **Rewind** stores one full snapshot per simulated second for up to a minute, including both momentum components. Up to 20 pre-stroke states support undo. Playing or drawing in the past discards later history.
- **Coverage** measures the fraction of grid cells deeper than 0.00075 map widths, including the sea. The chart samples twice per simulated second and scales to the recent range.
- **Rendering** uses Three.js, custom GLSL terrain and water shading, instanced firs and cutaway walls. Surface glints are stylized. Use Flow to inspect the solver's normalized discharge signal.
