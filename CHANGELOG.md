# Changelog

## Unreleased

Features
- glTF files with KTX2 / Basis Universal textures (`KHR_texture_basisu`, e.g. from gltf-transform) now load. Textures are transcoded to whatever the GPU supports, and the Info box shows each texture's format, e.g. `KTX2 ETC1S → BC7` (#2).
- Crossfade preview between animation clips: choose a clip to blend into, the fade length and whether to sync the clips' phase (walk ↔ run). The preview plays both clips with the fade in between and loops; scrubbing, stepping and notes work through it (#5).
- New example model, `models/crate_ktx2.glb`, with an ETC1S base colour and a UASTC normal map.
- Before / after comparison for notes: *Compare* on a note (or V) restores its view and overlays the original screenshot on the live render with a draggable divider, lined up even when the window size changed (#1).
- Draw on note screenshots: arrow, ellipse and freehand tools with a choice of colours and undo. Drawings are stored as vectors in the note, burned into its screenshot, shown over the viewport on *Go to view*, and listed with coordinates by `asset-review notes` (#3).
- Animated GIF and WebP play in Safari and Firefox too. Built-in decoders read them in every browser (frames identical to Chrome's), replacing Safari's own decoder, which loses transparency. The Info box shows the decoder used (#8).
- New examples: `sprites/beacon.gif` and `sprites/beacon.webp`, with partial frames, transparency and disposal.
- Create a sheet JSON for sprite sheets that don't have one: *Create sheet JSON…* in the Layout section (or `asset-review sheet`) describes the grid, timing and named animations and writes `name.json` beside the image in Aseprite's format, so the sheet animates here and loads in engines. An existing JSON is only updated after confirming (`--force` in the CLI), keeping keys it doesn't write (#11).
- `pnpm screenshots` regenerates the README screenshots from the examples with Playwright, so they stay current after UI changes (#9).

Fixes
- An image now reloads when a sheet JSON appears beside it, instead of only after selecting another asset and coming back.
- A note's markers stay on the spot they marked when the window is a different size from when the note was written.
- The file-change stream test was still flaky after 0.2.0: it dropped stream reads that timed out, losing the event it was waiting for. It now keeps one read pending.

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
