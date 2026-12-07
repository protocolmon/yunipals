import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ZoomIn } from "lucide-react";
import type { ArenaComicManifest } from "@protopals/yunipals-market-core/arenaComic";
import {
  DialogHeader,
  DialogSurface,
  dialogButtonVariants
} from "@/components/ui/dialog";
import { TokenArtwork } from "@/components/TokenArtwork";

export function ComicReader({ comic }: { comic: ArenaComicManifest }) {
  const dialogTitle = useId();
  const [page, setPage] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const zoomButton = useRef<HTMLButtonElement>(null);
  const current = comic.pages[page]!;
  useEffect(() => setPage(0), [comic.tournamentId]);
  useEffect(() => {
    const next = comic.pages[page + 1];
    if (next) {
      const image = new Image();
      image.src = next.image;
    }
  }, [comic, page]);
  const close = () => {
    dialog.current?.close();
    zoomButton.current?.focus();
  };
  return (
    <section
      aria-label={comic.title}
      className="space-y-4"
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft")
          setPage((value) => Math.max(0, value - 1));
        if (event.key === "ArrowRight")
          setPage((value) => Math.min(3, value + 1));
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">{comic.title}</h2>
        <a
          href={comic.pdf}
          className={dialogButtonVariants({ variant: "secondary" })}
          target="_blank"
          rel="noreferrer"
        >
          <Download size={18} aria-hidden="true" /> Download PDF
        </a>
      </div>
      <div className="mx-auto aspect-[2/3] w-full max-w-2xl overflow-hidden rounded-card bg-ink">
        <TokenArtwork
          src={current.image}
          alt={current.alt}
          className="object-contain"
          eager
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          className={dialogButtonVariants({ variant: "secondary" })}
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
          aria-label="Previous comic page"
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <p role="status" aria-live="polite">
          {page === 0 ? "Cover" : page === 3 ? "Final" : `Semifinal ${page}`} ·{" "}
          {page + 1} / 4
        </p>
        <button
          type="button"
          className={dialogButtonVariants({ variant: "secondary" })}
          disabled={page === 3}
          onClick={() => setPage(page + 1)}
          aria-label="Next comic page"
        >
          <ChevronRight aria-hidden="true" />
        </button>
        <button
          ref={zoomButton}
          type="button"
          className={dialogButtonVariants({ variant: "secondary" })}
          onClick={() => dialog.current?.showModal()}
        >
          <ZoomIn size={18} aria-hidden="true" /> Enlarge
        </button>
      </div>
      <DialogSurface
        ref={dialog}
        size="xl"
        className="max-w-6xl"
        aria-labelledby={dialogTitle}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <DialogHeader
          id={dialogTitle}
          title={current.alt}
          eyebrow={comic.title}
          onClose={close}
        />
        <img
          src={current.image}
          alt={current.alt}
          width={1024}
          height={1536}
          className="mt-4 h-auto w-full"
        />
      </DialogSurface>
    </section>
  );
}
