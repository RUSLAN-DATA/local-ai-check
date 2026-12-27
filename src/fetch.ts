import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import tls from "node:tls";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import type { FetchLike, FetchedResource } from "./types.js";

const USER_AGENT =
  "local-ai-check/0.5.0 (+https://github.com/RUSLAN-DATA/local-ai-check; AI visibility auditor)";

export const MAX_REDIRECTS = 5;
export const MAX_BODY_BYTES = 2_000_000;
const FETCH_TIMEOUT_MS = 15000;

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google.com",
]);

export interface ResolvedAddress {
  address: string;
  family: number;
}

export type LookupAll = (hostname: string) => Promise<ResolvedAddress[]>;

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

const defaultLookup: LookupAll = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true });
  return records.map((record) => ({ address: record.address, family: record.family }));
};

export async function resolvePublicAddress(
  url: string,
  lookupAll: LookupAll = defaultLookup,
): Promise<{ parsed: URL; pinned: ResolvedAddress }> {
  const parsed = new URL(url);
  assertSafeUrlSync(parsed);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    return { parsed, pinned: { address: host, family: isIP(host) } };
  }
  const records = await lookupAll(host);
  if (records.length === 0 || records.some((record) => isBlockedIp(record.address))) {
    throw new Error("Local and private IP addresses are not allowed.");
  }
  return { parsed, pinned: records[0] as ResolvedAddress };
}

export async function assertPublicHttpUrl(url: string): Promise<URL> {
  const resolved = await resolvePublicAddress(url);
  return resolved.parsed;
}

function charsetFromContentType(contentType: string): string | null {
  const match = contentType.match(/charset\s*=\s*["']?([^"';\s]+)/i);
  return match?.[1]?.trim().toLowerCase() ?? null;
}

function charsetFromHtml(bytes: Buffer): string | null {
  const head = bytes.subarray(0, 2048).toString("latin1");
  const meta =
    head.match(/<meta\b[^>]*charset\s*=\s*["']?([^"'>\s]+)/i) ??
    head.match(/<meta\b[^>]*content\s*=\s*["'][^"']*charset=([^"'>\s]+)/i);
  return meta?.[1]?.trim().toLowerCase() ?? null;
}

function decodeWithCharset(bytes: Buffer, charset: string | null): string {
  const label = (charset ?? "utf-8").toLowerCase();
  const normalized =
    label === "utf8" || label === "utf-8"
      ? "utf-8"
      : label === "windows-1252" || label === "cp1252"
        ? "windows-1252"
        : label === "iso-8859-1" || label === "latin1" || label === "latin-1"
          ? "iso-8859-1"
          : label;
  try {
    return new TextDecoder(normalized, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

export function decodeBody(bytes: Buffer, contentType: string): string {
  const fromHeader = charsetFromContentType(contentType);
  if (fromHeader) {
    return decodeWithCharset(bytes, fromHeader);
  }
  const looksHtml = /html|xml|text\/plain/i.test(contentType) || bytes.subarray(0, 64).toString("latin1").includes("<");
  if (looksHtml) {
    const fromMeta = charsetFromHtml(bytes);
    if (fromMeta) {
      return decodeWithCharset(bytes, fromMeta);
    }
  }
  return decodeWithCharset(bytes, "utf-8");
}

function decompress(bytes: Buffer, encoding: string | undefined): Buffer {
  const value = (encoding ?? "").toLowerCase();
  if (!value || value === "identity") {
    return bytes;
  }
  if (value === "gzip") {
    return gunzipSync(bytes);
  }
  if (value === "deflate") {
    return inflateSync(bytes);
  }
  if (value === "br") {
    return brotliDecompressSync(bytes);
  }
  return bytes;
}

function requestPinned(
  parsed: URL,
  pinned: ResolvedAddress,
  signal: AbortSignal,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const transport = parsed.protocol === "https:" ? https : http;
  const port = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
  const hostHeader = parsed.host;

  return new Promise((resolve, reject) => {
    const request = transport.request(
      {
        protocol: parsed.protocol,
        host: pinned.address,
        port,
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        servername: isIP(parsed.hostname) ? undefined : parsed.hostname,
        headers: {
          host: hostHeader,
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8",
          "accept-encoding": "gzip, deflate, br",
        },
        checkServerIdentity: (_host, cert) => tls.checkServerIdentity(parsed.hostname, cert),
      },
      (response) => {
        const chunks: Buffer[] = [];
        let total = 0;
        response.on("data", (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > MAX_BODY_BYTES) {
            request.destroy();
            reject(new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
        });
        response.on("error", reject);
      },
    );

    const onAbort = () => {
      request.destroy();
      reject(new Error("The operation was aborted."));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    request.setTimeout(FETCH_TIMEOUT_MS, () => {
      request.destroy();
      reject(new Error("Request timed out."));
    });
    request.on("error", reject);
    request.end();
  });
}

export function createPinnedFetch(lookupAll: LookupAll = defaultLookup): FetchLike {
  return async (url: string): Promise<FetchedResource> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let current = url;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const { parsed, pinned } = await resolvePublicAddress(current, lookupAll);
        const response = await requestPinned(parsed, pinned, controller.signal);
        if (response.status >= 300 && response.status < 400) {
          const location = headerValue(response.headers.location);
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
        const decoded = decompress(response.body, headerValue(response.headers["content-encoding"]));
        if (decoded.byteLength > MAX_BODY_BYTES) {
          throw new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`);
        }
        const contentType = headerValue(response.headers["content-type"]) ?? "";
        return {
          ok: response.status >= 200 && response.status < 300,
          status: response.status,
          url: current,
          body: decodeBody(decoded, contentType),
          contentType,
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
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export const defaultFetch: FetchLike = createPinnedFetch();
