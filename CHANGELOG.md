# Changelog

## 0.5.1

Changes
- The npm package's homepage is now https://hexbitstudios.com/apps/asset-review.

## 0.5.0

Changes
- **The viewport toolbar fits on one row.** Its controls come in groups (camera, look, display, overlays) that wrap as whole groups instead of breaking apart, so a narrow window gets two tidy rows instead of a column of dropdowns. With both side panels open, everything fits on one row in a 1280 px window. The camera-view picker, the screenshot button and the toggles are compact icon buttons whose tooltips give the name, the shortcut and what they do. The background picker shows a swatch and the pixelate picker shows its divisor (*÷4*). When the toolbar is narrow (about 46rem), Bloom, Grid, Human and Skeleton fold into one *Overlays* menu that shows how many are on.
- **Theme, project settings and help moved next to the project name** at the top of the asset list, since they're about the app, not the viewport. *Collapse / expand all folders* moved to the bottom of the list (it was easy to mistake for a close button), and the footer reads *15 assets* or *3 of 15 assets*.
- **Quieter asset rows.** Unreviewed assets show a faint ring instead of a grey dot, so *needs work* (amber) and *approved* (green) stand out. The filter toggle is now labelled *Open notes*. In the inspector, the selected *Unreviewed* button is neutral grey instead of magenta.
- **Note cards separate looking from answering.** *Go to view* and *Compare* sit together; the reply box and the status buttons sit in the card's footer, with the expected next step marked (*Looks good, resolve* in green). Dates are shorter (*Dec 9, 2026, 6:11 AM*, the full time on hover). An empty Notes tab explains how to leave a note, has a *New note* button, and offers *Show N closed* when only resolved notes are hidden.
- **The timeline fits on one row** in a 1280 px window. *Loop* and *In place* are icon toggles (with **R** still toggling in place), the crossfade picker is an icon until a target clip is picked, and the readout shows frames and fps (`f8 / 25 @24fps`), with the exact time on hover.
- **Shortcuts (?) are grouped** into Review, Playback, Camera, Look and App, in two columns, with each key shown as its own key cap.
- Toasts appear at the top of the viewport, clear of the timeline and the note banner.
- **Two real models in the examples**, both CC0: Quaternius's robot (`robot.glb`: skinned, 14 clips, face morph targets) and Poly Haven's brass lantern (`lantern.glb`: PBR textures, transmissive glass). The README screenshots use them. Credits are in `examples/models/CREDITS.md`.

Fixes
- Clicking the Inspect / Notes tabs no longer leaves them focused. Chrome drew its keyboard focus ring after a mouse click, and the focused tab took ← → (switching tabs instead of stepping frames).

## 0.4.0

Features
- **Folders in the asset list collapse.** Click a folder's name to collapse or expand it, or use the button next to the project name to collapse or expand all of them. A collapsed folder shows how many assets and open notes it holds, and is marked when it hides the selected asset. **↑↓ / J K** skip collapsed folders, and opening an asset from a note or a link expands its folder. The app remembers which folders are collapsed for each project. While you type in the filter box, every folder opens so you see all matches.
- **Project settings in the app.** The gear button in the toolbar edits `review.config.json`: name, default author, texel density, pixels per unit, units per metre and ignored folders. It can also remove saved lighting presets and bloom, which brings back the built-in values. Saving writes only the settings you changed and keeps any other keys in the file, and the asset list updates straight away when the ignored folders change. The server now checks every config value it writes and refuses bad ones: numbers that aren't positive, and ignore entries that leave the project.

## 0.3.3

Fixes
- **Vertices are counted once when a mesh's primitives share them.** A glTF mesh with several materials comes in as one three.js mesh per primitive, and when the primitives draw from one vertex buffer (as a character creator writes a character: one mesh, a primitive per part), that buffer was counted once for each primitive. A character with 4,375 vertices and 12 materials showed 52,500.
- **Texel density rows of an unnamed mesh are named after their materials.** Such a mesh's primitives came in as `mesh_0`, `mesh_0_1`, … and are now listed as `mail_surcoat`, `longsword`, …, which says which part each is. Meshes with names of their own keep them, and names that repeat are numbered. A note written about one of the old `mesh_0_…` rows keeps its text, but the renamed row's badge no longer links to it.

## 0.3.2

Fixes
- **Ctrl-C and SIGTERM stop the server right away.** `asset-review` could refuse to quit, and a second Ctrl-C did nothing. It waited for every open request to finish, including a Blender conversion or upload still in progress. On macOS, it also waited for the file watcher to close, which blocks Node for seconds per watched folder when the system's file-events service is busy, and no signal can be handled meanwhile. Stopping now closes the port and every open connection (including the live-update stream a viewer tab keeps open), stops any running Blender conversion, prints `asset-review: stopping…` and exits with code 0 without waiting for the watcher, which exits with the process anyway. If stopping ever takes more than 2 seconds it exits anyway (code 1), and a second Ctrl-C exits at once (code 130). Only this process is affected: other `asset-review` instances keep running.
- `--dev` handles Ctrl-C and SIGTERM the same way. Ctrl-C used to kill it without cleanup, and SIGTERM took as long as the production server.

## 0.3.1

Features
- **`unitsPerMetre` in review.config.json** for projects not authored in metres (32 for a Quake-style game, 100 for centimetres). Models are scaled to metres on load, so size, texel density, the grid and the 1.75 m human read correctly, and the Info box adds the size in the project's own units. Not applied to `.vox`; when set, FBX is no longer guessed to be in centimetres.

## 0.3.0

Features
- **Before / after comparison.** *Compare* on a note card (or V while viewing a note) restores the note's view and lays its original screenshot over the live render, split by a divider you can drag (or move with the arrow keys): before on the left, now on the right. The screenshot is placed the way the camera scales, so it lines up even when the window is a different size from when the note was written: 3D views fit by height, sprite and stack views keep their pixel size (#1).
- **Draw on note screenshots.** The note dialog has arrow, ellipse and freehand tools in five colours, with *Undo* (⌘/Ctrl+Z). Drawings are stored as vectors in the note (`strokes`, in the same 0–1 coordinates as markers), burned into the marked screenshot (the clean one stays untouched), drawn over the viewport on *Go to view*, and listed with their coordinates by `asset-review notes` so agents can read them (#3).
- **Crossfade preview between clips.** The timeline's *blend…* menu picks a clip to fade into, with a fade length and *sync* (keep both clips at the same point in their cycle, for walk ↔ run). The preview plays the first clip once, fades, plays the second once and loops, with the fade marked on the scrub bar. Scrubbing, frame steps, pausing and notes work anywhere in the blend, and *Go to view* restores it (#5).
- **Create a sheet JSON for sheets without one.** *Create sheet JSON…* in the Layout section describes a sprite sheet: grid by columns × rows or frame size, margin and spacing, frame count (trailing empty cells are skipped), fps with per-frame durations, and named frame ranges with a direction, with numbered cells and a live preview of each animation. Saving writes `name.json` beside the image in Aseprite's format, so the sheet animates here and loads in Phaser, PixiJS and other Aseprite-JSON readers. It starts from the current grid layout, so converting one is a click. An existing JSON is only updated after you confirm, and keeps the keys this doesn't write. CLI: `asset-review sheet sprites/chip_spin.png --cols 8 --fps 12 --tag spin:0-7,half:0-3:pingpong` (`--force` to update) (#11).
- **Animated GIF and WebP in every browser.** They used to animate only in Chromium. Built-in decoders now read them everywhere, with per-frame timing, transparency and partial-frame updates: frames match Chrome's own decoder pixel for pixel, while Safari's decoder loses transparency and mis-draws partial frames. The Info box names the decoder (#8).
- **KTX2 / Basis Universal textures in glTF.** Files using `KHR_texture_basisu` (e.g. from gltf-transform) now load; textures are transcoded to whatever the GPU supports, and the Info box shows how each one is stored, e.g. `KTX2 ETC1S → BC7` (#2).
- New examples: `models/crate_ktx2.glb` (ETC1S base colour, UASTC normal map), and `sprites/beacon.gif` / `beacon.webp` (partial frames, transparency, both disposal modes).
- `pnpm screenshots` regenerates the README screenshots from the examples with Playwright, so they stay current after UI changes (#9).

Fixes
- An image reloads when a sheet JSON appears beside it, instead of only after selecting another asset and coming back.
- A note's markers stay on the spot they marked when the window is a different size from when the note was written.
- The file-change stream test was still flaky after 0.2.0: it dropped stream reads that timed out, losing the event it waited for.

## 0.2.0

Features
- **Morph targets (shape keys).** Models with morph targets get a *Morph targets* section in the inspector: a 0–1 slider per target, grouped per object, and *Reset all* back to the weights stored in the file. A mesh exported with several materials (several glTF primitives sharing one set of targets) shows as a single object. The Info box counts the targets. Notes record any weights you changed (`view.morphs`), so *Go to view* restores the exact shape. When the current clip animates some weights, those objects are tagged *animated by <clip>*, since the clip overrides their sliders (#4).
- **Bloom saved to the project.** Bloom now works like lighting: edits are kept in your browser (*edited*), *Save to project* writes them to `review.config.json` under `bloom` as the default for everyone reviewing the folder (*project*), and *Revert* drops your edits. Editing the file by hand applies live. Notes record the bloom in effect (`view.bloomValues`) (#6).
- **Rename lighting presets.** Custom presets have a *Rename* button. A preset saved to the project is renamed in `review.config.json` too, in one write, and stays selected. Names that clash with another preset or a built-in are refused; changing only the case is allowed (#7).
- New example model, `models/slime.glb`: a body with squash / stretch shape keys driven by a *bounce* clip, and a two-material face with blink / look / wide shape keys to pose by hand. Built by `scripts/blender/slime.py` (`pnpm fixtures`).

Fixes
- Inspector sliders now have accessible names, so screen readers announce what each one controls (the label was on the slider track instead of the thumb).
- Saved bloom values that were never edited (still the old defaults) are cleared on upgrade, so a project's `bloom` setting takes effect. Values you did change are kept as your browser's edits.
- The file-change stream test no longer fails at random on slow machines.

## 0.1.1

Fixes
- *Updated since* now compares the asset's contents instead of its modified time, so re-saving or re-exporting an identical file no longer flags its notes. Notes written with 0.1.0 keep the old check.
- Notes on assets that were moved or deleted no longer vanish: they're tagged *asset missing*, listed under *missing assets* in the asset list, and flagged in `asset-review notes`.
- Large projects: generated engine and build folders are skipped by default (Godot `.godot` / `.import`, Unity `Library` / `Temp` / `Logs` / `obj`, Unreal `Intermediate` / `Saved` / `DerivedDataCache` / `Binaries`, `build`, `out`, and common tooling folders).
- CI now runs on Windows and macOS as well as Linux; line endings are normalised so Windows checkouts behave the same.

## 0.1.0

First release.

- Review 3D models (glb, gltf, fbx, obj, vox, and .blend via a local Blender), sprites, sprite sheets (Aseprite / TexturePacker / PixiJS JSON), grid strips, animated GIF/WebP, sprite stacks, direction sheets and native .aseprite files.
- Screenshot notes: press N for a capture with a cursor marker, or note any inspector Info row. Notes, replies and statuses are plain files in `.review/`, meant to be committed.
- CLI for agents and terminals: `notes`, `reply`, `status`; `init` to set a project up.
- Model animation playback with frame-rate detection and an in-place root-motion lock; sprite frame playback with Aseprite tag directions; stack turntable.
- Lighting presets (studio, day, night, neon night, flat) that can be edited, saved to the project, or extended with your own; HDR bloom; camera orbit; texel density and model stats.
- shadcn/ui interface with resizable panels, collapsible inspector sections, light and dark themes, and rem-based sizing that follows the browser font size.
