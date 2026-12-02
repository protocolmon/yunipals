import {
  portalScoreCategories,
  validatePortalScores,
  type PortalScores
} from "./portals";

export interface PortalSlabTheme {
  id: string;
  name: string;
  accent: string;
  foil: readonly string[];
  paper: readonly [string, string, string];
}

export const portalSlabThemes: Readonly<Record<string, PortalSlabTheme>> = {
  "1": {
    id: "rainbow-slab-v1",
    name: "Rainbow Portal",
    accent: "#6337a9",
    foil: ["#ff9fbc", "#ffdf83", "#a4e6b8", "#83dcf1", "#b0a0f4", "#eba6e6"],
    paper: ["#f8f1ff", "#edfff9", "#fff7dd"]
  }
};

const neutralTheme: PortalSlabTheme = {
  id: "classic-slab-v1",
  name: "Portal",
  accent: "#484563",
  foil: ["#e2e5f0", "#b6c6db", "#f2eaf7"],
  paper: ["#f4f4fc", "#eef6fa", "#faf8f4"]
};

export interface PortalSlabInput {
  kindId: string;
  imageURI: string;
  title: string;
  scores: PortalScores;
  tokenId?: string;
  version?: string;
  previewLabel?: string;
  portalName?: string;
  portalMatch?: boolean;
}

const xml = (value: string) =>
  value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, "")
    .replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;"
        })[character]!
    );

function rasterURI(value: string) {
  if (/^\/images\/[a-zA-Z0-9/_%.+-]+$/.test(value) && !value.includes(".."))
    return value;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value))
    return value;
  try {
    const url = new URL(value);
    if (
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    )
      return url.href;
  } catch {
    /* Reject malformed or active image references. */
  }
  throw new Error(
    "A slab requires a raster image data URI or approved web image URL."
  );
}

function titleLines(value: string) {
  const words = value.replace(/\s+/g, " ").trim().slice(0, 200).split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length <= 27)
      line = (line + " " + word).trim();
    else {
      lines.push(line || word.slice(0, 27));
      line = line ? word : "";
    }
    if (lines.length === 2) break;
  }
  if (lines.length < 2 && line) lines.push(line);
  if (lines.join(" ").length < value.trim().length && lines.length) {
    lines[lines.length - 1] =
      lines[lines.length - 1].slice(0, 25).replace(/[\s.,;:]+$/, "") + "…";
  }
  return lines.length ? lines : ["Portal transformation"];
}

export const portalMatchCaseRecipe = "portal-match/prismatic-case-v1";

/** Deterministic presentation; never changes the artwork, scores or AI input. */
export function renderPortalSlab(input: PortalSlabInput): string {
  validatePortalScores(input.scores);
  if (
    !/^[1-9][0-9]*$/.test(input.kindId) ||
    (input.tokenId !== undefined && !/^[1-9][0-9]*$/.test(input.tokenId)) ||
    (input.version !== undefined && !/^[0-9]+$/.test(input.version))
  )
    throw new Error("Invalid slab identity.");
  const theme = portalSlabThemes[input.kindId] ?? neutralTheme;
  const portalName = input.portalName ?? theme.name;
  const matched = input.portalMatch === true;
  const ink = matched ? "#ffffff" : "#2c2341";
  const accent = matched ? "#e8d8ff" : theme.accent;
  const image = xml(rasterURI(input.imageURI));
  const average = (
    portalScoreCategories.reduce((sum, key) => sum + input.scores[key], 0) / 4
  ).toFixed(1);
  const identifier = input.tokenId
    ? `NFT #${input.tokenId}${input.version ? ` · ART V${input.version}` : ""}`
    : (input.previewLabel ?? "PREVIEW STUDY");
  const lines = titleLines(input.title);
  const stops = theme.foil
    .map(
      (color, i) =>
        `<stop offset="${(i * 100) / (theme.foil.length - 1)}%" stop-color="${color}"/>`
    )
    .join("");
  const label = xml(
    `${portalName}, ${input.title}, ${identifier}, overall ${average} out of 100. ${portalScoreCategories.map((key) => `${key} ${input.scores[key]}`).join(", ")}.`
  );
  const id = `slab-${input.kindId}-${input.tokenId ?? "preview"}-${input.version ?? "1"}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 720 1360" width="720" height="1360" role="img" aria-labelledby="${id}-title" data-slab-theme="${theme.id}" data-slab-case="${matched ? portalMatchCaseRecipe : "standard"}">
  <title id="${id}-title">${label}</title>
  <defs>
    <linearGradient id="${id}-edge" x2=".9" y2="1"><stop stop-color="#fbfcff"/><stop offset=".22" stop-color="#8f97ab"/><stop offset=".48" stop-color="#e5e9f6"/><stop offset=".73" stop-color="#777e94"/><stop offset="1" stop-color="#ecf1fc"/></linearGradient>
    <linearGradient id="${id}-match-edge" x2=".9" y2="1"><stop stop-color="#e8d4ff"/><stop offset=".12" stop-color="#8652cc"/><stop offset=".3" stop-color="#352255"/><stop offset=".48" stop-color="#a481e8"/><stop offset=".65" stop-color="#327e90"/><stop offset=".82" stop-color="#4d286f"/><stop offset="1" stop-color="#e0a9ef"/></linearGradient>
    <linearGradient id="${id}-match-glass" x2="1" y2="1"><stop stop-color="#654184"/><stop offset=".28" stop-color="#25213e"/><stop offset=".55" stop-color="#343259"/><stop offset=".8" stop-color="#42305a"/><stop offset="1" stop-color="#75518c"/></linearGradient>
    <linearGradient id="${id}-glass" x2="1" y2="1"><stop stop-color="#ecedfa"/><stop offset=".45" stop-color="#d4d7e7"/><stop offset="1" stop-color="#dce5ec"/></linearGradient>
    <linearGradient id="${id}-rainbow" x2="1" y2=".7">${stops}</linearGradient>
    <linearGradient id="${id}-paper" x2="1" y2="1"><stop stop-color="${theme.paper[0]}"/><stop offset=".53" stop-color="${theme.paper[1]}"/><stop offset="1" stop-color="${theme.paper[2]}"/></linearGradient>
    <linearGradient id="${id}-match-paper" x2="1" y2=".8"><stop stop-color="#24153e"/><stop offset=".3" stop-color="#493171"/><stop offset=".6" stop-color="#193e52"/><stop offset=".83" stop-color="#463161"/><stop offset="1" stop-color="#271a44"/></linearGradient>
    <linearGradient id="${id}-shine" x2="1" y2=".9"><stop stop-color="#fff" stop-opacity=".8"/><stop offset=".48" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".24"/></linearGradient>
    <radialGradient id="${id}-well"><stop stop-color="#3f3159"/><stop offset="1" stop-color="#191725"/></radialGradient>
    <filter id="${id}-shadow" x="-12%" y="-8%" width="124%" height="120%"><feDropShadow dx="0" dy="9" stdDeviation="7" flood-color="#20182e" flood-opacity=".25"/></filter>
    <clipPath id="${id}-label-clip"><rect x="56" y="60" width="608" height="272" rx="24"/></clipPath>
  </defs>
  <rect x="14" y="10" width="692" height="1338" rx="78" fill="url(#${id}-${matched ? "match-edge" : "edge"})" stroke="${matched ? "#9c7bc8" : "#636a7e"}" stroke-width="3" filter="url(#${id}-shadow)"/>
  <rect x="23" y="20" width="674" height="1318" rx="69" fill="url(#${id}-${matched ? "match-glass" : "glass"})" stroke="${matched ? "#e5cfff" : "#f8fbff"}" stroke-width="2"/>
  <rect x="34" y="31" width="652" height="1296" rx="59" fill="none" stroke="${matched ? "#24182f" : "#81879b"}" stroke-width="3"/>
  <rect x="40" y="37" width="640" height="1284" rx="54" fill="none" stroke="url(#${id}-rainbow)" stroke-width="${matched ? 7 : 5}"/>
  <path d="M43 110V85Q43 40 90 40H590" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".72"/>
  <path d="M680 1210v53q0 60-60 60H126" fill="none" stroke="#fff" stroke-width="3" opacity=".58"/>
  <path d="M25 146v1022M695 205v924" stroke="#fff" stroke-width="3" opacity=".4"/>
  ${
    matched
      ? `<g fill="url(#${id}-rainbow)" stroke="#e9ddff" stroke-opacity=".4" stroke-width=".7">
    <path d="M26 170L34 188V318L26 300ZM26 470L34 488V618L26 600ZM26 770L34 788V918L26 900ZM26 1070L34 1088V1208L26 1190Z" opacity=".8"/>
    <path d="M694 190L686 208V338L694 320ZM694 490L686 508V638L694 620ZM694 790L686 808V938L694 920ZM694 1090L686 1108V1228L694 1210Z" opacity=".8"/>
    <path d="M96 26H285L300 32H89ZM435 26H624L631 32H420Z" opacity=".85"/>
    <path d="M88 1330H292L310 1324H80ZM428 1330H632L640 1324H410Z" opacity=".7"/>
    <path d="M67 346H315L323 340H75ZM405 346H653L645 340H397Z" opacity=".8"/>
  </g>`
      : ""
  }
  <rect x="53" y="57" width="614" height="278" rx="28" fill="${matched ? `url(#${id}-rainbow)` : "#838197"}" stroke="${matched ? "#f6e5ff" : "#76748b"}" stroke-width="2"/>
  <rect x="56" y="60" width="608" height="272" rx="24" fill="url(#${id}-${matched ? "match-paper" : "paper"})" stroke="#fff" stroke-width="2"/>
  <g clip-path="url(#${id}-label-clip)">
    ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<ellipse cx="545" cy="265" rx="${65 + i * 27}" ry="${95 + i * 25}" fill="none" stroke="url(#${id}-rainbow)" stroke-width="${i === 4 ? 3 : 1.4}" opacity="${matched ? ".7" : ".42"}" transform="rotate(-30 545 265)"/>`).join("")}
    <path d="M305 60l150 272h90L395 60z" fill="#fff" opacity="${matched ? ".06" : ".28"}"/>
    ${matched ? `<path d="M57 64H660M57 328H660" stroke="url(#${id}-rainbow)" stroke-width="7"/><path d="M409 79l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM638 80l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#e9ddff"/>` : ""}
  </g>
  <g font-family="Trebuchet MS,Arial,sans-serif" fill="${ink}">
    <text x="82" y="108" font-size="37" font-weight="900" letter-spacing="1">YUNIPALS<tspan font-size="18" fill="${accent}" dx="9">TCG</tspan></text>
    <rect x="81" y="122" width="229" height="25" rx="12.5" fill="${matched ? "#281b42" : "#fff"}" fill-opacity="${matched ? ".9" : ".65"}" stroke="url(#${id}-rainbow)" stroke-width="1.6"/>
    <text x="195" y="139" text-anchor="middle" font-size="12" font-weight="800" letter-spacing="1.7" fill="${accent}">${xml(portalName.toUpperCase().slice(0, 27))}</text>
    ${lines.map((line, i) => `<text x="82" y="${181 + i * 27}" font-size="25" font-weight="800">${xml(line)}</text>`).join("")}
    <text x="82" y="239" font-size="12" font-weight="800" letter-spacing="1.2">${xml(identifier.slice(0, 52))}</text>
    <text x="570" y="111" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="2" fill="${accent}">OVERALL</text>
    <text x="570" y="179" text-anchor="middle" font-size="69" font-weight="900" letter-spacing="-4">${average}</text>
    <text x="570" y="204" text-anchor="middle" font-size="13" font-weight="800" letter-spacing="1.4">GRADE / 100</text>
    <rect x="76" y="254" width="568" height="61" rx="13" fill="${matched ? "#161b35" : "#fff"}" fill-opacity="${matched ? ".85" : ".66"}" stroke="${matched ? "#a68bcb" : "#cec9dc"}" stroke-opacity=".6"/>
    ${portalScoreCategories.map((category, i) => `<g text-anchor="middle"><text x="${147 + i * 142}" y="274" font-size="10" font-weight="800" letter-spacing="1.1" fill="${accent}">${category.toUpperCase()}</text><text x="${147 + i * 142}" y="301" font-size="23" font-weight="900">${input.scores[category]}</text></g>`).join("")}
  </g>
  <rect x="44" y="354" width="632" height="928" rx="35" fill="url(#${id}-well)" stroke="${matched ? "#af8cd5" : "#747488"}" stroke-width="3"/>
  <rect x="52" y="362" width="616" height="912" rx="29" fill="none" stroke="url(#${id}-rainbow)" stroke-width="2" opacity=".9"/>
  <image x="64" y="374" width="592" height="888" preserveAspectRatio="xMidYMid meet" href="${image}" xlink:href="${image}"/>
  <rect x="61" y="371" width="598" height="894" rx="17" fill="none" stroke="#fff" stroke-opacity=".28"/>
  <path d="M48 420v-35q0-27 27-27h220" fill="none" stroke="#fff" stroke-width="2" opacity=".56"/>
  <path d="M61 101v218M660 71v159" stroke="url(#${id}-shine)" stroke-width="4" stroke-linecap="round"/>
  ${matched ? `<rect x="437" y="216" width="210" height="30" rx="15" fill="url(#${id}-rainbow)"/><rect x="439" y="218" width="206" height="26" rx="13" fill="#38204f"/><text x="542" y="236" text-anchor="middle" font-family="DejaVu Sans" font-size="13" font-weight="700" letter-spacing=".7" fill="#fff1c8">✦ PORTAL MATCH ✦</text>` : ""}
  <g transform="translate(360 1307)">
    ${matched ? `<path d="M0-22L21-11V11L0 22-21 11V-11Z" fill="#251a3e" stroke="url(#${id}-rainbow)" stroke-width="3"/><ellipse rx="12" ry="17" fill="none" stroke="url(#${id}-rainbow)" stroke-width="2"/><path d="M0-12L3-3 10 0 3 3 0 12-3 3-10 0-3-3Z" fill="#f2e5ff"/>` : `<circle r="15" fill="url(#${id}-rainbow)" stroke="#fff" stroke-width="1.5"/><path d="M0-10L8 0 0 10-8 0Z" fill="#fff" fill-opacity=".75"/><path d="M0-8V8M-6 0H6" stroke="${theme.accent}" stroke-width="1.1"/>`}
  </g>
  <g font-family="Trebuchet MS,Arial,sans-serif" font-size="9" font-weight="800" letter-spacing="2" fill="${matched ? "#edddff" : "#5f5875"}"><text x="78" y="1310">YUNIPALS GRADED</text><text x="642" y="1310" text-anchor="end">${xml(portalName.toUpperCase().slice(0, 22))}</text></g>
  </svg>`;
}

/** Names are short printable labels, never spell instructions or markup. */
export const portalCardNamePattern =
  /^[A-Za-z]+(?:['-][A-Za-z]+)*(?: [A-Za-z]+(?:['-][A-Za-z]+)*){1,3}$/;

/** Deterministic display derivative; the source artwork and its hash stay intact. */
export function renderNamedPortalArtwork(imageURI: string, cardName: string) {
  if (cardName.length > 32 || !portalCardNamePattern.test(cardName))
    throw new Error("Invalid portal card name.");
  const fontSize = Math.min(66, Math.floor(820 / (cardName.length * 0.78)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536">
    <defs>
      <linearGradient id="name-paper" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset=".5" stop-color="#f7edff"/><stop offset="1" stop-color="#ddd0fa"/></linearGradient>
      <linearGradient id="name-foil"><stop stop-color="#ae79ed"/><stop offset=".3" stop-color="#9ff3ef"/><stop offset=".65" stop-color="#fff3bc"/><stop offset="1" stop-color="#dc9bed"/></linearGradient>
    </defs>
    <image href="${xml(rasterURI(imageURI))}" width="1024" height="1536" preserveAspectRatio="xMidYMid meet"/>
    <rect x="67" y="1320" width="890" height="142" rx="68" fill="url(#name-foil)" stroke="#7525af" stroke-width="5"/>
    <rect x="76" y="1329" width="872" height="124" rx="60" fill="url(#name-paper)" stroke="#fff" stroke-width="3"/>
    <text x="512" y="${1391 + fontSize * 0.35}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="${fontSize}" fill="#7222ad">${xml(cardName.toUpperCase())}</text>
  </svg>`;
}

/** Reviewed native SVG silhouettes, keyed by immutable source artwork, never token ID.
 * These are the same outlines used by the legacy browser cutouts. Derivatives
 * inherit a silhouette only through their verified raw artwork hash. */
const portalArtworkOutlines: Readonly<Record<string, string>> = {
  "0xf5be7229195e6afaf80e2518d9b958c0cffe5325a0b3f499ba213d395b931beb":
    "M115 40H910C959 40 997 78 997 125V1410C997 1458 959 1495 910 1495H115C67 1495 29 1458 29 1410V125C29 78 67 40 115 40Z",
  "0x2e56baf3a192faa7e66929ab04013a83898f06678e0589b81b40f809f632eeb3":
    "M110 34H919C963 34 998 69 998 112V1422C998 1468 961 1505 916 1505H111C65 1505 29 1468 29 1422V112C29 69 65 34 110 34Z"
};

export const portalArtworkCutoutRecipe = "portal-artwork/reviewed-outline-v1";
export function renderPortalArtworkCutout(
  imageURI: string,
  rawArtworkHash: string
) {
  const outline = portalArtworkOutlines[rawArtworkHash.toLowerCase()];
  if (!outline) return null; // Unreviewed artwork retains its own alpha.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536">
    <defs><clipPath id="card-outline"><path d="${outline}"/></clipPath></defs>
    <image href="${xml(rasterURI(imageURI))}" width="1024" height="1536" preserveAspectRatio="xMidYMid meet" clip-path="url(#card-outline)"/>
  </svg>`;
}

/** Thin translucent edge layers preserve the source frame, including black and serum finishes.
 * This deterministic mask never paints the character or the name panel. */
export const portalMatchBorderRecipe = "portal-match/fused-edge-v2";
export function renderPortalMatchArtwork(
  imageURI: string,
  rawArtworkHash?: string
) {
  const outline =
    rawArtworkHash && portalArtworkOutlines[rawArtworkHash.toLowerCase()];
  const image = xml(rasterURI(imageURI));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536" viewBox="0 0 1024 1536">
    <defs><linearGradient id="match-foil" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#b9efff"/><stop offset=".18" stop-color="#d88cff"/><stop offset=".38" stop-color="#ffe4a3"/>
      <stop offset=".55" stop-color="#78ead1"/><stop offset=".75" stop-color="#d889ff"/><stop offset="1" stop-color="#b9efff"/>
    </linearGradient><mask id="match-alpha" mask-type="alpha"><image href="${image}" width="1024" height="1536" preserveAspectRatio="xMidYMid meet"/></mask></defs>
    <image href="${image}" width="1024" height="1536" preserveAspectRatio="xMidYMid meet"/>
    <g mask="url(#match-alpha)">
    ${
      outline
        ? `<path d="${outline}" fill="none" stroke="url(#match-foil)" stroke-width="22" opacity=".65"/>`
        : `<rect x="18" y="18" width="988" height="1500" rx="54" fill="none" stroke="url(#match-foil)" stroke-width="18" opacity=".55"/>
    <rect x="33" y="33" width="958" height="1470" rx="44" fill="none" stroke="url(#match-foil)" stroke-width="5" opacity=".9"/>
    <path d="M42 110L42 64Q42 42 64 42H110M914 1494H960Q982 1494 982 1472V1426" fill="none" stroke="#fff" stroke-width="4" opacity=".75"/>`
    }
    </g>
  </svg>`;
}

/** PROMO is independent provenance, and can be added after a card has been graded. */
export function renderPromoArtwork(imageURI: string, slab: boolean) {
  const width = slab ? 720 : 1024,
    height = slab ? 1360 : 1536;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <image href="${xml(rasterURI(imageURI))}" width="${width}" height="${height}"/>
    <rect x="${slab ? 285 : 398}" y="${slab ? 337 : 54}" width="${slab ? 150 : 228}" height="${slab ? 28 : 52}" rx="14" fill="#54208b" stroke="#e9caff" stroke-width="2"/>
    <text x="${width / 2}" y="${slab ? 357 : 90}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" font-size="${slab ? 18 : 32}" fill="#fff">PROMO</text>
  </svg>`;
}
