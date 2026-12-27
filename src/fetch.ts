import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net, { isIP } from "node:net";
import tls from "node:tls";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import type { FetchLike, FetchedResource } from "./types.js";

const USER_AGENT =
  "local-ai-check/0.5.1 (+https://github.com/RUSLAN-DATA/local-ai-check; AI visibility auditor)";

export const MAX_REDIRECTS = 5;
export const MAX_BODY_BYTES = 2_000_000;
export const MAX_ADDRESS_ATTEMPTS = 4;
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

export interface PinnedFetchOptions {
  lookupAll?: LookupAll;
  allowPrivate?: boolean;
  ca?: string | Buffer | Array<string | Buffer>;
  proxyUrl?: string | null;
}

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

function preferAddresses(records: ResolvedAddress[]): ResolvedAddress[] {
  const ipv6 = records.filter((record) => record.family === 6);
  const ipv4 = records.filter((record) => record.family === 4);
  const mixed: ResolvedAddress[] = [];
  const max = Math.max(ipv6.length, ipv4.length);
  for (let i = 0; i < max; i += 1) {
    if (ipv6[i]) {
      mixed.push(ipv6[i] as ResolvedAddress);
    }
    if (ipv4[i]) {
      mixed.push(ipv4[i] as ResolvedAddress);
    }
  }
  return mixed.length > 0 ? mixed : records;
}

export async function resolvePublicAddresses(
  url: string,
  lookupAll: LookupAll = defaultLookup,
  allowPrivate = false,
): Promise<{ parsed: URL; addresses: ResolvedAddress[] }> {
  const parsed = new URL(url);
  if (!allowPrivate) {
    assertSafeUrlSync(parsed);
  } else if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only public HTTP and HTTPS URLs are allowed.");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (!allowPrivate && isBlockedIp(host)) {
      throw new Error("Local and private IP addresses are not allowed.");
    }
    return { parsed, addresses: [{ address: host, family: isIP(host) }] };
  }
  const records = await lookupAll(host);
  if (records.length === 0) {
    throw new Error("Local and private IP addresses are not allowed.");
  }
  if (!allowPrivate && records.some((record) => isBlockedIp(record.address))) {
    throw new Error("Local and private IP addresses are not allowed.");
  }
  return { parsed, addresses: preferAddresses(records).slice(0, MAX_ADDRESS_ATTEMPTS) };
}

export async function resolvePublicAddress(
  url: string,
  lookupAll: LookupAll = defaultLookup,
): Promise<{ parsed: URL; pinned: ResolvedAddress }> {
  const resolved = await resolvePublicAddresses(url, lookupAll);
  return { parsed: resolved.parsed, pinned: resolved.addresses[0] as ResolvedAddress };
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

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function envValue(name: string): string | undefined {
  return process.env[name] || process.env[name.toLowerCase()] || undefined;
}

function hostMatchesNoProxy(hostname: string, noProxy: string): boolean {
  const host = hostname.toLowerCase();
  return noProxy
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .some((pattern) => {
      if (pattern === "*") {
        return true;
      }
      const needle = pattern.replace(/^\./, "");
      return host === needle || host.endsWith(`.${needle}`);
    });
}

export function proxyUrlFor(target: URL, override?: string | null): URL | null {
  if (override === null) {
    return null;
  }
  const raw =
    override ??
    (target.protocol === "https:"
      ? envValue("HTTPS_PROXY") || envValue("HTTP_PROXY")
      : envValue("HTTP_PROXY"));
  if (!raw) {
    return null;
  }
  const noProxy = envValue("NO_PROXY");
  if (noProxy && hostMatchesNoProxy(target.hostname, noProxy)) {
    return null;
  }
  const parsed = new URL(raw);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS proxy URLs are supported.");
  }
  return parsed;
}

function isRetryableConnectError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/CERT_|ALTNAME|hostname\/IP|unauthorized|self.signed/i.test(message)) {
    return false;
  }
  return /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|ECONNRESET|EAI_AGAIN|socket disconnected|timed out|aborted|TLS|SSL/i.test(
    message,
  );
}

function connectTcp(host: string, port: number, family: number, signal: AbortSignal): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({
      host,
      port,
      family: family === 6 ? 6 : family === 4 ? 4 : undefined,
    });
    const fail = (error: Error) => {
      socket.destroy();
      reject(error);
    };
    const onAbort = () => fail(new Error("The operation was aborted."));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    socket.setTimeout(FETCH_TIMEOUT_MS, () => fail(new Error("Request timed out.")));
    socket.once("error", fail);
    socket.once("connect", () => {
      socket.setTimeout(0);
      socket.removeListener("error", fail);
      resolve(socket);
    });
  });
}

function connectTls(
  socket: net.Socket,
  hostname: string,
  ca: PinnedFetchOptions["ca"],
  signal: AbortSignal,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const tlsSocket = tls.connect({
      socket,
      servername: isIP(hostname) ? undefined : hostname,
      ca,
      ALPNProtocols: ["http/1.1"],
      checkServerIdentity: (_host, cert) => tls.checkServerIdentity(hostname, cert),
    });
    const fail = (error: Error) => {
      tlsSocket.destroy();
      reject(error);
    };
    const onAbort = () => fail(new Error("The operation was aborted."));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    tlsSocket.setTimeout(FETCH_TIMEOUT_MS, () => fail(new Error("Request timed out.")));
    tlsSocket.once("error", fail);
    tlsSocket.once("secureConnect", () => {
      tlsSocket.setTimeout(0);
      tlsSocket.removeListener("error", fail);
      resolve(tlsSocket);
    });
  });
}

async function openProxyTunnel(
  proxy: URL,
  pinned: ResolvedAddress,
  port: number,
  signal: AbortSignal,
): Promise<net.Socket> {
  const proxyPort = proxy.port ? Number(proxy.port) : proxy.protocol === "https:" ? 443 : 80;
  const socket = await connectTcp(proxy.hostname, proxyPort, isIP(proxy.hostname), signal);
  const target = `${pinned.address.includes(":") ? `[${pinned.address}]` : pinned.address}:${port}`;
  const auth =
    proxy.username || proxy.password
      ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64")}\r\n`
      : "";
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${auth}\r\n`);

  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    const fail = (error: Error) => {
      socket.destroy();
      reject(error);
    };
    const onAbort = () => fail(new Error("The operation was aborted."));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    socket.setTimeout(FETCH_TIMEOUT_MS, () => fail(new Error("Request timed out.")));
    socket.on("error", fail);
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        return;
      }
      socket.pause();
      socket.removeAllListeners("data");
      socket.removeListener("error", fail);
      socket.setTimeout(0);
      const header = buffer.subarray(0, headerEnd).toString("latin1");
      if (!/^HTTP\/1\.[01] 200 /i.test(header)) {
        fail(new Error(`Proxy CONNECT failed: ${header.split("\r\n")[0] ?? "unknown"}`));
        return;
      }
      const leftover = buffer.subarray(headerEnd + 4);
      if (leftover.length > 0) {
        socket.unshift(leftover);
      }
      resolve(socket);
    });
  });
}

function readHttpOverSocket(
  socket: net.Socket,
  parsed: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const fail = (error: Error) => {
      socket.destroy();
      reject(error);
    };
    const onAbort = () => fail(new Error("The operation was aborted."));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    socket.setTimeout(FETCH_TIMEOUT_MS, () => fail(new Error("Request timed out.")));
    socket.once("error", fail);

    const headerLines = Object.entries(headers)
      .map(([key, value]) => `${key}: ${value}`)
      .join("\r\n");
    socket.write(
      `GET ${parsed.pathname}${parsed.search} HTTP/1.1\r\n${headerLines}\r\nConnection: close\r\n\r\n`,
    );

    let buffer = Buffer.alloc(0);
    let settled = false;
    const finish = (value: { status: number; headers: http.IncomingHttpHeaders; body: Buffer }) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolve(value);
    };
    const tryFinish = (ended: boolean) => {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        if (ended) {
          fail(new Error("Invalid HTTP response."));
        }
        return;
      }
      const rawHeaders = buffer.subarray(0, headerEnd).toString("latin1").split("\r\n");
      const status = Number(rawHeaders[0]?.split(" ")[1] ?? 0);
      const parsedHeaders: http.IncomingHttpHeaders = {};
      for (const line of rawHeaders.slice(1)) {
        const colon = line.indexOf(":");
        if (colon === -1) {
          continue;
        }
        parsedHeaders[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
      }
      const rawBody = Buffer.from(buffer.subarray(headerEnd + 4));
      const chunked = (parsedHeaders["transfer-encoding"] ?? "").toLowerCase().includes("chunked");
      const lengthHeader = parsedHeaders["content-length"];
      let body: Buffer | null = null;
      if (chunked) {
        if (rawBody.includes(Buffer.from("\r\n0\r\n")) || rawBody.toString("latin1").startsWith("0\r\n") || ended) {
          body = decodeChunked(rawBody);
        }
      } else if (typeof lengthHeader === "string") {
        const length = Number(lengthHeader);
        if (rawBody.length >= length) {
          body = rawBody.subarray(0, length);
        }
      } else if (ended) {
        body = rawBody;
      }
      if (!body) {
        return;
      }
      if (body.byteLength > MAX_BODY_BYTES) {
        fail(new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`));
        return;
      }
      finish({ status, headers: parsedHeaders, body });
    };
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length > MAX_BODY_BYTES + 65536) {
        fail(new Error(`Response is larger than ${MAX_BODY_BYTES} bytes.`));
        return;
      }
      tryFinish(false);
    });
    socket.on("end", () => tryFinish(true));
  });
}

function decodeChunked(body: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  while (offset < body.length) {
    const lineEnd = body.indexOf("\r\n", offset);
    if (lineEnd === -1) {
      break;
    }
    const size = Number.parseInt(body.subarray(offset, lineEnd).toString("latin1"), 16);
    if (!Number.isFinite(size) || size === 0) {
      break;
    }
    const start = lineEnd + 2;
    chunks.push(body.subarray(start, start + size));
    offset = start + size + 2;
  }
  return Buffer.concat(chunks);
}

function readHttpResponse(
  request: http.ClientRequest,
  signal: AbortSignal,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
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
    request.on("response", (response) => {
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
    });
    request.end();
  });
}

async function requestPinned(
  parsed: URL,
  pinned: ResolvedAddress,
  signal: AbortSignal,
  options: PinnedFetchOptions,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const port = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
  const proxy = proxyUrlFor(parsed, options.proxyUrl);
  const headers = {
    host: parsed.host,
    "user-agent": USER_AGENT,
    accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8",
    "accept-encoding": "gzip, deflate, br",
  };

  if (proxy) {
    const tunnel = await openProxyTunnel(proxy, pinned, port, signal);
    const socket =
      parsed.protocol === "https:"
        ? await connectTls(tunnel, parsed.hostname, options.ca, signal)
        : tunnel;
    return readHttpOverSocket(socket, parsed, headers, signal);
  }

  const transport = parsed.protocol === "https:" ? https : http;
  const request = transport.request({
    protocol: parsed.protocol,
    host: pinned.address,
    family: pinned.family === 6 ? 6 : 4,
    port,
    path: `${parsed.pathname}${parsed.search}`,
    method: "GET",
    servername: isIP(parsed.hostname) ? undefined : parsed.hostname,
    ca: options.ca,
    headers,
    checkServerIdentity: (_host, cert) => tls.checkServerIdentity(parsed.hostname, cert),
  });
  return readHttpResponse(request, signal);
}

export function createPinnedFetch(
  lookupOrOptions: LookupAll | PinnedFetchOptions = defaultLookup,
): FetchLike {
  const options: PinnedFetchOptions =
    typeof lookupOrOptions === "function" ? { lookupAll: lookupOrOptions } : lookupOrOptions;
  const lookupAll = options.lookupAll ?? defaultLookup;

  return async (url: string): Promise<FetchedResource> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let current = url;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const { parsed, addresses } = await resolvePublicAddresses(
          current,
          lookupAll,
          options.allowPrivate === true,
        );
        let lastError: unknown;
        let response: { status: number; headers: http.IncomingHttpHeaders; body: Buffer } | null = null;
        for (const pinned of addresses) {
          try {
            response = await requestPinned(parsed, pinned, controller.signal, options);
            break;
          } catch (error) {
            lastError = error;
            if (!isRetryableConnectError(error) || controller.signal.aborted) {
              throw error;
            }
          }
        }
        if (!response) {
          throw lastError instanceof Error ? lastError : new Error(String(lastError ?? "Connection failed."));
        }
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
      const proxyHint =
        /proxy|CONNECT/i.test(message) || proxyUrlFor(new URL(current), options.proxyUrl)
          ? " If this network requires an HTTP(S) proxy, set HTTPS_PROXY. The CLI connects through CONNECT and still pins the validated target address."
          : "";
      return {
        ok: false,
        status: 0,
        url: current,
        body: `${message}${proxyHint}`,
        contentType: "",
      };
    } finally {
      clearTimeout(timeout);
    }
  };
}

export const defaultFetch: FetchLike = createPinnedFetch();
