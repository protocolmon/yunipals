export const COMIC_PAGES = ["COVER", "SF1", "SF2", "FINAL"] as const;
export type ComicPageId = (typeof COMIC_PAGES)[number];
export const COMIC_IMAGE_POLICY = {
  model: "gpt-image-2.6-sunburst",
  quality: "high",
  size: "1024x1536",
  pages: 4
} as const;

export type ArenaComicManifest = {
  version: "arena-comic/v1";
  tournamentId: string;
  inputHash: string;
  outcomeHash: string;
  championId: string;
  title: string;
  pages: Array<{
    id: ComicPageId;
    image: string;
    sha256: string;
    width: 1024;
    height: 1536;
    alt: string;
  }>;
  pdf: string;
};

export function parseArenaComic(value: unknown): ArenaComicManifest {
  const m = value as ArenaComicManifest;
  const hash = /^0x[0-9a-f]{64}$/;
  const text = (value: unknown, maximum: number) =>
    typeof value === "string" && value.length > 0 && value.length <= maximum;
  const url = (value: unknown) => {
    if (!text(value, 2048)) return false;
    try {
      const parsed = new URL(value as string);
      return (
        parsed.protocol === "https:" && !parsed.username && !parsed.password
      );
    } catch {
      return false;
    }
  };
  if (
    !m ||
    m.version !== "arena-comic/v1" ||
    !/^[1-9][0-9]*$/.test(m.tournamentId) ||
    !hash.test(m.inputHash) ||
    !hash.test(m.outcomeHash) ||
    !text(m.championId, 200) ||
    !text(m.title, 512) ||
    !url(m.pdf) ||
    !Array.isArray(m.pages) ||
    m.pages.length !== 4 ||
    m.pages.some(
      (page, i) =>
        !page ||
        page.id !== COMIC_PAGES[i] ||
        !url(page.image) ||
        !/^[0-9a-f]{64}$/.test(page.sha256) ||
        page.width !== 1024 ||
        page.height !== 1536 ||
        !text(page.alt, 500)
    )
  ) {
    throw new Error("Invalid four-page comic manifest.");
  }
  return m;
}
