# Sketch Graph for Obsidian

**Draw editable diagrams and graphs directly in your Obsidian notes.**

Make a two- or three-set Venn diagram for probability, sketch a flow with boxes and arrows, or draw and label a graph without leaving your note. Choose a shape, drag or tap to place it, and edit it again whenever you need to. Your drawing stays in your Markdown note.

[Quick start](#quick-start) · [Charts from data](#charts-from-data) · [Editable chart templates](#editable-chart-templates) · [Venn diagrams](#venn-diagrams) · [What you can draw](#what-you-can-draw) · [Install](#install)

## Latest release

[1.14.0](https://github.com/tanishdt/obsidian-sketch-graph/releases/tag/1.14.0)

- **Derivatives:** 70 editable templates organized under Insert Charts → Derivatives → eight categories. Includes separate call/put buyer and seller, payoff versus profit, forwards, futures, swaps, valuation, parity, binomial trees, and optional strategies. All templates are editable, support group movement, resizing, copy/paste and undo.

- **Proportional resize:** Select any individual element or press Ctrl/Cmd+A to select the whole drawing. Drag any of the four square handles to scale positions, shapes, text, stroke sizes and spacing together. The opposite corner remains fixed; drag the group interior to move, or use the round handle to rotate. Undo restores the original sizing.

- **Selection move:** Drag any selected object or the empty area inside the selection outline to move the entire group. The round handle rotates only; Undo reverses either operation. Shift-click still adjusts the selection.

- **Hotfix:** Restores Edit graph on Obsidian versions with a read-only Modal document getter. The editor now uses its own document reference and safely closes without saving if initialization fails. All 1.13.0 features are retained.

- **Linear regression:** 20 editable templates covering fitted lines, residuals, model assumptions, outliers, intervals and functional forms.
- **Insert Charts** now has nested Distribution curves and Linear regression menus; hover with a mouse or tap on mobile.
- **Arrow** contains straight, curved, double-headed, and double-headed curved arrows.
- Select any group of graph elements, then copy/paste with Ctrl/Cmd+C and Ctrl/Cmd+V, or use Duplicate (Ctrl/Cmd+D). Drag the circular rotation handle to rotate the group; hold Shift for 15° increments.

Existing graph blocks, data charts, Venn diagrams, separate axis increments, infinity labels, lasso selection and label controls remain supported.

## Quick start

1. In an editable note, open the command palette and run **Sketch Graph: Insert graph into note**.
2. Click **Edit graph**. Choose **Shapes**, **Pen**, or a graphing tool from the toolbar.
3. Add labels with **Text**, or double-click a shape to label it. Choose **Save** to keep the drawing in the note.

### Editable chart templates

In **Edit graph → Insert Charts**, choose **Vertical bars**, **Horizontal bars**, or **Histogram**. This adds starter bars or bins as separate shapes on the graph's existing axes, with the first shape selected. Drag inside a bar to move it, or select it and drag a corner handle to resize it. Use **Undo** once to remove the whole insertion. These are hand-editable drawings; use **Generate Charts** when the bars should be calculated from data.

### Linear regression templates

Open **Insert Charts → Linear regression**. Select a diagram from the nested menu:

| Topic | Templates |
| --- | --- |
| Relationship and fit | Positive, negative and no linear relationship; strong and weak fit (R²); OLS fitted line and residuals |
| Assumptions | Homoskedastic and heteroskedastic regression; residuals versus fitted values (constant variance, fan shape, curvature); residuals over time (serial correlation and no visible pattern); normal and heavy-tailed Q–Q plots |
| Inference and diagnostics | Outlier/influential observation; 95% confidence band for the mean and wider prediction band |
| Functional forms | Log-linear, linear-log and log-log on the original scale |

The starter data are illustrative, not market data. The OLS line, R² and interval bands are computed from the inserted sample, but the template is made of ordinary editable drawing elements. It does **not** refit automatically as you move points. Use the example for concept diagrams rather than a statistical calculation on your own dataset. Every inserted element is selected as a group, so you can move, rotate, copy or duplicate it right away.

![Regression submenu shown in a disposable browser test of the editor](docs/regression-menu.webp)


### Derivatives templates

Open **Edit graph → Insert Charts → Derivatives**. Hover over a category with a mouse, or tap it on mobile. Each template inserts an editable group with its own axes, legend and illustrative values.

| Category | What is included |
| --- | --- |
| Options (10) | Long and short calls and puts, separate payoff and profit, break-even, comparisons and moneyness |
| Forwards (12) | Long/short, hedge, spot/forward relationships, FX parity, cost of carry, mark-to-market and FRAs |
| Futures (8) | Buyer/seller, comparison, convergence, daily settlement and margin calls, rate pricing and convexity comparison |
| Swaps & credit (7) | Fixed payer/receiver, net payments, swaps vs FRAs, spot/forward/par curves, CDS |
| Option valuation (8) | Time value, underlying, strike, volatility, maturity, and European no-arbitrage bounds |
| Replication & parity (11) | Protective put, fiduciary call, synthetic positions, put–call forward parity, credit exposure and equity/debt |
| Binomial model (4) | One-period stock, call, put and riskless hedge diagrams |
| Option strategies (10) | Covered call, spreads, straddles, strangles, butterfly, iron condor, collar (supplementary, not represented as Level I requirements) |

**Payoff is not profit.** For individual options, the dashed line is terminal payoff before premium, the solid line is profit including the illustrative premium (ignoring financing and fees), and the green dot marks break-even. Charts use example parameters, not actual investment pricing. Option valuation plots use an illustrative European, no-dividend model; the time-to-maturity comparison sets the interest rate to zero to avoid implying that all European puts increase monotonically with time.

![Derivatives category menu (isolated Chromium editor test)](docs/derivatives-menu.webp)

![Long call: payoff and profit at expiry](docs/derivatives-call.webp)

All lines, point markers, labels and other primitives are independently editable. Drag the selected group to move it, use the corner handles to resize it, drag the circular handle to rotate it, or copy/duplicate it. Undo once removes the template. The chart is intentionally not a live financial calculator: changing its text or moving a line does not recalculate the rest. In an empty drawing, the background axes are hidden so the template's own axes are legible; inserting into an existing graph preserves the existing axes and items. To remove background grid/axes, use **Axes**. Source alignment and assumptions: [CFA derivatives coverage](docs/CFA-derivatives-charts.md).

## Venn diagrams

1. From **Shapes**, choose **Venn diagram (2 sets)** or **Venn diagram (3 sets)**. Drag a rectangle around the area you want, or tap/click two opposite corners.
2. The overlapping circles come with translucent fills and labels **A**, **B**, and **C** as needed. In **Select** mode, double-click a set label to rename it. Use **Text** to annotate an overlap with a count, example, or probability.
3. Drag an outline to move the whole diagram. Drag a corner handle to resize it. For a diagram without graph paper, open **Axes** and turn off its **Axes** checkbox; switch it back on to restore the background.

![SketchGraph note preview with two overlapping sets on the left and three on the right](docs/venn-diagrams.webp)

## Charts from data

In **Edit graph → Generate Charts**, choose a chart, paste the values, and see the preview before adding it. Use **Select** to move or resize the chart. Double-click it (or choose **Edit chart data**) to edit the numbers later. Each chart has its own axes; for a clean background, turn off the sketch's grid and axes in **Axes**.

### Bell curves, skewness, and kurtosis

The **Insert Charts** menu has a nested **Distribution curves** submenu; **Generate Charts** retains its distribution group: **Normal bell curve**, **Left-skewed**, **Right-skewed**, **High-kurtosis**, and **Low-kurtosis**.

- **Insert Charts** drops in an editable curve on your sketch. Drag its outline to move it, or drag a corner handle to resize it. Recolor it like any other shape.
- **Generate Charts** plots a probability density from the **mean** and **standard deviation** you enter, without requiring raw data. It has a live preview and its own axes. Choose **Edit chart data** to change those parameters later.
- The skew labels refer to tail direction. The kurtosis presets illustrate heavier versus lighter tails at the same standard deviation; they use a standardized Student’s t distribution (5 degrees of freedom) and a bounded biweight distribution, respectively. The preview shows four standard deviations on either side of the mean.

| Chart | What to enter |
| --- | --- |
| Vertical and horizontal bars, pie | One category and value per line, e.g. `Stocks, 60`. Pie values must be nonnegative. |
| Line and scatter | One numerical pair per line, e.g. `2, 5.5`. Line points are connected in X order. |
| Histogram, frequency polygon, ogive | Raw observations, e.g. `2, 3, 3, 4, 5`. Set 1–40 equal-width bins or leave it on Auto. An ogive shows cumulative counts. |
| Box plot | Raw observations. The box shows Q1, median, and Q3. Whiskers use the 1.5× IQR rule, and outliers are shown separately. |

Tab-separated pairs pasted from a spreadsheet also work. Leave out column headings and use plain numbers. Data stays in the note. Existing shapes, labels and hand-drawn graphs still work, and you can mix them with data charts.

## What you can draw

| Draw | Use |
| --- | --- |
| **Venn and set diagrams** | Two or three overlapping circles with editable set names and room for annotations. |
| **Concept diagrams and simple flows** | Circles, squares, rectangles, ellipses, triangles and diamonds, plus arrows and text. |
| **Graphs and plots** | Points, connected lines, curves, filled areas, axis labels and adjustable grid and ranges. |
| **Freehand sketches** | Draw with the pen, combine it with shapes, and add movable labels. |

You can mix any of these in the same drawing.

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
<img width="1072" height="846" alt="SketchGraph editor with a labelled graph and drawing toolbar" src="https://github.com/user-attachments/assets/8a472a7c-1fc3-4160-9181-909f2c9f314b" />


## Drawing
| Key | Tool | How |
|-----|------|-----|
| P | Point | Click, type the name, Enter |
| L | Line | Click start and end, or drag |
| A | Arrow | Same as line |
| K | Curved Arrow | Click or tap the start, bend, and arrow tip. Drag any point with Select to adjust it. |
| — | Double Arrow / Double Curved Arrow | Hover or tap Arrow, then choose a two-headed version. Both ends follow the line or curve. |
| C | Curve | Click each bend, Enter or double-click to finish |
| F | Fill | Click each corner of an area, then click the first corner again or press Enter |
| D | Pen | Freehand |
| T | Text | Click and type |
| V | Select | Drag to move, double-click to rename, drag labels to reposition |
| E | Erase | Click one object, or hold and drag to erase everything you cross |

**Add a shape:** Open **Shapes** in the drawing toolbar and choose Circle, Square, Rectangle, Ellipse, Triangle, Diamond, or a two- or three-set Venn diagram. Drag out the shape, or tap/click two opposite corners. Circles and squares lock equal width and height when drawn or resized. Shapes are anchored in graph coordinates, so later axis scale changes can stretch them.

- In **Select** mode, click a shape’s outline and drag to move it. Drag a corner handle to resize it, or double-click the outline to add a label. Shapes use the existing colour, dashed outline, Undo, and Erase controls.
- **Change font size:** Switch to **Select**, click text or a labeled item, then use **Font size** or its −/+ buttons. Shift+click to size several labels together. For the graph title and axis labels, use **Axes → Axis / title size** (clear the field for Auto).
- **Rotate elements:** Select one or more items and drag the circular-arrow handle above the selection. Hold Shift for 15° increments (e.g. 45°); the current angle is shown while dragging. The group rotates in screen space without scaling, and is nudged into view when it fits. Undo reverses the whole rotation. Individual label rotation still uses its smaller label handle or `[` / `]` (15°, with Shift 1°); `0` resets the label angle.
- **Copy or duplicate elements:** Select any combination of points, text, lines, arrows, curves, shapes, fills, freehand strokes or charts. Ctrl/Cmd+C snapshots the selection; Ctrl/Cmd+V inserts editable independent copies, offset slightly. Ctrl/Cmd+D or **Duplicate** does the same without replacing the clipboard. Connectors to selected points are linked to their new copies; connectors to unselected points are detached at the original location. Undo removes the full pasted group. Text inputs keep their normal copy/paste.

![Selected regression diagram rotated with the circular group handle in the disposable browser fixture](docs/regression-rotation.webp)
- In **Select** mode, hold **Shift** while clicking to add or remove individual objects from the selection. Drag a selected item to move the group, or recolour or delete it together. **Ctrl+A** on Windows/Linux, **Cmd+A** on Mac, and **Select all** in the toolbar select every object in this graph.
- While typing, Enter finishes and Shift+Enter starts a new line.
- **Copy graph** copies the entire graph block so you can paste it into any note. The note-preview **Duplicate** copies the entire graph below it; the editor toolbar **Duplicate** copies only selected elements.
- To resize a graph in a note, drag the triangle at its bottom-right corner. Double-click it to return to full width.
- The editor opens in Select mode. Esc ends the shape you are drawing (you stay in that tool); press again for Select mode, and again to close.
- **Delete** on a graph removes it from the note after a second click to confirm.
- G toggles snapping (points, line intersections, half grid steps).
- Lines that start or end on a point stay attached when you move it.
- Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Delete removes the selection. One Undo restores a whole eraser swipe.
- **Axes** sets the title, axis visibility, axis names, finite ranges, grid and numbers. Leave **X tick step** and **Y tick step** blank to use the shared grid step. Turn on **Left end −∞** and/or **Right end +∞** to mark continuation, and **Show X zero** to label the origin or zero boundary. In Select mode you can double-click an axis name to change it.
- Closing the editor saves. **Discard** throws the changes away.

## Storage
Each diagram or graph is plain text in a `sketchgraph` code block, so it syncs and versions like any note.

## Author
Tanish Vijay, [tanish.digital](https://tanish.digital)

## Usage guide

[Draw and label graphs](https://tools.tanish.digital/blog/obsidian/obsidian-sketch-graph/draw-and-label-graphs/). Walks through building and labeling a graph in a note.

## Reuse and attribution

This plugin was created by [Tanish Vijay](https://tanish.digital/). If you receive permission to reuse or redistribute the code, credit Tanish Vijay and retain existing copyright notices. This attribution notice does not grant permission to reuse or redistribute the code.
