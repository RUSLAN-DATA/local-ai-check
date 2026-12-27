import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { FetchLike, FetchedResource } from "./types.js";

const USER_AGENT =
  "local-ai-check/0.4.1 (+https://github.com/RUSLAN-DATA/local-ai-check; AI visibility auditor)";

export const MAX_REDIRECTS = 5;
export const MAX_BODY_BYTES = 2_000_000;
const FETCH_TIMEOUT_MS = 15000;

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google.com",
]);

export function normalizeSiteUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("A website URL is required.");
  }
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (!parsed.hostname) {
    throw new Error(`Invalid URL: ${input}`);
  }
  assertSafeUrlSync(parsed);
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "") || parsed.origin;
}

export function siteOrigin(siteUrl: string): string {
  return new URL(siteUrl).origin;
}

export function joinUrl(origin: string, pathname: string): string {
  return new URL(pathname, origin.endsWith("/") ? origin : `${origin}/`).toString();
}

export function isBlockedIp(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (ip.startsWith("::ffff:")) {
    return isBlockedIp(ip.slice(7));
  }
  if (isIP(ip) === 4) {
    const parts = ip.split(".").map((part) => Number(part));
    const [a, b] = parts;
    if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) {
      return true;
    }
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (isIP(ip) === 6) {
    return (
      ip === "::" ||
      ip === "::1" ||
      ip.startsWith("fc") ||
      ip.startsWith("fd") ||
      ip.startsWith("fe80:") ||
      ip.startsWith("ff")
    );
  }
  return true;
}

export function assertSafeUrlSync(parsed: URL): void {
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only public HTTP and HTTPS URLs are allowed.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with credentials are not allowed.");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    BLOCKED_HOSTS.has(host) ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan")
  ) {
    throw new Error("Local and internal network URLs are not allowed.");
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new Error("Local and private IP addresses are not allowed.");
  }
}

export async function assertPublicHttpUrl(url: string): Promise<URL> {
  const parsed = new URL(url);
  assertSafeUrlSync(parsed);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!isIP(host)) {
    const records = await lookup(host, { all: true });
    if (records.length === 0 || records.some((record) => isBlockedIp(record.address))) {
      throw new Error("Local and private IP addresses are not allowed.");
    }
  }
  return parsed;
}

async function readLimitedBody(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`);
  }
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

export const defaultFetch: FetchLike = async (url: string): Promise<FetchedResource> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await assertPublicHttpUrl(current);
      const response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            ok: false,
            status: response.status,
            url: current,
            body: "Redirect without Location header.",
            contentType: "",
          };
        }
        current = new URL(location, current).toString();
        continue;
      }
      const body = await readLimitedBody(response);
      return {
        ok: response.ok,
        status: response.status,
        url: response.url || current,
        body,
        contentType: response.headers.get("content-type") ?? "",
      };
    }
    return {
      ok: false,
      status: 0,
      url: current,
      body: `Too many redirects (max ${MAX_REDIRECTS}).`,
      contentType: "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      status: 0,
      url: current,
      body: message,
      contentType: "",
    };
  } finally {
    clearTimeout(timeout);
  }
};
