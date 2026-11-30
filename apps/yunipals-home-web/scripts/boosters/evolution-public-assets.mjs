// Shared by the curated release build and its artwork browser regression.
export const evolutionPublicAssets = [
  "01-holy-voidheart-avatar",
  "02-aggressive-bloom-fangs",
  "03-calm-frost-runes",
  "04-chill-ember-wings",
  "05-happy-solar-veil",
  "06-panicked-storm-spines",
  "07-mischievous-dreadthorn-talons",
  "08-proud-bloodmoon-sovereign",
  "09-curious-crystal-crest",
  "10-melancholic-tidal-wraith",
  "11-sinister-starlight-hide",
  "finishes/normal",
  "finishes/golden",
  "finishes/black",
  "finishes/normal-cutout",
  "finishes/golden-cutout",
  "finishes/black-cutout",
  "serums/catalogue-cutout",
  ...Array.from({ length: 121 }, (_, i) => `serums/cutouts/${i + 1}`),
  ...Array.from({ length: 121 }, (_, i) => `serums/${i + 1}`)
].map((name) => `images/evolution/${name}.webp`);
