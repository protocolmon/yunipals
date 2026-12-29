# Community proposals catalog

Each proposal starts as a concept with its own landing page. Proposals are plain code
in this folder: there is no form, database or admin screen. To publish one, add
its folder and ship the site.

- Catalog page: `/proposals` (linked from the footer)
- Proposal page: `/proposals/<slug>`

## The rule: one proposal, one folder

A proposal is contained in `catalog/<slug>/`. Adding, changing or removing a
proposal touches that folder and one shared entry, its preview:

- One entry outside the folder. The catalog page discovers every folder here
  that has an `index.ts` on its own, but the server only serves
  `/proposals/<slug>` for slugs listed in
  [`src/lib/social/proposals.ts`](../../../lib/social/proposals.ts). That entry
  holds the title, summary and picture for link previews and the sitemap.
  Without it, the proposal shows in the catalog but its own address answers
  404 when opened directly. A test checks that the folders and the entries
  match.
- No shared assets. Images, styles, components and helpers the proposal needs
  live inside its folder, not in `public/` or elsewhere in `src/`.
- No other edits: not to routes, the footer, the catalog page or other
  proposals.

A proposal may _use_ what the site already offers (theme tokens, `cn`,
`@/components`, `@/lib`, existing images in `public/`), but it must not change
any of it. If a proposal seems to need a change outside its folder, other than
its preview entry, copy what it needs into the folder instead.

## Folder layout

```
catalog/<slug>/
  index.ts       required: title, summary, author, date, landing
  Landing.tsx    required: the landing page body
  avatar.webp    required: the author's profile picture
  cover.webp     optional: image for the catalog card
  …              anything else the landing needs
```

The folder name is the slug and the URL: `catalog/my-idea/` is served at
`/proposals/my-idea`. Use lowercase letters, digits and hyphens.

## What `index.ts` exports

It exports one constant named `proposal`:

| Field         | Required | Notes                                                                      |
| ------------- | -------- | -------------------------------------------------------------------------- |
| `title`       | yes      | Shown on the card and as the page heading.                                 |
| `summary`     | yes      | One or two sentences. Card text and page introduction.                     |
| `author`      | yes      | `name`, `avatar` (profile picture) and an optional `link`.                 |
| `publishedAt` | yes      | ISO date, `YYYY-MM-DD`. The newest proposal is listed first.               |
| `status`      | no       | `concept` (default) or `accepted`; shown on the catalog and proposal page. |
| `cover`       | no       | Card image. Without it the card shows a plain gradient.                    |
| `optionCount` | no       | Number of options on the landing page, shown on the card.                  |
| `Landing`     | yes      | The landing page body, loaded lazily.                                      |

The full type is `ProposalDefinition` in [`types.ts`](types.ts).

## Add a proposal

1. **Create the folder** `catalog/<slug>/`.

2. **Add the images** to the folder and import them, so they ship with the
   proposal:
   - Profile picture: square, at least 192×192, WebP or PNG.
   - Cover: any shape; it is fitted inside a 176px-tall card header.

3. **Write the landing page** in `Landing.tsx`. Export a component named
   `Landing` that takes no props. The page shell already renders the back
   link, title, summary and author, so the landing starts with the body: the
   idea, then the options.

   ```tsx
   export function Landing() {
     return (
       <section className="max-w-3xl space-y-4 text-lg leading-relaxed text-muted">
         <h2 className="font-display text-2xl text-ink sm:text-3xl">
           The idea
         </h2>
         <p>What this proposal is and why it matters.</p>
       </section>
     );
   }
   ```

   Present options however suits the idea: cards, images, a comparison table,
   or something interactive. Follow the repository `AGENTS.md` (Tailwind theme
   tokens, `cn`, named exports, accessible markup).

4. **Add its preview** to `src/lib/social/proposals.ts`, keyed by the slug.
   The picture is a path from the app folder, so it can be one in `public/` or
   in the proposal's folder:

   ```ts
   "my-idea": {
     title: "My idea",
     description: "One or two sentences about the idea.",
     artwork: "src/pages/proposals/catalog/my-idea/cover.webp"
   }
   ```

5. **Describe the proposal** in `index.ts`, reusing the preview's title and
   summary so they never disagree:

   ```ts
   import { proposalPreviews } from "@/lib/social/proposals";
   import { lazy } from "react";

   import type { ProposalDefinition } from "../types";
   import avatar from "./avatar.webp";
   import cover from "./cover.webp";

   export const proposal: ProposalDefinition = {
     title: proposalPreviews["my-idea"].title,
     summary: proposalPreviews["my-idea"].description,
     author: {
       name: "Author name",
       avatar,
       link: "https://example.com/author"
     },
     publishedAt: "2026-11-10",
     cover,
     optionCount: 3,
     Landing: lazy(() =>
       import("./Landing").then((module) => ({ default: module.Landing }))
     )
   };
   ```

6. **Check it** with `pnpm typecheck` and `pnpm test:social`, then open
   `/proposals` and `/proposals/<slug>` in `pnpm dev`; reload the proposal's
   own page to be sure it is served. The change should contain files from
   `catalog/<slug>/` and the one preview entry only.

## Remove or retire a proposal

Delete its folder and its entry in `src/lib/social/proposals.ts`. Its old URL
then redirects to the catalog. Leaving the entry behind would keep the old
address answering as a page and listed in the sitemap.

## Notes

- The landing is loaded only when someone opens the proposal, so a heavy
  interactive landing does not slow down the catalog or the rest of the site.
- Proposals default to concepts for discussion. Do not present a concept as a
  decision, a schedule or a promise. Once accepted, set `status: "accepted"`
  in its `index.ts` and describe the selected option on its landing page.
  Other options remain concepts unless explicitly accepted.
- Voting is not part of this catalog.

## Example

[`pack-opening/`](pack-opening) presents eleven playable pack-opening concepts.
Holo Rip has been promoted to the default production opening. Its animation,
scene engine and stage styles live in `src/components/pack-opening/` and are
reused by the proposal. The other concepts and shaders remain in
`pack-opening/opening/`.
