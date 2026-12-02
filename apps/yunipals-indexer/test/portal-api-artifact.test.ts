import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("packages the PROMO endpoint's pinned fonts beside the API bundle", () => {
  const project = fileURLToPath(new URL("../", import.meta.url));
  const temp = mkdtempSync(path.join(tmpdir(), "portal-api-artifact-"));
  const output = path.join(temp, "api");
  try {
    execFileSync(
      process.execPath,
      [
        path.join(project, "scripts/build-application-worker.mjs"),
        "--worker",
        "portal-api",
        "--outdir",
        output
      ],
      { cwd: project, stdio: "pipe" }
    );
    const manifest = JSON.parse(
      readFileSync(path.join(output, "manifest.json"), "utf8")
    ) as {
      files: { path: string; sha256: string }[];
    };
    for (const name of [
      "DejaVuSans.ttf",
      "DejaVuSans-Bold.ttf",
      "LICENSE.txt"
    ]) {
      const relative = `dist/fonts/${name}`;
      const bytes = readFileSync(path.join(output, relative));
      expect(bytes).toEqual(
        readFileSync(path.join(project, "lib/portals/fonts", name))
      );
      expect(
        manifest.files.find((file) => file.path === relative)?.sha256
      ).toBe(createHash("sha256").update(bytes).digest("hex"));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 30_000);
