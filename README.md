# Sketch Graph for Obsidian

Draw and label graphs with your mouse, inside your notes.

## Install

### Recommended: BRAT
[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs the plugin straight from GitHub and can keep it updated.

1. In Obsidian: Settings > Community plugins > turn off Restricted mode > Browse, then install and enable **BRAT**.
2. Open the command palette (Ctrl/Cmd+P) and run **BRAT: Add a beta plugin for testing**.
3. Paste `https://github.com/tanishdt/obsidian-sketch-graph`, choose the latest version if asked, and click **Add plugin**.
4. Check that **Sketch Graph** is enabled under Settings > Community plugins.

### Manual
1. Create the folder `<your vault>/.obsidian/plugins/sketch-graph/` and download `main.js`, `manifest.json` and `styles.css` into it.
   (`.obsidian` is a hidden folder. On Mac press Cmd+Shift+. in Finder.)
2. In Obsidian: Settings > Community plugins > turn off Restricted mode, press refresh, enable **Sketch Graph**.

## Use
Command palette (Ctrl/Cmd+P) > **Sketch Graph: Insert graph into note**. Then press **Edit graph** (or double-click the graph).

For Canvas, add that note to the canvas (click the card first, then press Edit graph).
<img width="1072" height="846" alt="image" src="https://github.com/user-attachments/assets/8a472a7c-1fc3-4160-9181-909f2c9f314b" />


## Drawing
| Key | Tool | How |
|-----|------|-----|
| P | Point | Click, type the name, Enter |
| L | Line | Click start and end, or drag |
| A | Arrow | Same as line |
| C | Curve | Click each bend, Enter or double-click to finish |
| F | Fill | Click each corner of an area, then click the first corner again or press Enter |
| D | Pen | Freehand |
| T | Text | Click and type |
| V | Select | Drag to move, double-click to rename, drag labels to reposition |
| E | Erase | Click to delete |

**Add a shape:** Open **Shapes** in the drawing toolbar and choose Circle, Square, Rectangle, Ellipse, Triangle, or Diamond. Drag out the shape, or tap/click two opposite corners. Circles and squares lock equal width and height when drawn or resized. Shapes are anchored in graph coordinates, so later axis scale changes can stretch them.

- In **Select** mode, click a shape’s outline and drag to move it. Drag a corner handle to resize it, or double-click the outline to add a label. Shapes use the existing colour, dashed outline, Undo, and Erase controls.
- Rotate any text or label to any angle: in Select mode click it, then drag the round handle (hold Shift for 15° steps), or press `[` / `]` (15°, with Shift 1°). `0` resets.
- In Select mode, Shift+click selects several items. Drag, recolour, rotate or Delete them together. Ctrl/Cmd+A selects all.
- While typing, Enter finishes and Shift+Enter starts a new line.
- **Copy** on a graph copies it so you can paste it into any note. **Duplicate** adds a copy right below it.
- To resize a graph in a note, drag the triangle at its bottom-right corner. Double-click it to return to full width.
- The editor opens in Select mode. Esc ends the shape you are drawing (you stay in that tool); press again for Select mode, and again to close.
- **Delete** on a graph removes it from the note after a second click to confirm.
- G toggles snapping (points, line intersections, half grid steps).
- Lines that start or end on a point stay attached when you move it.
- Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Delete removes the selection.
- **Axes** sets title, axis names, ranges, grid and numbers. In Select mode you can double-click an axis name to change it.
- Closing the editor saves. **Discard** throws the changes away.

## Storage
Each graph is plain text in a `sketchgraph` code block, so it syncs and versions like any note.

## Author
Tanish Vijayvargiya, [tanish.digital](https://tanish.digital)

## Usage guide

[Draw and label graphs](https://tools.tanish.digital/blog/obsidian/obsidian-sketch-graph/draw-and-label-graphs/). Walks through building and labeling a graph in a note.
