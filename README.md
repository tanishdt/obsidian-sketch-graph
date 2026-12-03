# Sketch Graph for Obsidian

Draw and label graphs with your mouse, inside your notes.

## Install
1. Create the folder `<your vault>/.obsidian/plugins/sketch-graph/` and download `main.js`, `manifest.json` and `styles.css` into it.
   (`.obsidian` is a hidden folder. On Mac press Cmd+Shift+. in Finder.)
2. In Obsidian: Settings > Community plugins > turn off Restricted mode, press refresh, enable **Sketch Graph**.

## Use
Command palette (Ctrl/Cmd+P) > **Sketch Graph: Insert graph into note**. Then press **Edit graph** (or double-click the graph).

For Canvas, add that note to the canvas (click the card first, then press Edit graph).

## Drawing
| Key | Tool | How |
|-----|------|-----|
| P | Point | Click, type the name, Enter |
| L | Line | Click start and end, or drag |
| A | Arrow | Same as line |
| C | Curve | Click each bend, Enter or double-click to finish |
| D | Pen | Freehand |
| T | Text | Click and type |
| V | Select | Drag to move, double-click to rename, drag labels to reposition |
| E | Erase | Click to delete |

- G toggles snapping (points, line intersections, half grid steps).
- Lines that start or end on a point stay attached when you move it.
- Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Delete removes the selection.
- **Axes** sets title, axis names, ranges, grid and numbers. In Select mode you can double-click an axis name to change it.
- Closing the editor saves. **Discard** throws the changes away.

## Storage
Each graph is plain text in a `sketchgraph` code block, so it syncs and versions like any note.
