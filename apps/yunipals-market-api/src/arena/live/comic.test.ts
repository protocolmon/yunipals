import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { comicPrompts, renderComic } from "./comic";
import { productionValidator } from "./adjudication";
import {
  COMIC_PAGES,
  parseArenaComic
} from "@protopals/yunipals-market-core/arenaComic";
import { ArenaMediaApi, type MediaReference, type MediaTask } from "./mediaApi";
import type { LiveFrozenInput } from "./input";
import type { Pool } from "pg";
import type { NativeArenaProvider } from "./nativeProvider";

const input = JSON.parse(
  await readFile(
    new URL("./fixtures/pilot-input.json", import.meta.url),
    "utf8"
  )
) as LiveFrozenInput;
const candidate = JSON.parse(
  await readFile(
    new URL("./fixtures/pilot-outcome.json", import.meta.url),
    "utf8"
  )
);
const validation = await productionValidator(resolve("../.."))(
  input,
  candidate
);
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

test("four pages preserve bracket, final health, energy and reference identity", () => {
  const pages = comicPrompts(input, candidate, validation);
  assert.deepEqual(
    pages.map((page) => page.id),
    COMIC_PAGES
  );
  for (const [index, page] of pages.entries()) {
    assert.ok(page.prompt.length < 24000);
    const result = validation.matches[index === 0 ? 2 : index - 1]!;
    assert.ok(page.prompt.includes(JSON.stringify(result.health)));
    assert.ok(page.prompt.includes(JSON.stringify(result.energy)));
    assert.ok(page.prompt.includes(result.winnerId));
    assert.equal(page.fighters.length, index === 0 ? 4 : 2);
  }
  assert.throws(() =>
    comicPrompts(input, candidate, { ...validation, valid: false })
  );
  assert.throws(() =>
    comicPrompts(input, candidate, {
      ...validation,
      matches: validation.matches.map(({ health, ...rest }) => rest)
    })
  );
  assert.throws(() =>
    comicPrompts(
      input,
      { ...candidate, matches: [...candidate.matches].reverse() },
      validation
    )
  );
});

test("complete comic has immutable ordered pages, NFT metadata and a four-page PDF", async () => {
  const root = await mkdtemp(join(tmpdir(), "comic-publication-"));
  try {
    await mkdir(join(root, "public"));
    execFileSync("python3", [
      "-c",
      "from PIL import Image\nimport sys\nImage.new('RGB',(1024,1536),'#8855aa').save(sys.argv[1])",
      join(root, "render.png")
    ]);
    const ref: MediaReference = {
      file: "render.png",
      sha256: digest(await readFile(join(root, "render.png")))
    };
    const order: string[] = [];
    const mock = {
      reserve: async (
        _deployment: string,
        _id: string,
        asset: string,
        request: { comic: boolean; references: unknown[] }
      ) => {
        order.push(asset);
        assert.equal(request.comic, true);
        assert.equal(
          request.references.length,
          asset.startsWith("COVER") ? 5 : 3
        );
      },
      step: async () => ({ state: "completed", response: { local: ref } })
    } as unknown as ArenaMediaApi;
    const result = await renderComic({
      api: mock,
      deployment: "test:comic",
      id: "1",
      incarnation: `0x${"a".repeat(64)}`,
      job: root,
      input: { ...input, tournamentId: "1" },
      candidate,
      validation,
      refs: new Map(input.roster.map((f) => [f.id, ref])),
      island: ref,
      publicOrigin: "https://example.test/arena",
      appOrigin: "https://example.test"
    });
    assert.equal(result.state, "ready");
    assert.deepEqual(order, [
      "SF1/image",
      "SF2/image",
      "FINAL/image",
      "COVER/image"
    ]);
    const manifest = parseArenaComic(
      JSON.parse(await readFile(join(root, "public/comic.json"), "utf8"))
    );
    assert.deepEqual(
      manifest.pages.map((p) => p.id),
      COMIC_PAGES
    );
    const metadata = JSON.parse(
      await readFile(join(root, "public/metadata.json"), "utf8")
    );
    assert.equal(metadata.image, manifest.pages[0]!.image);
    assert.equal(metadata.properties.manifest_sha256, result.sha256);
    assert.equal(
      (await readFile(join(root, "public/comic.pdf")))
        .subarray(0, 5)
        .toString(),
      "%PDF-"
    );
    const pdf = (await readFile(join(root, "public/comic.pdf"))).toString(
      "latin1"
    );
    assert.equal((pdf.match(/\/Type \/Page\b/g) ?? []).length, 4);
    const { buildMediaPublication } = await import("./mediaPublication");
    const { verifyPublicComic } = await import("./comicPublication");
    await writeFile(
      join(root, "public/input.json"),
      JSON.stringify({
        inputSha256: manifest.inputHash.slice(2),
        input: { ...input, tournamentId: "1" }
      })
    );
    await writeFile(
      join(root, "public/outcome.json"),
      JSON.stringify({
        inputSha256: manifest.inputHash.slice(2),
        outcomeSha256: manifest.outcomeHash.slice(2),
        outcome: candidate
      })
    );
    await writeFile(join(root, "public/receipts.json"), "[]");
    const publication = await buildMediaPublication(join(root, "public"), {
      deployment: `8453:0x${"1".repeat(40)}:comic`,
      tournamentId: "1",
      incarnation: `0x${"a".repeat(64)}`,
      inputHash: manifest.inputHash,
      outcomeHash: manifest.outcomeHash
    });
    const fetcher = async (url: string | URL | Request) =>
      new Response(
        Uint8Array.from(
          await readFile(
            join(
              root,
              "public",
              new URL(String(url)).pathname.split("/").at(-1)!
            )
          )
        )
      );
    assert.match(
      await verifyPublicComic(
        publication.manifest,
        "https://example.test/arena",
        fetcher
      ),
      /metadata.json\?incarnation=0x/
    );
    await assert.rejects(
      verifyPublicComic(
        publication.manifest,
        "https://example.test/arena",
        async () => new Response("corrupted")
      ),
      /differs/
    );
    await writeFile(join(root, "public/SF1.png"), "changed after acceptance");
    await assert.rejects(
      buildMediaPublication(join(root, "public"), {
        deployment: `8453:0x${"1".repeat(40)}:comic`,
        tournamentId: "1",
        incarnation: `0x${"a".repeat(64)}`,
        inputHash: manifest.inputHash,
        outcomeHash: manifest.outcomeHash
      }),
      /differ/
    );

    assert.throws(() =>
      parseArenaComic({ ...manifest, pages: manifest.pages.slice(1) })
    );
    assert.throws(() =>
      parseArenaComic({ ...manifest, pages: [...manifest.pages].reverse() })
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("interrupted image submission resumes a matching disk receipt without another charge", async () => {
  const root = await mkdtemp(join(tmpdir(), "comic-recovery-"));
  let requests = 0,
    updates = 0;
  try {
    const db = {
      query: async () => {
        updates++;
        return { rows: [] };
      }
    } as unknown as Pool;
    const native = {
      service: { deployment: "test:comic" }
    } as unknown as NativeArenaProvider;
    const api = new ArenaMediaApi(
      db,
      "test-key",
      async () => {
        requests++;
        throw new Error("must not submit");
      },
      native,
      root
    );
    const bytes = Buffer.from("saved-image"),
      file = "comic-SF1.png";
    await writeFile(join(root, file), bytes);
    const task = {
      request_id: "request-1",
      state: "submitting",
      request: {
        kind: "image",
        comic: true,
        prompt: "accepted battle",
        references: []
      },
      response: null,
      reserved_microusd: "150000",
      actual_microusd: null
    } as MediaTask;
    // Exercise recovery independently of canonical authorization (which happens before stepLocked).
    const step = (
      api as unknown as {
        comicStep: (
          d: string,
          id: string,
          a: string,
          r: string,
          i: string,
          t: MediaTask
        ) => Promise<MediaTask>;
      }
    ).comicStep.bind(api);
    assert.equal(
      (await step("test:comic", "1", "SF1/image", root, "opening", task)).state,
      "incomplete"
    );
    const { canonicalJson } = await import("../draw");
    await writeFile(
      join(root, "comic-SF1.receipt.json"),
      JSON.stringify({
        requestId: task.request_id,
        requestHash: digest(Buffer.from(canonicalJson(task.request))),
        response: { local: { file, sha256: digest(bytes) } }
      })
    );
    assert.equal(
      (await step("test:comic", "1", "SF1/image", root, "opening", task)).state,
      "completed"
    );
    assert.equal(updates, 1);
    await writeFile(join(root, file), "tampered");
    assert.equal(
      (await step("test:comic", "1", "SF1/image", root, "opening", task)).state,
      "incomplete"
    );
    assert.equal(requests, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("public NFT artifact URLs forward their immutable incarnation without a wallet", async () => {
  const { createArenaApp } = await import("./http");
  const service = {
    contractVersion: 3,
    contract: `0x${"1".repeat(40)}`,
    origin: "https://example.test",
    mediaKind: "comic",
    pool: {}
  } as unknown as import("./intake").ArenaIntake;
  const incarnation = `0x${"a".repeat(64)}`;
  let calls = 0;
  const app = createArenaApp(service, {
    entriesEnabled: false,
    media: {
      status: async () => ({}),
      artifact: async (id, name, _range, selector) => {
        calls++;
        assert.equal(id, "1");
        assert.equal(name, "metadata.json");
        assert.equal(selector?.incarnation, incarnation);
        assert.equal(selector?.publication, undefined);
        return Response.json({ name: "Yunipals Arena #1" });
      }
    }
  });
  assert.equal(
    (
      await app.request(
        `/tournaments/1/artifacts/metadata.json?incarnation=${incarnation}`
      )
    ).status,
    200
  );
  assert.equal(
    (
      await app.request(
        "/tournaments/1/artifacts/metadata.json?incarnation=bad"
      )
    ).status,
    400
  );
  assert.equal(calls, 1);
});

test("provider cost estimates count reasoning and image inputs without assuming cache discounts", async () => {
  const { estimatedImageMicrousd, estimatedRefereeMicrousd } =
    await import("./providerCost");
  assert.equal(
    estimatedImageMicrousd({
      input_tokens: 1000,
      output_tokens: 4000,
      input_tokens_details: { text_tokens: 200, image_tokens: 800 }
    }),
    127400
  );
  assert.equal(
    estimatedImageMicrousd({ input_tokens: 1000, output_tokens: 4000 }),
    128000
  );
  assert.equal(
    estimatedRefereeMicrousd({ input_tokens: 10000, output_tokens: 16000 }),
    185000
  );
  assert.equal(
    estimatedImageMicrousd({ input_tokens: -1, output_tokens: 4000 }),
    null
  );
});
