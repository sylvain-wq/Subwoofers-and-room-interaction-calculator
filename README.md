# Subwoofer Placement in a Room

An independent, experimental application for positioning subwoofers in rectangular, L-shaped, V-shaped, or custom polygonal rooms, with a flat ceiling or a pitched roof. It runs locally without installation or Internet access: open `index.html` in a modern browser.

The application opens in **English** by default. The **Français / English** button switches the interface, dialogs, help, and calculation messages. Switching languages preserves units, settings, the JSON project, and unfinished input. All translations are local and independent of the reference project.

## Little green mouse

A small green header note warns: "Watch out for the mouse, she talks!" The mouse is one third of its original size (24 × 18.67 pixels) and appears near the bottom of the screen at random intervals of **45–90 seconds**. You have **3–5 seconds** to click it or activate it using the keyboard.

It tells one of **120 original audio-themed dad jokes**, each written in both French and English, including 20 gentle jabs at audiophile price tags, cables, and expectations. A shuffled deck and the last joke are stored locally, so refreshing does not restart the collection. Jokes do not repeat until the collection has been exhausted, including across refreshes; the first joke of the next cycle differs from the last. Wordplay is adapted for each language rather than translated literally. The cartoon speech bubble remains open for **2 seconds + 350 ms per word, with a 4-second minimum**, then closes as the mouse runs toward a screen edge over 650 ms. Escape dismisses it early. Switching languages translates the current joke and restarts its reading time.

The mouse stays hidden while a settings dialog is open or the browser tab is hidden. Encounters resume afterward without catching up on missed appearances. It never changes the simulation or produces sound, and it respects reduced-motion preferences.

## Background music

The header player offers **Emerge and Unfold**, with looping playback, Play / Pause, and volume from 0 to 100%. Music starts only on request, with no preload. The audio file is an independent local copy of the reference project's track; no link to that project's folder is required. Music does not participate in acoustic calculations or simulated measurements. Playback errors are shown in the player.

The enlarged **English / Français** button is at least 156 × 48 pixels. It stays beside the player in a centered header limited to 1400 pixels, rather than at the far edge of wide screens.

## Support the project

The header's **Buy me a tea · PayPal** button opens the owner's PayPal.Me link in a new tab for an optional, one-time contribution, with no preset amount or subscription. The interface suggests **CAD**, but the amount and currency are selected on PayPal, not forced by the link. PayPal handles checkout; the application does not collect payment details, load a payment SDK, or make a payment automatically. The link and invitation follow the French/English language toggle.

## Repository and web publishing

- Repository: [Subwoofers and room interaction calculator](https://github.com/sylvain-wq/Subwoofers-and-room-interaction-calculator).
- Published application: [open the calculator](https://sylvain-wq.github.io/Subwoofers-and-room-interaction-calculator/).
- Validated changes are committed and pushed. **Pushing does not publish the website.**
- Follow changes locally by opening `index.html` and refreshing after updates. **Publish to GitHub Pages only when explicitly requested**, then verify the published version.
- To publish: GitHub → **Actions** → **Publish GitHub Pages (manual)** → **Run workflow**, selecting the desired branch (`main` by default).
- The workflow uses **GitHub Actions** as the Pages source, not automatic branch deployment. Only `index.html`, `css/`, `js/`, and `audio/` are included in the published site.
- Deployment waits up to 60 seconds for the uploaded artifact to become visible and uses a separate artifact name per attempt, avoiding missing-file races and duplicate artifacts on retries.
- Updated styles and translations use versioned asset URLs to avoid mixing old cached files with new markup. If an open tab still shows the previous page, refresh with **Ctrl+F5**.

## Scene and navigation

- The initial scene contains one rectangular room measuring **12 × 15 × 8 feet** (3.6576 × 4.572 × 2.4384 m). Its illustrated card on the left has an **Edit** button for room settings.
- Subwoofers are named **S1, S2, etc.**, following their project order; numbering updates after deletion. The compact list shows a small icon and name for each subwoofer. Click it to select the subwoofer immediately, without opening a dialog. Selection, locking, and array membership are indicated; dimensions are available on hover. The adjacent **pencil** opens its settings.
- **Create subwoofer** opens settings for a new enclosure. Previewed changes are retained only with **Apply**. **Cancel** or Escape discards them, including a pending creation. Drawing tools are available from these dialogs.
- Compact height, duplication, and array controls appear to the **left of the 3D view**, only for a selected, unlocked subwoofer. On small screens they move above the view. Camera navigation and zoom controls sit **inside the bottom-right corner** of the visualization, leaving space for placement adjustments and keeping the microphone response close below the view.
- Clicking a subwoofer in the scene displays **Lock in place** and **Unlock / movable** choices; the current state is disabled. Choosing an action, clicking elsewhere, or pressing Escape closes these choices. Dragging or double-clicking to rotate does not open them.
- Locking prevents mouse movement, enclosure rotation, and numeric position/angle edits. It hides placement tools and enables view navigation; unlocking restores integrated placement. Locks are saved in JSON; older files without a lock field remain movable.
- Clicking empty space deselects the subwoofer, hides its placement tools, and exits movement/rotation mode. A locked subwoofer can still be selected and edited through its pencil button.
- Selecting a subwoofer immediately offers both gestures: **drag its body to move it; drag its direction line or round handle to rotate it**. There is no Move/Rotate switch or surrounding rotation circle. The very center remains available for moving the body. An explicit height adjustment remains active for the same selection.
- During ordinary placement, **Shift + drag** changes height only, even in a top view. Releasing Shift resumes horizontal movement and resets height to the floor or supporting subwoofer. **Ctrl** always takes priority for orbiting the view.
- The **base-height slider** sits vertically to the **right of the visualization** for a selected, unlocked subwoofer. On narrow screens it becomes horizontal directly below the view. It works in every view, including for whole rigid arrays after rotation. **Adjust height with the mouse** toggles vertical dragging and switches to Front view when necessary; click it again to return to horizontal dragging. Use Front, Left, Right, or Perspective to see vertical movement clearly; height cannot be visually judged from a Ceiling view. The Z coordinate is also editable in settings.
- New subwoofers and duplicates start **on the floor**; duplication never searches for an elevated position. Any ordinary horizontal move (mouse, arrow keys, or X/Y settings) resets a subwoofer to the floor, even after a manual height adjustment. Moving an **unattached** subwoofer over another centers it on top when the roof and other enclosures allow it; pulling it beyond the supporting footprint returns it to the floor. Explicit height controls, vertical gestures/keys, and rotation remain available; readjust height after horizontal placement. Array attachment remains explicit: a moved array stays rigid, with its lowest member on the floor, and does not detach or stack automatically.
- For a selected array, choose **Horizontal X**, **Horizontal Y**, or **Vertical Z**, then adjust **Automatic spacing**: the clear gap between enclosures, in 1 mm steps. Centers are aligned; dimensions and rotations are retained. The group keeps its horizontal center and lowest base height. Walls, the L-shaped cutout, and the roof determine the maximum. An alignment that cannot fit at the current position is indicated. Other objects do not limit this slider; any overlaps must be corrected manually.
- **Orbit view**: hold **Ctrl** while dragging horizontally or vertically. Without Ctrl, dragging never orbits, even with Orbit view selected. Releasing Ctrl stops orbiting without resuming object movement. Ctrl also takes priority when pressed after a gesture begins, including Move, Raise / lower, Rotate enclosure, and left-button Pan. Middle-button panning remains panning.
- Orbiting from an unlocked or locked subwoofer changes only the camera, not enclosure positions or angles. Ctrl + double-click does not activate enclosure rotation. Projection is orthographic; **Perspective** restores the initial oblique view rather than a perspective projection.
- The **view cube**, at the top right of the visualization, follows camera orientation. Its faces select **Front**, **Back**, **Left**, **Right**, **Ceiling**, and **Floor**. Arrows rotate by 45°; **Perspective** restores the initial view. These controls do not require Ctrl or move subwoofers.
- **Zoom + / −** or the mouse wheel changes scale. **Pan** or holding the middle mouse button moves the framing without moving objects. **Reset view** restores orientation, zoom, and framing. Camera settings do not change acoustic results and are not saved in JSON.
- **Arrow keys** move a selected, unlocked subwoofer by **1 cm**; **Shift + arrow** uses **10 cm**. Directions follow the view. In Front/Left/Right views or with mouse height adjustment active, Up/Down changes height. Room limits and rigid arrays remain respected.
- **Delete / Del** removes only the selected, unlocked subwoofer, not its whole array. Deletion deselects other objects to prevent accidental repeated deletion. The last subwoofer can be removed: an empty room remains editable, saveable, and reloadable, without an invented sound map. Shortcuts do not act inside input fields, during text composition, in settings dialogs, or without a selected subwoofer.

## Using the application

### Local autosave

Validated project JSON is saved automatically to browser **localStorage**, 250 ms after changes, and flushed when the page is hidden or left. Refreshing or reopening the same application in the same browser restores the room, subwoofers, arrays, response curves, frequency, slice, and microphone. Unapplied settings-dialog previews and invalid input are not saved; Apply/Cancel retain their existing meaning. Units, language, selection, and camera framing are not part of project JSON and return to their defaults.

Nothing is uploaded. This is persistent browser storage, not a guaranteed backup: clearing site data removes it, private browsing may discard it, and storage permissions or quotas can prevent saving. The Project section reports restore/save failures without blocking manual JSON export. A damaged or unsupported stored project is not overwritten on startup; it is replaced only after a configuration change. Keep using **Save JSON** for durable backups and transfers. The joke history uses a separate storage key; its failures are reported independently. Pages under different origins (including localhost versus GitHub Pages) do not share storage; behavior for directly opened `file:` URLs depends on the browser. The browser test suite uses isolated in-memory storage and does not read or replace your saved setup.

1. Choose **Metric** or **Imperial**, then set room dimensions and modal damping Q. Each length field has its own unit selector: mm/m or inches/feet. You can enter the room in feet and enclosures in inches, or mix meters and millimeters. Switching units converts displayed values without changing geometry. Changing systems resets field units to mm or inches. Calculations and JSON remain in meters; display units are not saved.
2. Open the room's **Edit** dialog, then **Drawing tool**. Choose Rectangle, L, V, or Freeform inside the tool. Drag a wall to move just that wall parallel to itself, including either side of an L recess; drag a round corner handle to move one endpoint independently and create angled walls. Each edge displays its own length directly on the plan. **Overall dimensions** is collapsed by default; expand it for numeric width/depth and independent units. For custom polygons these dimensions scale the outline. The drawing editor works on a copy: **Apply** transfers changes to room settings; **Cancel**, **Close**, or Escape discards them. Confirm the parent settings dialog with **Apply** as well.
3. If a room edit excludes an enclosure, it is moved toward a central interior location and lowered under the roof if necessary, even when locked; its lock is retained. Arrays are translated rigidly whenever a position exists. Otherwise they are detached and their members placed individually. Already valid enclosures stay put. Placement avoids other enclosures where possible; unavoidable overlaps are reported for manual repositioning. An enclosure that cannot fit anywhere, even by itself at its current angle, still produces an explicit error. Cancel restores the original room, arrays, and positions.
4. Create up to eight enclosures. **Draw the enclosure and its drivers** opens an editor for its rectangular footprint, height, and drivers on the front, back, left, right, top, or bottom faces. Each measurement retains independent display units.
5. Each enclosure needs at least one driver disk. Generic nominal diameters range from **2 to 30 inches**, in 1-inch steps; these are not commercial driver models. Drag disks in the face view to move them. Click empty space to add the selected diameter, or use **+ Driver**, which searches a grid for a location. If none is found, reduce the diameter or place it manually in free space. Diameter and face controls edit the current driver. Disks must fit their face without overlapping other disks on that face. Errors block application, not further drawing corrections.
6. **Select an enclosure** in the list or 3D view. Its direction line and round rotation handle remain available while unlocked, without a surrounding circle or tick marks. Drag the body to move, or drag the line/handle around its center to rotate in **15° steps**, without changing modes. Double-clicking also selects without changing the angle. Numeric angle input permits arbitrary angles. Rotation automatically translates the enclosure or rigid array just enough to fit without changing height. Existing wall contacts are retained, including when returning to a perpendicular angle across multiple gestures or numeric edits, without accumulating positional drift. Moving the object or changing room geometry establishes a new rotation reference. A rotation that cannot fit still produces an explicit error. Invalid numeric position input remains rejected.
7. Choose a frequency from **15 to 200 Hz**, in 1 Hz steps. Graduations beneath the slider show 15 Hz and 20 Hz intervals from 40 to 200 Hz. The default **3D volume — entire room** map uses semi-transparent cells throughout the room. Adjust opacity and orbit to inspect it. Red indicates peaks; pale blue indicates nulls. **Horizontal slice** examines one height without color mixing from overlapping cells.
8. Save and reopen configurations with the JSON buttons. Data stays local. Version 2 files include driver disks and rotations. Version 1 projects without diameters are converted to 2-inch disks at their original coordinates; import is rejected with a message if these disks extend beyond their faces.

Changes recalculate automatically. Invalid values show a message while the last valid configuration remains displayed. Settings remain accessible for corrections without losing invalid input. Mouse placement is validated before application and shares the acoustic model's geometric tolerance, so touching a wall does not prevent moving away again. Enclosures must remain inside the room; there is no general collision-blocking system.

Enclosure X/Y coordinates identify its front-left corner **before rotation**, with rotation about the footprint center; Z identifies its base. Driver disk centers use local face coordinates: horizontal from the drawing's left edge and vertical from its bottom edge. On top/bottom faces, the second coordinate is local enclosure depth. Coordinates, disks, and acoustic sources rotate together.

## Measurement microphone and room response

One **ideal omnidirectional microphone**, initially off, is available in the left column. Its switch shows/hides it and starts/stops measurement without changing the sound field.

- A large microphone icon has an **On / Off** switch, also operable with Space. Position and height settings appear only when On. Turning it Off hides them without losing coordinates.
- Capsule X/Y and height have independent unit selectors. A slider adjusts height. Drag the blue capsule to move the measurement point; vertical dragging in Front/Left/Right views changes height. Raise / lower also acts vertically in the oblique view. Prefer a side view to Ceiling/Floor for this gesture.
- Microphone coordinates display at most one decimal in mm, three in meters/feet, or two in inches. Rounding is display-only: untouched fields and JSON retain their full internal precision.
- An active microphone must remain inside the room, below the roof, and outside the L-shaped cutout. Dragging is constrained along its path; invalid numeric coordinates are rejected. A room change that excludes the microphone automatically moves it to a floor location clear of enclosure footprints, including rotated enclosures and arrays. Height is retained if it fits, otherwise lowered. Turning the microphone On performs the same check. A valid, clear position stays unchanged. Canceling room edits restores the microphone too. If no clear floor location exists, an explicit message requests moving an enclosure or enlarging the room.
- The graph sits directly below the room view, before the explanatory text, and covers **15–200 Hz in 1 Hz steps**, without smoothing. It samples **complex pressure at the capsule**, summing every subwoofer with its response, filters, delay, and polarity. It does not reuse map colors, which are normalized independently at each frequency.
- The sweep has one reference: its peak is **0 dB relative**. Display is clipped at −60 dB. This is not absolute SPL. Each new sweep recalculates its reference, so curves show response shape, not calibrated level comparisons between microphone positions. Very narrow resonances can be missed at 1 Hz spacing.
- A progress bar and frequency counter track all 186 samples. Completed measurements show a full bar; disabling the microphone, removing all sources, or encountering an error clears it. Numerical sweeps reuse the mesh, source interpolation, and previous solution between frequencies without reducing mesh resolution, frequency sampling, or the true-residual tolerance. The wider band and finer target mesh can increase calculation time.
- Flat-ceiling rectangular rooms use the same modal sum as the map. L-shaped rooms, custom polygons, and pitched roofs use a finite-volume solve at every frequency, then interpolate **complex pressure before conversion to dB**. Sweeps can be slow and retain the mesh limitations below. Status shows progress. Moving the microphone, changing sources, or switching it Off cancels obsolete results. Changing only the displayed map frequency moves the graph marker without repeating the sweep.
- Microphone state and coordinates are saved in JSON. Older projects start with it Off. Empty rooms do not invent a sound field or response curve, but retain microphone settings.

## Duplication and arrays

Select an enclosure, then **Duplicate subwoofer**. The copy retains dimensions, drivers, and the complete response without sharing mutable data. It is unlocked and does not automatically join the original array. A free adjacent position is searched along local enclosure axes, then above/below. Failure is reported explicitly. A project can contain up to eight subwoofers.

**Attach to array** joins the selected subwoofer and face-touching neighbors recursively, including stacked enclosures and adjacent arrays (2 mm contact tolerance). Overlapping volumes alone are not considered contact. Members show **Array A1, A2…** in the list. This is a virtual link, not an additional mechanical part or diffraction model.

Movement, height, and rotation transform the group rigidly. Horizontal movement first lowers the whole group until its lowest member is on the floor, preserving internal height offsets even when an upper member is selected. Rotation is about the selected member's center, with automatic translation for wall/roof clearance. Walls, re-entrant corners, and the actual roof height constrain **every** member. A horizontal drag outside the floor plan projects its target to the nearest valid placement, so dragging outward along a wall slides along it rather than returning to the drag's start. The path remains checked against concave boundaries; projection does not teleport an array through a recess. Height gestures stop at the available height; invalid numeric coordinates are rejected. Locking a member locks its array. Driver responses and positions remain editable within an array, but an enclosure must be detached before changing its dimensions.

**Rotate array by 90°** turns the entire selected array around the vertical Z axis, preserving its height and internal geometry. Wall clearance is automatic; impossible rotations show an error. The spacing axis updates after rotation. Use the base-height slider afterward to raise the whole array; horizontal movement still returns its lowest member to the floor.

**Detach this subwoofer** removes that member and separates remaining components that no longer touch. Groups and their spaced positions are saved in JSON. Collisions with other enclosures remain non-blocking in general, except during automatic stacking and the search for a duplicate's free position. Room relocation tries to avoid overlaps and reports any remaining ones.

## Closed floor plans and pitched roofs

In **Edit room**, choose **L-shaped room** and set the X/Y cutouts. The removed rectangle lies in the maximum X / maximum Y corner. Each cutout must be at least 0.3 m, leaving at least 0.5 m of width in each branch. These geometry fields support the same independent units as other dimensions.

Choose **Pitched roof**, set the eaves height at the two side walls, and set **Height Z** at the ridge. The ridge is centered along X and parallel to Y. L-shaped plans and pitched roofs can be combined. Every enclosure's top corners must fit below the slopes. Validation also checks whether the sides of a rotated enclosure cross the re-entrant corner, not just its corners.

The floor is **always horizontal at Z = 0**. The drawing tool is a top view: its corner handles change X/Y, never floor elevation. Only the ceiling can slope. For pitched roofs the ridge remains centered over the current bounding width, parallel to Y, and is clipped to the actual floor outline.

Freeform outlines are simple, closed polygons without holes. Edges connect automatically, including last-to-first; crossings, overlapping walls, walls shorter than 100 mm, and degenerate outlines are rejected while the last valid outline remains editable. The V preset becomes a freeform outline. **Split an edge** activates a one-shot tool: click any wall, including the closing edge or an L recess, to insert a corner at the click's projection onto that wall. Then drag the new round handle to reshape either segment. Splitting preserves the outline and dimensions, converts presets to a freeform polygon, and requires both new segments to be at least 100 mm long, with at most 32 corners. Click the button again to cancel the tool; dialog Cancel/Escape discards unapplied changes. There is no remove-corner tool. Existing width/depth limits still apply. The schema accepts 3–32 distinct ordered corners through `room.shape: "polygon"` and `room.vertices: [[x,y], ...]`, in meters, with minimum X/Y zero and maximum X/Y equal to the room dimensions; do not repeat the first corner. JSON remains backward-compatible version 2.

Moving a minimum-X/Y wall changes the coordinate origin: enclosures and the microphone receive the same coordinate offset, preserving their location relative to unchanged walls. Objects excluded by the new outline are then relocated using the existing array-preserving rules. Containment checks entire enclosure edges across concave corners, not only their vertices. Array spacing stops at the first wall, rather than jumping across a recess to a separate branch.

Asymmetric roofs, openings, and multiple stories are not supported. Older files remain flat-ceiling rectangles.

## Frequency response and CSV

Every **new subwoofer is flat at 0 dB**, without PEQ. Open **Edit response curve / import CSV** in its settings. The logarithmic response editor covers 10–200 Hz; acoustic calculations cover 15–200 Hz.

- A miniature graph beside the edit button previews the selected subwoofer over **15–200 Hz**, including active PEQ but excluding overall gain, delay, and polarity. Levels are not peak-normalized. The graph moves below the button on small screens.
- Choose **Flat**, **Point curve / CSV**, or **Sealed enclosure** (legacy Fc/Qtc parameters). Existing projects without a response curve retain their sealed response without silent conversion.
- Add points, select them in the list, and edit frequency/level or drag their yellow markers. Interpolation is linear in dB versus logarithmic frequency. Outside the point range, the nearest endpoint level is held. Points outside the plot remain accessible in the list.
- Add up to 16 **PK** bell filters, with frequency 10–200 Hz, gain −24 to +24 dB, and Q 0.1–30. Choose **PEQ filters** to move their purple frequency/gain markers; edit Q in the table to change bandwidth. The PEQ checkbox bypasses filters without deleting them. Gray shows the baseline; white shows baseline + filters, excluding overall gain, delay, and polarity.
- **Import CSV** replaces baseline points, retains filters, and selects Curve mode. The file needs a header and exactly two columns named frequency/Hz and dB/level, in either order. Commas, semicolons, and tabs are accepted separators. Decimal commas work with semicolon/tab separators. Limits: 2 MB, 2–10,000 points, unique frequencies from 1 to 24,000 Hz, levels from −120 to +120 dB. Rows are sorted; invalid or duplicate values are rejected without replacing the curve.
- CSV levels are used **as supplied**, without automatic normalization. For absolute SPL measurements, subtract the desired reference before import to obtain relative response values.
- **Reset to flat** clears points and PEQ. **Apply** transfers the response to the enclosure settings; confirm that parent dialog with **Apply** too. Canceling either dialog discards its changes. Response and filters are saved in project JSON.
- Applying a point curve or a configuration containing PEQ automatically labels the response **Custom curve**. A sealed baseline retains its complex response when PEQ is added; the label does not silently convert its acoustic model. Bypassed filters remain part of the custom configuration. Resetting to flat restores the flat label.

CSV example:

```csv
Frequency (Hz),dB
15,-6.5
30,-2
50,0
100,0
```

CSV contains no phase, so the baseline phase is assumed zero. PEQ uses idealized analog filters with **magnitude and phase**, not an emulation of a particular digital DSP. Magnitude alone cannot predict interference exactly. Because maps are normalized at each frequency, changing the response of a single source alone does not change its relative spatial distribution; response differences between multiple sources change their interference.

## Acoustic model and limitations

Flat-ceiling rectangles use the modes of a rigid-walled rectangular room (Neumann conditions), truncated at 320 Hz, with sound speed 343 m/s. This retains a 1.6× margin above the highest simulated frequency (200 Hz), rather than omitting resonances in the upper band. One Q factor introduces damping in modal denominators. This global loss is an approximation, not a model of truly lossless walls or frequency-dependent absorption. Complex source summation includes resonances, boundary reinforcement, and interference.

L-shaped rooms, custom polygons, and/or pitched roofs use **3D finite-volume Helmholtz** on a cell-centered Cartesian grid. The operator is `L - k² + i k²/Q`, where `L` is the positive discrete Laplacian. Faces without neighboring interior cells have zero flux (rigid Neumann boundary). Exterior cells are excluded, so slopes are **stair-stepped**, not represented as exact oblique walls. The same complex surface sources feed the grid through trilinear interpolation, renormalized near boundaries.

The restarted complex GMRES solver checks the equation's true relative residual (target **10⁻⁵**, up to 4,000 iterations). Non-convergence, an empty slice, or a canceled sound field produces an error rather than displaying an old map as valid. Calculation periodically yields to the browser and abandons superseded configurations.

Target spacing is at most `343 / (6 × 200)` ≈ 0.286 m (six cells per wavelength at the band's upper limit), reduced for narrow branches or short polygon edges, then adjusted to a budget of approximately 7,000 candidate cells, with minimum counts per axis. The budget can force coarser spacing, especially in large rooms. Very thin angled branches may not be resolved; disconnected mesh volumes and unresolved sources/microphones produce explicit errors rather than invented results. Status reports actual spacing, grid dimensions, active cells, and residual. A warning indicates fewer than six cells per wavelength at the selected frequency. **A small residual verifies the discrete solve, not the acoustic accuracy of the mesh.** Stair-stepped geometry, dispersion, and grid-relative source locations can shift resonances, especially in large rooms, narrow branches, steep roofs, and high-Q configurations. Results remain qualitative; no dB or frequency accuracy is guaranteed.

Each disk is a coherent, uniformly moving radiating surface approximated by seven omnidirectional point sources: a center sample of weight 1/4 and six samples of weight 1/8 at radius `R × sqrt(2/3)`. This quadrature matches the disk's spatial moments through second order; it is not an exact baffled-piston calculation. Total weight is proportional to nominal area, with a 12-inch disk as reference. Increasing diameter or driver count therefore assumes unchanged cone velocity, not constant electrical power or SPL. Maps remain independently normalized.

All drivers in an enclosure share its response (flat by default, a point curve, or a sealed second-order high-pass), PEQ, gain, delay, and polarity. In Sealed mode only, Fc and Qtc describe the complete system and must be entered: they are not derived from enclosure geometry or real driver parameters. Changing driver count does not recalculate system tuning. There is no manufacturer catalog or electromechanical simulation.

The map displays `10 log10(|p|² / max(|p|²))`, visually clipped at −30 dB. It represents **relative intensity**, not absolute SPL or intensity in W/m². Modal volumes use a **20 × 16 × 12** grid. Irregular shapes use their adapted numerical grid and an exterior mask. Every volume point shares one maximum reference; layers are not normalized separately. Vertical dependence is calculated, not extruded from a single 2D map.

Modal slices use a 32 × 24 grid at the chosen height. Numerical slices interpolate the 3D field on their grid's X/Y axes and normalize to that plane's own maximum. Each frequency and display mode is normalized separately, so colors cannot be compared as absolute levels. Volume cells are composited back-to-front with transparency, mixing colors on screen. This is a visualization technique, not acoustic integration. The legend describes each cell's color before compositing. Use a horizontal slice to read unmixed colors. Display mode and opacity are not saved in JSON.

Modal truncation, disk quadrature, and mesh resolution limit accuracy, especially near sources and walls. Furniture, openings, obstacles, enclosure volumes, real absorption, diffraction, and directional characteristics are not modeled. Nominal diameter is used as radiating diameter, not as actual Sd, cutout, or frame diameter. Wall thickness, mounting clearance, and motor depth are not checked, including between adjacent faces. There is no general enclosure collision solver. This prototype explores trends; it does not replace validated simulation or in-room measurements.

## Browser tests

From the project directory, run:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/tests/test.html` in a modern browser. The page reports the result. A local server is required for interface tests because browsers restrict cross-file iframe access; the application itself opens directly without a server. Stop the test server with Ctrl+C.

Run the browser suite before committing application behavior changes. It covers flat/sealed responses, interpolation, PEQ magnitude and phase, CSV parsing/errors, bounds, spatial symmetry, source cancellation, rotated emitting surfaces, disk fit/overlap, mixed units, drawing, dialog apply/cancel, JSON persistence, local autosave/restore, and storage failures. It also checks rigid arrays, L-shaped corners, pitched-roof constraints, room-edit relocation, stacking, spacing limits, keyboard/modifier gestures, compact selection, bilingual UI, music controls, all 120 bilingual mouse jokes, their timing and refresh history, microphone sweeps, numerical convergence, exterior masks, and cancellation of obsolete calculations.
