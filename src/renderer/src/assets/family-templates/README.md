# Family tree template artwork

Bundled offline artwork approved for the standard TreeMonk application:

- `oak.png`: engraved oak, 1536 × 1024, 15 label panels (1 / 2 / 4 / 8).
- `oak-canopy-v2.png`: complete engraved oak with natural branches, leaves, roots and an empty upper cartouche, 1536 × 1024; used for five generations.
- `oak-dynamic.png`: previous sparse oak background, retained as an unused source asset.
- `fan.png`, `botanical.png`: original reference artwork.
- `fan-dynamic.png`: Art Nouveau paper, border and iris decoration; blank chart area.
- `botanical-dynamic.png`: botanical outer wreath with a blank chart area.
- `archive.png`: ivory paper, engraved double frame, oak-leaf crest; 1492 × 1054.
- `deco.png`: stepped petrol frame and copper details; 1536 × 1024.
- `atlas.png`: atlas border, registration marks and compass; 1536 × 1024.
- `cyanotype.png`: Prussian blue paper and pale fern silhouettes; 1254 × 1254.
- `chronicle.png`: cream stock, mustard margin and terracotta rule; 1536 × 1024.

The dynamic backgrounds contain no names, dates or name boxes. The application
draws the chart as vector paths for
4–8 generations. Circle and fan labels follow genuine SVG textPath arcs;
rectangular charts preserve every ancestor position and parent connection.
The archive and chronicle rotate labels in dense outer rows. The
atlas grows from left to right. At four generations the oak retains its original
15 illustrated panels. At five generations the oak keeps the complete engraved
canopy and horizontal name cartouches. Sparse family trees omit unknown panels
when unknown ancestors are hidden; dense trees use two-dimensional branch
groups to avoid squeezing the outer generation into a single row. Every
displayed parent link preserves its original pedigree number.

Titles and footers are translated at runtime. The upper title, design-name
footer and generation-count footer can each be hidden independently; the same
visibility applies to preview, PDF, PNG and print. The oak has no footer.
Selection thumbnails use the
same chart renderer with empty slots, so they contain no baked-in sample names
or language. Backgrounds retain the approved aspect ratio; chart coordinates
are scaled to 3600 × 2545 for archive, 3200 × 3200 for circular designs, and
3600 × 2400 for the other dynamic designs.

The bundled artwork is available offline; no network call is involved when creating a family-tree print.

Label positions and safe text regions are calibrated in `lib/familyTemplates.ts`. Keep the canvas dimensions and artwork positions stable when replacing images, or recalibrate those coordinates. Text is escaped, measured and rendered as SVG. Images and OFL typefaces are embedded as data URIs in PDF, PNG and print documents. The local font licences and source links are in `fonts/`.
