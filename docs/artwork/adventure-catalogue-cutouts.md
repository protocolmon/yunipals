# Adventure catalogue cutouts

Created with the built-in Codex image generator (background-extraction edits).
The reference was researched on [yunipals.com](https://yunipals.com) and downloaded from [the actual blue Yunidragon portrait](https://yunipals.com/images/adventure-crew/yunidragon-blue.webp), then inspected before editing. Existing approved serum and finish concepts were the edit targets. These are illustrative previews, not NFT artwork.

## Serum sheet

Target: `public/images/evolution/serums/catalogue.webp`. The generated transparent sheet is saved as `public/images/evolution/serums/catalogue-cutout.webp`; its 121 cell crops are in `public/images/evolution/serums/cutouts/`. Alpha is preserved in WebP encoding. The sheet retains the essence columns and form rows of the original, so serum ID is `essenceIndex * 11 + formIndex + 1`.

Final prompt:

> Use case: background-extraction. Edit target image 1: the approved Yunipals serum catalogue sprite sheet. Image 2 is the actual Yunidragon brand/material reference only; do not add a character. Produce a transparent PNG sprite sheet of exactly 121 existing bottles arranged in a precise 11 columns by 11 rows equally sized grid, no labels, no title, no table, no background or floor. Each bottle centered in its cell with a 15% transparent margin and no overlap. Keep ALL bottle designs, colors, form silhouettes and essence order exactly as reference. Columns left to right Bloom green, Ember orange, Tidal cyan, Frost ice blue, Storm electric blue, Crystal pink, Solar gold, Starlight indigo, Dreadthorn dark green, Bloodmoon crimson, Voidheart violet. Rows top to bottom Veil, Runes, Hide, Crest, Fangs, Talons, Spines, Wings, Wraith, Sovereign, Avatar. All rows same cell height, including Avatar. Remove every lavender background patch, remove all writing and dividers, retain glass and glows on bottles only, actual alpha transparency not checkerboard. High resolution square 4096x4096 if possible. Strict grid for programmatic cell extraction. Do not drop any row or column.

The resulting sheet is 1254 × 1254. Actual cell boundaries were visually inspected rather than assuming a perfectly uniform generated grid. X boundaries: 48, 166, 273, 379, 484, 589, 694, 799, 904, 1009, 1114, 1225. Y boundaries: 42, 157, 265, 375, 484, 579, 674, 761, 849, 934, 1033, 1206. Crops are thumbnail illustrations, kept at native resolution and WebP quality 92 with full-quality alpha. No programmatic background removal was used.

## Finish cards

Targets: the approved `normal.webp`, `golden.webp`, and `black.webp` in `public/images/evolution/finishes/`. Each was edited separately using the built-in tool with transparent background enabled. A first pass retained a backdrop and was rejected. Each final result was inspected, validated for real alpha, and encoded at 800 × 1200 in its sibling `*-cutout.webp` (quality 90; full-quality alpha). Original assets remain available.

Final prompt for each target:

> Remove the background from this card. Cut out the entire card precisely along its outer rounded rectangular border. Everything outside the border must be transparent alpha=0, including all four corners and any margin. No colored backdrop anywhere. Keep the entire card and everything inside it unchanged. This is background removal, not a redesign. Transparent PNG.

The overview uses the shared large tilt viewer, with concept labels, keyboard dismissal/focus restoration and reduced-motion support.
