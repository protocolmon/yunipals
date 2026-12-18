// Requirements for Base Score. Each holding can
// satisfy at most one requirement, even when it has several special traits.
const classic = [
  "Uniair",
  "Uniaqua",
  "Unibranch",
  "Unichick",
  "Unicursed",
  "Unidonkey",
  "Unidragon",
  "Unifairy",
  "Unikles",
  "Unisheep",
  "Uniturtle"
];
const unlimited = [
  "Unishiba",
  "Uniphoenix",
  "Unigiraffe",
  "Unitiger",
  "Unipanda",
  "Unibull",
  "Unizilla",
  "Unioctopus"
];
const colors = ["Green", "Red", "Blue", "Yellow", "Purple", "Black"];
export const rainbowColors = ["Light Rainbow", "Dark Rainbow"];
export const rainbowTypes = new Set(classic.map((type) => "Rainbow " + type));
const binance = [
  "Baby Uniair",
  "Baby Unicursed",
  "Baby Unidonkey",
  "Baby Unisheep",
  "Baby Uniturtle",
  "Binance Baby Unidragon"
];
const families = new Map([
  ["Binance Babies", binance],
  [
    "Baby Polymon",
    classic.map((t) => "Baby " + t).filter((t) => !binance.includes(t))
  ],
  ["Exomon", classic.map((t) => t.replace(/^Uni/, "Exo"))],
  ["Ghost Realm", classic.map((t) => "Ghost " + t)],
  ["Crystal", classic.map((t) => "Crystal " + t)]
]);
const requirements = new Map([
  ...families,
  ["Winter Wonderland", classic],
  ["Haunted Hills", classic],
  ["Santa's Wonderland", unlimited],
  ["Shades of Gold", [...classic, ...unlimited]]
]);
for (const type of classic) {
  for (const edition of ["Genesis", "First Edition"]) {
    requirements.set(edition + " " + type, [...colors, ...rainbowColors]);
  }
}
for (const type of unlimited) requirements.set("Unlimited " + type, colors);

function slot(traits: Record<string, string>): [string, string] | undefined {
  const { Type: type, Color: color, Background: background } = traits;
  for (const [family, types] of families) {
    if (types.includes(type)) return [family, type];
  }
  const species = type.replace(/^Rainbow /, "");
  if (
    classic.includes(species) &&
    ["Winter Wonderland", "Haunted Hills"].includes(background)
  )
    return [background, species];
  if (
    unlimited.includes(type) &&
    ["Winter Wonderland", "Winter Wonderland Santa"].includes(background)
  )
    return ["Santa's Wonderland", type];
  if (["Pure Gold", "Rose Gold", "White Gold"].includes(color))
    return ["Shades of Gold", type];
  if (classic.includes(species)) {
    const edition =
      traits["First Edition"] === "Yes" ? "First Edition" : "Genesis";
    return [edition + " " + species, color];
  }
  if (unlimited.includes(type)) return ["Unlimited " + type, color];
}

export class BaseChallenges {
  private readonly filled = new Map<string, Set<string>>();

  add(traits: Record<string, string>) {
    const match = slot(traits);
    if (!match) return;
    const [set, value] = match;
    if (!requirements.get(set)?.includes(value)) return;
    if (!this.filled.has(set)) this.filled.set(set, new Set());
    this.filled.get(set)!.add(value);
    return set;
  }

  completed() {
    const sets: string[] = [];
    let slots = 0;
    for (const [name, required] of requirements) {
      if (this.filled.get(name)?.size === required.length) {
        sets.push(name);
        slots += required.length;
      }
    }
    return { sets, slots };
  }
}
