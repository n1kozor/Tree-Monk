# Family tree template artwork

Bundled offline artwork approved for the standard TreeMonk application:

- `oak.png`: engraved oak, 1536 × 1024, 15 label panels (1 / 2 / 4 / 8).
- `fan.png`, `botanical.png`: original approved artwork, retained as selection thumbnails.
- `fan-dynamic.png`: Art Nouveau paper, border and iris decoration; blank chart area.
- `botanical-dynamic.png`: botanical outer wreath with a blank chart area.

The two dynamic backgrounds leave the chart area free of inner rings, dividers and medallions. The application now draws the entire circle/fan geometry as vector paths for 4–8 generations, including genuine SVG textPath labels. Keeping the artwork free of baked-in chart geometry prevents misalignment when changing generation depth. The oak's fixed 15 panels are unchanged.

The bundled artwork is available offline; no network call is involved when creating a family-tree print.

Label positions and safe text regions are calibrated in `lib/familyTemplates.ts`. Keep the canvas dimensions and artwork positions stable when replacing images, or recalibrate those coordinates. Text is escaped, measured and rendered as SVG. Images and OFL typefaces are embedded as data URIs in PDF, PNG and print documents. The local font licences and source links are in `fonts/`.
