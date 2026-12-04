Yunipals Code & Styling Guide (AGENTS)

Scope
- Applies to the entire repository unless a more specific AGENTS.md exists in a subdirectory.
- These rules guide code style, structure, and UI patterns for changes in this repo.

Deployment-Specific Details
- Anyone can run Yunipals on their own infrastructure, so this repository stays deployment-neutral. Do not commit server addresses, hostnames, SSH destinations, credential file locations, production receipts or other operator-specific records.
- Operators keep those details in an untracked `AGENTS.local.md` at the repository root, which `.gitignore` excludes. Read it before any production check or change when it exists; without it, assume there is no production access.
- Never print secret values. Check only whether credentials are present.
- Use the deployment and operations tools in the private `yunipals-ops` repository for production releases. Keep that repository private; never copy its operator scripts, configuration, secrets, receipts or other private contents into this public repository. Store production evidence and rollback records there, and keep only deployment-neutral guidance here.

Stack Assumptions
- Tooling: Vite + React 18 + TypeScript, TailwindCSS, Radix UI primitives, class-variance-authority (CVA), tailwind-merge, Prettier.
- Routing: react-router-dom. Use `Link` for in-app navigation.
- Aliases: `@/*` maps to `src/*` (see tsconfig.json).
- Global styles: `src/globals.css`; Tailwind theme in `tailwind.config.ts`.

Formatting
- Use Prettier (repo config): `singleQuote: false`, `trailingComma: none`.
- Keep semicolons (default Prettier behavior). Do not override print width unless needed.
- Maintain import sorting as logical groups (external → internal alias `@/` → relative). No lint-driven reordering required.

TypeScript
- Enable and preserve strict typing. Avoid `any` unless absolutely necessary and local.
- Use `type` for unions/intersections and props composed from utility types; prefer `interface` when extending DOM/React attribute types (e.g., `React.ButtonHTMLAttributes`).
- Export types with `export type` and colocate them with the component/hook when they are not reused broadly.

Modules & Exports
- Prefer named exports for components, hooks, and utilities. Match exported symbol to filename when practical.
- Create simple barrel files (`index.ts`) only where it clearly improves DX (e.g., icon exports).

Imports
- Prefer the `@/` alias for internal modules over deep relative paths.
- Do not include file extensions for TS/TSX imports.
- Import React as needed; use named React hooks from `react` and library hooks from their packages.

Components
- File naming: 
  - `src/components/ui`: follow shadcn-style lowercase filenames (e.g., `button.tsx`, `dialog.tsx`).
  - Elsewhere: use PascalCase for component filenames (e.g., `TokenInfoCard.tsx`).
- Component naming: PascalCase component names. Set `displayName` when using `forwardRef`.
- Props: keep props shallow and typed; derive variant styles via CVA. Avoid boolean prop explosions; prefer a `variant` + `size` pattern.
- Avoid default exports in new code; use named exports (e.g., `export function Component()` or `export const Component = () => {}`).

Hooks & State
- Put app-wide or reusable hooks in `src/hooks` or `src/lib/hooks` (where existing patterns live).
- Put page-specific hooks in the page’s `hooks/` folder (e.g., `src/pages/pals/[tokenAddress]/hooks`).
- Keep hooks pure (no DOM access) and return clearly named state + actions tuples/objects.

Styling
- Use Tailwind utility classes for layout and visual styles.
- Compose classes with the `cn` helper from `@/lib/utils`; never manually join class strings.
- Use CVA for variantable components in `src/components/ui` and other reusable components.
- Prefer theme tokens over hard-coded values. Use the Tailwind theme keys configured in `tailwind.config.ts`:
  - Colors: `primary`, `secondary`, `highlight`, `base` (`base.light`, `base.accent`), `destructive`, `success`, `slate-blue` scale, `trade.buy`, `trade.sell`, `custom-white`.
  - Design tokens via CSS vars: `--background`, `--foreground`, `--border`, `--ring`, etc. (defined in `globals.css`).
- Only use inline `style={}` for dynamic single-value styles; move reusable animations or keyframes to `tailwind.config.ts` (`extend.keyframes/animation`) or `globals.css`.

Layout & Spacing
- Use Tailwind’s spacing scale; avoid arbitrary pixel values unless necessary for precise alignment.
- Respect the container and radius tokens defined in Tailwind/config: `container.center`, `padding: 2rem`, and `--radius`.
- Buttons and inputs should use rounded-full/rounded tokens consistent with `button.tsx` variants.

Action Controls
- Refresh and recheck actions should use compact icon-only buttons, placed beside the related primary action where possible. Include an accessible label and tooltip, preserve visible keyboard focus, and disable the button while refreshing.
- Avoid link-style action buttons where possible; use the standard button styles for actions. Keep semantic links for navigation, including navigation CTAs styled as buttons.

Transaction Submission UI
- All pages must use the shared `TransactionStatus`, `TransactionRow`, `TransactionHistory` and `TransactionLink` components in `apps/yunipals-home-web/src/components/ui/transaction.tsx` for transaction feedback, as appropriate. Use `DialogSurface`, `DialogHeader` and `dialogButtonVariants` from `components/ui/dialog.tsx` for submission/review dialogs. Do not build page-specific transaction panels or render raw transaction hashes as status text.
- Show preparation, wallet confirmation, pending, success and failure states for wallet-paid and sponsored actions, including each approval in a multi-step flow. Provide explorer links once a hash exists. A confirmation timeout must allow checking the submitted transaction without sending it again; handle wallet replacement/cancellation before advancing to the next step.

Accessibility
- Use semantic HTML (buttons for actions; links for navigation).
- Provide `aria-*` attributes and labels for interactive elements (menus, dialogs, toggles).
- Preserve keyboard navigation and focus states; don’t remove outlines. Use `focus-visible` utilities for styling.

Files & Folders
- Pages live under `src/pages/...`. Follow existing route conventions (e.g., `.../page.tsx` and dynamic segments under directories like `[tokenAddress]`).
- Reusable UI in `src/components/ui`. Higher-level composition components in `src/components`.
- Keep page-only components inside the page folder unless they are promoted to reusable components later.
- Place domain utilities in `src/lib` (e.g., `utils.ts`, `services`, `providers`).

Data & Utilities
- Reuse helpers from `@/lib/utils` (e.g., `cn`, `formatNumber`, `formatETH`, debounce, etc.). Don’t reimplement formatting.
- Prefer `runAsyncFnWithoutBlocking` for fire-and-forget async in UI where applicable.

Networking & State Libraries
- Use libraries already present (wagmi/viem for chain, react-query if adopted in a module) rather than introducing new state/network libs.
- Centralize environment-derived values in `src/environment.ts`; for Vite, envs must be prefixed with `VITE_` to be injected.

Visual Storytelling
- Card images must be clickable to open the shared large card viewer with tilt. Use `ExpandableCardArtwork` for static card illustrations and the interactive `BoosterArtwork` for NFT artwork; preserve keyboard access, dialog focus handling and reduced-motion preferences. When a card also selects an item or navigates, provide a separate enlarge control rather than nesting interactive elements.
- Use the Codex image-generation skill and built-in image generator for all new or revised illustrative images. Before generating, research the best-fitting actual Yunipals references on yunipals.com, inspect them, and supply them as inspiration images so the artwork stays recognizable as Yunipals. Record the reference sources and final prompts with the artwork.
- References guide identity, signature traits and materials; they do not require copying the original pose or expression. Use varied, expressive Yunipals when characters appear. For trait requirements, illustrate the relevant trait itself rather than showing an arbitrary sample monster. Keep actual NFT artwork sourced from its collection metadata.
- Make every customer-facing page feel like Yunipals: use relevant artwork, character images, cards, or illustrated scenes as a core part of the design, including empty and pre-launch states. Avoid text-only feature pages and walls of dashboard panels.
- Lead with an inviting visual and a clear action; keep long rules and technical explanations secondary or progressively disclosed.
- Prefer actual Yunipals collection artwork and approved transformation examples. Clearly label examples and previews so they cannot be mistaken for live NFTs, grades, balances, or active portals.
- Carry the brand through color, composition, typography and restrained motion. Respect reduced-motion preferences, readable contrast, meaningful alt text and mobile layouts.
- Optimize images, reserve their dimensions and lazy-load images below the fold. Keep artwork visible and useful without making the page slow.

Assets
- Store static assets in `public/images` and `public/videos`. Reference via absolute paths (`/images/...`) so Vite serves them correctly.
- Optimize heavy assets (videos, large images) and prefer modern formats when available.
- The packaged website build disables Vite's automatic public-directory copy. Register runtime assets in `apps/yunipals-home-web/scripts/boosters/build-collection-live.mjs` (or its imported asset lists), and verify they exist in the `build:www` output. A successful Vite development preview or ordinary build alone does not verify deployed assets.

Routing
- Use `react-router-dom`’s `<Link>` for internal navigation and `<a>` for external links.
- Keep route-aware styling controlled via `useLocation()` where needed; avoid global state for selected nav.

Error/Loading UI
- Provide lightweight skeletons or loading placeholders (Tailwind `animate-pulse`) for async sections.
- Use the shared `YunipalsLoader` for page and section loading states, not standalone loading text or generic spinner icons. Use `CardArtworkLoader` for card artwork. Keep the artwork loader visible until the image itself loads, including in the shared large card viewer; fetching metadata alone does not mean the image is ready. Reserve the image dimensions and replace the loader with a helpful fallback if the image fails.
- Render helpful error states close to the failing component; avoid throwing generic errors to the root.

Performance
- Memoize expensive components/hooks where necessary (`useMemo`, `useCallback`).
- Defer non-critical work with `startTransition` when it improves interactivity.
- Avoid unnecessary rerenders by keeping dependency arrays accurate and stable.

Testing (if/when added)
- Co-locate tests next to files using `.test.ts(x)` naming. Keep tests focused and deterministic.

PR/Change Hygiene
- Keep changes scoped and incremental. Follow these rules when touching files.
- Do not change unrelated code styling beyond Prettier formatting.
- Before calling a PR ready, verify the full required CI suite on the latest pushed commit. Focused local tests do not replace the portal regression workflow. When changing a shared component or API, update and run its integration/browser consumers too, including the indexer-hosted browser flow (`test:portals:local`); do not skip or weaken checks to make CI pass.

Backend RPC Policy
- Route backend RPC through the shared budget gateway. Configure `MARKET_RPC_PROXY_FREE_FIRST_PAID_FALLBACK=true`: try the configured free pool first, temporarily use the paid provider on infrastructure failure, and probe free providers after cooldown so traffic returns automatically. Apply this policy to API reads, background workers and indexing; do not create feature-specific paid-first or free-only clients.
- Preserve global and workload spending caps, foreground reserves, profile/address/range validation, and explicitly supplied replay permits. Budget exhaustion must fail clearly; it is not permission to bypass the gateway or increase limits. Paid-primary catch-up modes are separate and incompatible with the normal free-first policy.
- Keep provider credentials and operator routing configuration out of the public repository and browser bundle. Portal services can opt into a loopback gateway with `PORTALS_RPC_GATEWAY=true`; use its `/foreground` route for interactive API requests and `/` for background work. Signed transaction broadcasts may pass through the gateway in this mode; signing/unlocked-account methods remain blocked.
- Test free-provider failure, paid fallback, budget denial and free recovery. Verify effective process configuration and request routing after deployment, including EnvironmentFile precedence; checking only a drop-in file is insufficient.
