import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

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
  it("runs --help and prints a score when invoked as local-ai-check without a .js suffix", async () => {
    const build = run(process.execPath, [join(repoRoot, "node_modules", "typescript", "bin", "tsc")], repoRoot);
    assert.equal(build.status, 0, build.stderr || build.stdout);

    const dir = await mkdtemp(join(tmpdir(), "local-ai-check-bin-"));
    const binPath = await copyBuiltCli(dir);

    const help = run(process.execPath, [binPath, "--help"], dir);
    assert.equal(help.status, 0, help.stderr || help.stdout);
    assert.match(help.stdout, /Usage:/);
    assert.match(help.stdout, /npx local-ai-check <url>/);

    const audit = run(process.execPath, [binPath, "https://example.com"], dir, 45000);
    assert.equal(audit.status === 0 || audit.status === 2, true, audit.stderr || audit.stdout);
    assert.match(audit.stdout, /Score:\s+\d+\/100/);
  });
});
