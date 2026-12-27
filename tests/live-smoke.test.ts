import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditSite } from "../src/audit.js";
import { defaultFetch } from "../src/fetch.js";

const live = process.env.LIVE_SMOKE === "1";

describe("live smoke", { skip: !live }, () => {
  it("audits example.com over a direct pinned connection", async () => {
    const report = await auditSite("https://example.com", defaultFetch);
    assert.equal(report.score, 20);
    const homepage = report.checks.find((check) => check.id === "homepage");
    assert.equal(homepage, undefined);
  });
});
