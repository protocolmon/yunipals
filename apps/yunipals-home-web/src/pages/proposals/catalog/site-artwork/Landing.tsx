import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";

import { ARTWORK, FORMATS, type Artwork } from "./artwork";
import { buildBrief } from "./brief";

const HEADING = "font-display text-2xl text-ink sm:text-3xl";
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape focus-visible:ring-offset-2";

const PRINCIPLES: { title: string; text: string }[] = [
  {
    title: "The frame decides the shape",
    text: "Every place on the site has a fixed shape, and each picture is drawn for the shape of its place: 4:3 scenes on the home page, a wide strip under a page heading, a separate phone version for the main banner."
  },
  {
    title: "A safe zone for every picture",
    text: "Characters and everything that matters stay in the centre; the edges hold only sky, ground and scenery. The same file can then be cropped a little differently on a computer and on a phone without cutting anyone off."
  },
  {
    title: "Sharp and light",
    text: "Files are about twice the size they are shown at, so they stay sharp on high-resolution screens, and are saved as WebP so they still load quickly."
  }
];

const PAGE_CHANGES = [
  "Home page sections keep a fixed 4:3 frame on a computer and 16:10 when the picture sits above the text. The blurred glow behind the pictures goes away.",
  "The home page banner switches to the phone file on narrow screens, and the phone layout leaves the characters visible below the text.",
  "On tablets the grading picture keeps a 4:3 frame instead of a wide strip.",
  "The Featured cards in the Collection and Play menus show their own pictures instead of reusing a page's picture.",
  "The serum bottles and the brand kit logo use the larger files at the same size on the page."
];

/** The 4:3 scene with the two crops and the safe zone between them. */
function SafeZoneDiagram() {
  return (
    <figure className="space-y-3">
      <div
        role="img"
        aria-label="A 4:3 picture. A phone crop removes a thin strip at the top and bottom, a square crop removes the sides, and the safe zone is the area both crops keep."
        className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-gradient-to-b from-lavender/60 via-grape/20 to-success/30"
      >
        <div className="absolute inset-x-0 top-[8.33%] h-5/6 border-y-2 border-dashed border-ink/40" />
        <div className="absolute inset-y-0 left-[12.5%] w-3/4 border-x-2 border-dashed border-grape/60" />
        <div className="absolute left-[12.5%] top-[8.33%] flex h-5/6 w-3/4 items-center justify-center rounded-xl bg-white/50 ring-2 ring-grape">
          <span className="rounded-full bg-white px-3 py-1 text-xs font-extrabold text-grape">
            Safe zone · 1200 × 1000
          </span>
        </div>
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span>Whole picture: 1600 × 1200, 4:3, on a computer</span>
        <span>
          <span className="font-bold text-ink">Grey dashes:</span> 16:10 on a
          phone
        </span>
        <span>
          <span className="font-bold text-grape">Purple dashes:</span> as narrow
          as 1:1
        </span>
      </figcaption>
    </figure>
  );
}

function ArtworkCard({ art, number }: { art: Artwork; number: number }) {
  const format = FORMATS[art.format];
  return (
    <li className="grid gap-5 rounded-2xl border border-line p-5 sm:grid-cols-[13rem_1fr] sm:p-6">
      <div>
        {art.now && (
          <figure>
            <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-line/50">
              <img
                src={art.now.src}
                alt=""
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <figcaption className="mt-2 text-xs text-muted">
              <span className="font-bold text-ink">Now:</span> {art.now.size}
            </figcaption>
          </figure>
        )}
      </div>
      <div className="min-w-0 space-y-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-grape">
            {number}. {art.page}
          </p>
          <h3 className="mt-1 font-display text-xl text-ink">{art.title}</h3>
          <p className="text-sm text-muted">{art.where}</p>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          <span className="font-bold text-ink">Today: </span>
          {art.problem}
        </p>
        <p className="text-sm leading-relaxed text-ink/80">
          <span className="font-bold text-ink">New picture: </span>
          {art.brief}
        </p>
        <dl className="grid gap-x-5 gap-y-1 rounded-xl bg-grape/10 p-3 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-bold text-ink">Format</dt>
          <dd className="text-muted">
            {format.name} · {format.shape} · {format.size}
          </dd>
          <dt className="font-bold text-ink">File</dt>
          <dd className="break-words text-muted">{art.file}</dd>
          <dt className="font-bold text-ink">References</dt>
          <dd className="text-muted">{art.references}</dd>
          {art.source && (
            <>
              <dt className="font-bold text-ink">Source</dt>
              <dd className="text-muted">{art.source}</dd>
            </>
          )}
        </dl>
      </div>
    </li>
  );
}

function BriefBlock() {
  const brief = useMemo(buildBrief, []);
  const [status, setStatus] = useState("");

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(brief);
      setStatus("Brief copied.");
    } catch {
      setStatus("Copying is blocked here. Select the text and copy it.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void copyBrief()}
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-full bg-grape px-5 text-sm font-extrabold text-white transition hover:bg-grape/90",
            FOCUS
          )}
        >
          {status === "Brief copied." ? (
            <Check aria-hidden="true" size={16} />
          ) : (
            <Copy aria-hidden="true" size={16} />
          )}
          Copy the brief
        </button>
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      </div>
      <pre
        tabIndex={0}
        aria-label="Brief for the image generator"
        className={cn(
          "max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-2xl bg-ink p-5 text-xs leading-relaxed text-white/90",
          FOCUS
        )}
      >
        {brief}
      </pre>
    </div>
  );
}

export function Landing() {
  const pages = [...new Set(ARTWORK.map((art) => art.page))];

  return (
    <div className="space-y-14">
      <p className="max-w-3xl rounded-2xl bg-grape/10 px-5 py-4 text-ink">
        <span className="font-extrabold">Concept.</span> None of these pictures
        exist yet. This page is the brief for making them: which pictures, in
        which shape and what each one shows. The pages change only once the
        pictures are approved.
      </p>

      <section className="max-w-3xl space-y-4 text-lg leading-relaxed text-muted">
        <h2 className={HEADING}>Why change them</h2>
        <p>
          Most pictures on the site were made as one wide banner, then reused
          wherever a picture was needed. The places they go are other shapes:
          nearly square beside text on a computer, wide above it on a phone. So
          the site either crops them, cutting off Yunipals, or fills the empty
          space around them with a blurred glow. Some are also too small and
          look soft on sharp screens.
        </p>
        <p>
          We checked every page on a computer and on a phone and measured each
          picture against its frame, menus included. Sixteen pictures need a new
          version.
        </p>
      </section>

      <section className="space-y-6">
        <h2 className={HEADING}>How every picture is made</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {PRINCIPLES.map((principle, index) => (
            <li
              key={principle.title}
              className="rounded-2xl border border-line p-5"
            >
              <p className="font-display text-3xl text-grape">{index + 1}</p>
              <h3 className="mt-2 font-bold text-ink">{principle.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {principle.text}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-6">
        <h2 className={HEADING}>Formats and safe zones</h2>
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_1.1fr]">
          <SafeZoneDiagram />
          <dl className="space-y-4">
            {Object.values(FORMATS).map((format) => (
              <div key={format.key}>
                <dt className="font-bold text-ink">
                  {format.name}{" "}
                  <span className="font-semibold text-muted">
                    · {format.shape} · {format.size}
                  </span>
                </dt>
                <dd className="mt-1 text-sm leading-relaxed text-muted">
                  {format.safe}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="space-y-6">
        <h2 className={HEADING}>The sixteen pictures</h2>
        {pages.map((page) => (
          <div key={page} className="space-y-4">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted">
              {page}
            </h3>
            <ol className="space-y-4">
              {ARTWORK.map((art, index) =>
                art.page === page ? (
                  <ArtworkCard key={art.key} art={art} number={index + 1} />
                ) : null
              )}
            </ol>
          </div>
        ))}
      </section>

      <section className="max-w-3xl space-y-4">
        <h2 className={HEADING}>Page changes once the pictures are approved</h2>
        <ul className="list-disc space-y-2 pl-5 text-muted">
          {PAGE_CHANGES.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className={HEADING}>The brief for the image generator</h2>
        <p className="max-w-3xl text-muted">
          The pictures are made in Codex with its built-in image generator, as
          the repository rules require. Open Codex in the repository and paste
          this brief. It holds everything on this page.
        </p>
        <BriefBlock />
      </section>
    </div>
  );
}
