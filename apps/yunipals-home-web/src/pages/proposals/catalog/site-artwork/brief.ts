import { ARTWORK, FORMATS } from "./artwork";

/** The complete brief, as plain text to paste into the image generator's agent. */
export function buildBrief() {
  const rules = [
    "Read AGENTS.md first and follow its Visual Storytelling and Assets rules.",
    "Use the Codex image-generation skill and the built-in image generator.",
    "Before each picture, research the best-fitting real Yunipals references on yunipals.com, inspect them and supply them to the generator as inspiration images. References guide identity, traits and materials; poses and expressions can differ.",
    "Draw varied, expressive Yunipals that are recognisable as Yunipals. Put no text, letters, logos or watermarks inside the pictures.",
    "These are illustrations, not live NFTs, grades or balances. Do not change any NFT artwork that comes from collection metadata.",
    "Generate at the size given, keep everything important inside the safe zone, and save as WebP (about quality 85) at the path given under apps/yunipals-home-web/public.",
    "Record the reference URLs and the final prompt of every picture in docs/artwork/site-artwork-v1.md.",
    "Register every new file in apps/yunipals-home-web/scripts/boosters/build-collection-live.mjs and check that it appears in the build:www output.",
    "Show each picture for approval before any page uses it. Leave the page changes to a separate step."
  ];

  const formats = Object.values(FORMATS).map(
    (format) =>
      `- ${format.name}: ${format.shape}, ${format.size}. ${format.safe}`
  );

  const pictures = ARTWORK.map((art, index) => {
    const format = FORMATS[art.format];
    return [
      `${index + 1}. ${art.title} (${art.page}: ${art.where})`,
      `   Format: ${format.name}, ${format.shape}, ${format.size}`,
      `   Save as: ${art.file}`,
      `   Draw: ${art.brief}`,
      `   References: ${art.references}`,
      `   Today: ${art.now ? `${art.now.src} (${art.now.size}). ` : ""}${art.problem}`,
      ...(art.source ? [`   Source: ${art.source}`] : [])
    ].join("\n");
  });

  return [
    "Yunipals website artwork: brief",
    "",
    "How to work",
    ...rules.map((rule, index) => `${index + 1}. ${rule}`),
    "",
    "Formats and safe zones",
    ...formats,
    "",
    "Pictures",
    pictures.join("\n\n")
  ].join("\n");
}
