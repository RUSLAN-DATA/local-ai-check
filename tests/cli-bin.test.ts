import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { auditSite } from "../src/audit.js";
import type { FetchLike } from "../src/types.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function run(command: string, args: string[], cwd: string, timeout = 30000) {
  return spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout,
    env: process.env,
  });
}

async function copyBuiltCli(targetDir: string): Promise<string> {
  const distDir = join(repoRoot, "dist");
  await mkdir(targetDir, { recursive: true });
  await writeFile(join(targetDir, "package.json"), `${JSON.stringify({ type: "module" })}\n`, "utf8");
  for (const name of await readdir(distDir)) {
    if (name.endsWith(".js")) {
      await copyFile(join(distDir, name), join(targetDir, name));
    }
  }

  const pkg = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8")) as {
    bin: { "local-ai-check": string };
  };
  const binName = pkg.bin["local-ai-check"].replace(/^dist[\\/]/, "");
  const binCopy = join(targetDir, "local-ai-check");
  await copyFile(join(targetDir, binName), binCopy);
  return binCopy;
}

describe("CLI bin entry", () => {
  it("runs --help when invoked as local-ai-check without a .js suffix", async () => {
    const build = run(process.execPath, [join(repoRoot, "node_modules", "typescript", "bin", "tsc")], repoRoot);
    assert.equal(build.status, 0, build.stderr || build.stdout);

    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-bin-"));
    const binPath = await copyBuiltCli(dir);

    const help = run(process.execPath, [binPath, "--help"], dir);
    assert.equal(help.status, 0, help.stderr || help.stdout);
    assert.match(help.stdout, /Usage:/);
    assert.match(help.stdout, /npx local-ai-check <url>/);
  });

  it("prints a score from a local fixture without using the public internet", async () => {
    const pages: Record<string, { status: number; body: string; contentType: string }> = {
      "/": {
        status: 200,
        contentType: "text/html",
        body: `<html><head><title>Fixture Shop</title>
          <meta name="description" content="Shop in Berlin">
          <meta property="og:title" content="Fixture Shop">
          <meta property="og:description" content="Shop in Berlin">
          <meta property="og:url" content="https://fixture.example/">
          <meta property="og:image" content="https://fixture.example/og.jpg">
          <script type="application/ld+json">{"@type":"LocalBusiness","name":"Fixture Shop","url":"https://fixture.example","telephone":"+49 30 123456","address":{"addressLocality":"Berlin","postalCode":"10115","streetAddress":"Test 1"},"openingHours":"Mo-Fr 09:00-18:00","sameAs":["https://maps.google.com/?q=Fixture"]}</script>
          <script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"When are you open?","acceptedAnswer":{"@type":"Answer","text":"We are open Monday to Friday from 9 to 18."}}]}</script>
        </head></html>`,
      },
      "/llms.txt": {
        status: 200,
        contentType: "text/plain",
        body: "# Fixture Shop\n\n> Local shop in Berlin.\n\n- Phone: +49 30 123456\n- [Home](https://fixture.example/)\n- [Services](https://fixture.example/services)\n",
      },
      "/robots.txt": { status: 200, contentType: "text/plain", body: "User-agent: *\nAllow: /\n" },
      "/sitemap.xml": {
        status: 200,
        contentType: "application/xml",
        body: '<?xml version="1.0"?><urlset><url><loc>https://fixture.example/</loc></url></urlset>',
      },
    };

    const server = createServer((request, response) => {
      const page = pages[request.url ?? "/"] ?? { status: 404, body: "missing", contentType: "text/plain" };
      response.writeHead(page.status, { "content-type": page.contentType });
      response.end(page.body);
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    try {
      const fetchResource: FetchLike = async (url) => {
        const parsed = new URL(url);
        const page = pages[parsed.pathname] ?? { status: 404, body: "missing", contentType: "text/plain" };
        return {
          ok: page.status >= 200 && page.status < 300,
          status: page.status,
          url,
          body: page.body,
          contentType: page.contentType,
        };
      };
      const report = await auditSite("https://fixture.example", fetchResource);
      assert.equal(report.score, 100);
      assert.match(`Score: ${report.score}/${report.maxScore}`, /Score:\s+\d+\/100/);
      assert.equal(port > 0, true);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  });
});
