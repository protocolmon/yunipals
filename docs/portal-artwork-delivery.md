# Published portal artwork delivery

Grading workers verify finalized results before publishing the artifact catalog.
Image downloads consult that catalog and read immutable files; they do not call
RPC, compare grades, or wait for shared-indexer readiness. Files that have merely
been generated remain private until publication. JSON reports retain their existing
provenance checks. Card/standings metadata remains responsible for referencing the
current result after a reorg or an artwork replacement; already downloaded public
images are not revocable.

New portal slabs include a 240px-wide transparent WebP thumbnail, generated once
before publication. The preview has its own content hash and URL. The original
PNG remains untouched and is used by the large card viewer. Legacy PNG preview
URLs continue working. The first three displayed previews load immediately when
standings become available.

## Existing cards and release order

1. Install the locked dependencies, including the native Sharp package for the
   target platform. Build/deploy the API, portal worker and competition consumer;
   a dependency directory from an older release may not contain Sharp. No database
   migration, shared-source rebuild, historical indexing or AI generation is needed.
2. Package the backfill with `build-application-worker.mjs --worker portal-thumbnails
--outdir <fresh-directory>`. Run `portals:thumbnails` with the worker's existing
   private database and artifact-directory permissions. Only chain ID and grading
   address identify the deployment; no RPC configuration, signing key or AI key is
   needed. It reads existing published slabs, validates their stored hashes, writes
   previews atomically, and attaches each preview only if the original publication
   is still present and unchanged. It can be rerun and skips completed previews.
3. The independent competition consumer notices changed publication records and
   includes the new thumbnail URLs in its next snapshot. Verify the list response
   contains `.webp` URLs, originals still open in the viewer, and previews survive
   an API restart without rendering again.
4. Check the reverse proxy/CDN configuration below before measuring repeat loads.
   Verify success and failure headers through the public host, not just loopback.

## Reverse proxy and CDN

Successful hash-addressed PNG/WebP responses set one
`Cache-Control: public, max-age=31536000, immutable` header, plus the correct image
content type and an ETag. Missing/unpublished files and errors set `no-store`.
Do not append a blanket API `no-store` header to these successes: combining it with
`immutable` disables useful caching. Do not force-cache 404/503 responses.

For Nginx, use a dedicated asset location that preserves the upstream cache header.
Adapt the public path and named upstream to the deployment, retaining its ordinary
proxy, CORS and rate-limit configuration. For example:

```nginx
# portal_api is the operator's existing API upstream.
location ^~ /v1/portals/assets/ {
    proxy_pass http://portal_api;
    # No add_header Cache-Control and no proxy_hide_header Cache-Control here.
    # The API distinguishes immutable successes from non-cacheable failures.
}
```

Keep dynamic metadata, wallet endpoints and drafts on their existing cache policy.
If a CDN rule bypasses caching for the entire API, add a narrowly scoped exception
for successful immutable image responses. Do not configure direct filesystem
access to the private worker directory, since it also contains unpublished files.

Acceptance checks: cold/warm image loads with RPC unavailable after API startup;
no image-request RPC; WebP transparency and unchanged full-size viewer; one
unambiguous cache header; browser disk/memory-cache reuse and CDN HIT where the
operator enables it. API startup still uses its existing chain health checks.

Rollback can restore the old API/worker; keep all originals and preview files.
An old competition consumer will ignore the additional thumbnail property and
return the compatible legacy PNG preview URL.
