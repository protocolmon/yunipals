import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  injectMetadata,
  metadataHtml,
  resolvePageMetadata,
  sitemapPaths,
  validTokenId
} from "./metadata";
import { proposalPreviews } from "./proposals";

const config = {
  siteOrigin: "https://example.test",
  exomonEnabled: true,
  staticRevision: "abc123"
};
const resolve = (path: string) =>
  resolvePageMetadata(new URL(path, config.siteOrigin), config);

test("collection variants have distinct images and stable canonical URLs", () => {
  const paths = [
    "/collection",
    "/collection/tcg",
    "/collection/og-base",
    "/collection/islands",
    "/collection/exomon"
  ];
  assert.equal(new Set(paths.map((p) => resolve(p).image)).size, paths.length);
  for (const path of paths) assert.equal(resolve(path).status, 200, path);
  assert.equal(
    resolve("/collection/tcg?sort=rarity-desc&utm_source=test").canonical,
    "https://example.test/collection/tcg"
  );
  assert.equal(
    resolve("/leaderboard?chain=solana&other=x").canonical,
    "https://example.test/leaderboard?category=og"
  );
  assert.equal(
    resolve("/leaderboard?category=base&metric=total-rarity").canonical,
    "https://example.test/leaderboard"
  );
  assert.equal(
    resolve("/leaderboard").canonical,
    "https://example.test/leaderboard"
  );
});

test("the home page has its own title and no collection redirect", () => {
  const home = resolve("/");
  assert.equal(home.status, 200);
  assert.equal(home.redirect, undefined);
  assert.equal(home.title, "Yunipals — Collect, battle and explore");
  assert.equal(home.canonical, "https://example.test/");
  assert.equal(resolve("/?utm_source=test").redirect, undefined);
  assert.equal(
    resolve("/?utm_source=test&fbclid=x&ref=discord").redirect,
    undefined
  );
});

test("legacy aliases preserve navigation and point to the current routes", () => {
  // The collection used to live at `/`.
  assert.equal(resolve("/?edition=tcg").redirect, "/collection/tcg");
  assert.equal(
    resolve("/?edition=tcg&sort=rarity-desc").redirect,
    "/collection/tcg?sort=rarity-desc"
  );
  assert.equal(
    resolve("/?chain=base").redirect,
    "/collection/og-base?chain=base"
  );
  assert.equal(
    resolve("/?collection=islands&owner=0xabc").redirect,
    "/collection/islands?owner=0xabc"
  );
  assert.equal(resolve("/?chain=solana").redirect, "/collection/exomon");
  assert.equal(resolve("/collection?edition=tcg").redirect, "/collection/tcg");
  assert.equal(resolve("/exomon").redirect, "/collection/exomon");
  assert.equal(
    resolve(
      "/exomon?rarityMin=50&rarityMax=80&t.Type=Exodragon&sort=rarity-asc"
    ).redirect,
    "/collection/exomon?t.Type=Exodragon&sort=rarity-asc&rarityCappedMin=50&rarityCappedMax=80"
  );
  assert.equal(resolve("/collection/123").redirect, "/collection/ethereum/123");
  assert.equal(resolve("/portals/cards/123").redirect, "/grading/cards/123");
  assert.equal(
    resolve("/collection/base-islands/12").redirect,
    "/collection/base-islands-v2/12"
  );
  // With Exomon off the app itself leads on to the collection.
  const exomonOff = resolvePageMetadata(
    new URL("/collection/exomon", config.siteOrigin),
    { ...config, exomonEnabled: false }
  );
  assert.equal(exomonOff.redirect, undefined);
  assert.equal(exomonOff.canonical, "https://example.test/collection");
});

test("detail URLs validate uint256 IDs, collections and Solana feature gating", () => {
  assert.equal(validTokenId((2n ** 256n - 1n).toString()), true);
  for (const id of ["-1", "01", "1.1", "abc", (2n ** 256n).toString()])
    assert.equal(validTokenId(id), false);
  assert.equal(resolve("/collection/ethereum/123").asset?.kind, "token");
  assert.equal(resolve("/grading/cards/123").asset?.kind, "portal-card");
  assert.equal(resolve("/grading/tokens/123").asset?.kind, "portal-token");
  assert.equal(resolve("/collection/unknown/123").status, 404);
  assert.equal(resolve("/collection/ethereum/01").status, 404);
  assert.equal(
    resolvePageMetadata(
      new URL(
        "/collection/solana/11111111111111111111111111111111",
        config.siteOrigin
      ),
      { ...config, exomonEnabled: false }
    ).status,
    404
  );
});

test("utility routes carry indexing policies and proposals use their own copy", () => {
  for (const path of [
    "/orders",
    "/orders/activity",
    "/settings",
    "/grading/admin",
    "/boosters/setup/ypal",
    "/arena/anime/studio"
  ])
    assert.equal(resolve(path).robots, "noindex, follow");
  assert.equal(resolve("/settings").status, 200);
  assert.match(resolve("/proposals/pack-opening").title, /new way to open/);
  assert.match(
    resolve("/proposals/pack-opening").image,
    /proposal-pack-opening\.abc123\.png/
  );
  assert.equal(resolve("/proposals/nonexistent").status, 404);
});

test("initial HTML has one escaped metadata block and preserves application assets", () => {
  const source = readFileSync(
    new URL("../../../index.html", import.meta.url),
    "utf8"
  );
  const meta = {
    ...resolve("/boosters"),
    title: 'A <dragon> & "friends"',
    description: "</title><script>bad()</script>"
  };
  const html = injectMetadata(source, meta);
  assert.match(html, /A &lt;dragon&gt; &amp; &quot;friends&quot;/);
  assert.doesNotMatch(html, /<script>bad/);
  assert.equal((html.match(/property="og:image"/g) || []).length, 1);
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.match(html, /src="\/src\/main.tsx"/);
  assert.match(metadataHtml(meta), /content="1200"/);
  assert.throws(() => injectMetadata("<html></html>", meta), /markers/);
});

test("adventures and crew deep links have valid shared page metadata", () => {
  for (const path of ["/adventures", "/adventures?crewCard=503#daily-crew"]) {
    const meta = resolve(path);
    assert.equal(meta.status, 200);
    assert.equal(meta.title, "Adventures & alchemy — Yunipals");
    assert.equal(meta.canonical, "https://example.test/adventures");
    assert.equal(meta.robots, "index, follow");
    assert.equal(meta.card, "tcg");
    assert.match(
      metadataHtml(meta),
      /<title>Adventures &amp; alchemy — Yunipals<\/title>/
    );
  }
  const detail = resolve("/adventures/cards/503?crewCard=503#daily-crew");
  assert.equal(detail.status, 200);
  assert.equal(detail.title, "Yunipal #503 · Adventures & alchemy — Yunipals");
  assert.equal(detail.canonical, "https://example.test/adventures/cards/503");
  for (const path of [
    "/adventures/no-such-page",
    "/adventures/cards/abc",
    "/adventures/cards/01",
    `/adventures/cards/${2n ** 256n}`
  ]) {
    assert.equal(resolve(path).status, 404);
  }
});

test("direct gift links serve the application without putting claim secrets in metadata", () => {
  for (const path of [
    "/grading/gifts",
    "/grading/gifts/1",
    `/grading/gifts/${2n ** 256n - 1n}`
  ]) {
    const meta = resolve(`${path}#secret=private-claim-key`);
    assert.equal(meta.status, 200);
    assert.equal(meta.canonical, `https://example.test${path}`);
    assert.equal(JSON.stringify(meta).includes("private-claim-key"), false);
    assert.equal(meta.asset, undefined);
  }
  for (const id of ["abc", "-1", "01", String(2n ** 256n)]) {
    assert.equal(resolve(`/grading/gifts/${id}`).status, 404);
  }
});

test("comic arena direct links retain their routes and return page metadata", () => {
  for (const path of [
    "/arena",
    "/arena/comics",
    "/arena/1",
    "/arena/comics/1",
    "/arena/rules",
    "/arena/me",
    "/arena/me/comics",
    "/arena/rewards"
  ]) {
    const page = resolve(path);
    assert.equal(page.status, 200, path);
    assert.equal(page.redirect, undefined, path);
    assert.equal(page.canonical, `https://example.test${path}`, path);
    assert.equal(page.card, "arena", path);
  }
});

test("retired arena modes and invalid battle or comic IDs return not found", () => {
  for (const path of [
    "/arena/anime",
    "/arena/video",
    "/arena/history",
    "/arena/setup",
    "/arena/anime/1",
    "/arena/video/1",
    "/arena/comics/01",
    "/arena/comics/nope",
    "/arena/-1",
    `/arena/${2n ** 256n}`
  ]) {
    const page = resolve(path);
    assert.equal(page.status, 404, path);
    assert.equal(page.redirect, undefined, path);
  }
});

test("the sitemap lists each page at its own address and leaves old links out", () => {
  const paths = sitemapPaths(config);
  for (const path of [
    "/",
    "/collection",
    "/collection/og-base",
    "/collection/tcg",
    "/collection/islands",
    "/collection/exomon",
    "/leaderboard",
    "/leaderboard?category=og",
    "/adventures",
    "/arena/comics",
    "/proposals",
    "/proposals/site-artwork"
  ])
    assert.ok(paths.includes(path), path);
  for (const path of [
    "/?edition=tcg",
    "/?edition=airdrop",
    "/?collection=islands",
    "/?chain=solana",
    "/leaderboard?chain=solana",
    "/settings",
    "/orders"
  ])
    assert.ok(!paths.includes(path), path);
  for (const path of paths) {
    const page = resolve(path);
    assert.equal(page.redirect, undefined, path);
    assert.equal(page.canonical, new URL(path, config.siteOrigin).href, path);
  }
  assert.ok(
    !sitemapPaths({ ...config, exomonEnabled: false }).includes(
      "/collection/exomon"
    )
  );
});

test("every proposal folder has a preview entry, and every entry a folder", () => {
  const catalog = new URL("../../pages/proposals/catalog/", import.meta.url);
  const folders = readdirSync(catalog, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(new URL(`${entry.name}/index.ts`, catalog))
    )
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(Object.keys(proposalPreviews).sort(), folders);
  for (const slug of folders)
    assert.equal(resolve(`/proposals/${slug}`).status, 200, slug);
  assert.equal(resolve("/proposals/retired-idea").status, 404);
});
