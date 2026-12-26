import type { FetchLike, FetchedResource } from "./types.js";

const USER_AGENT =
  "local-ai-check/0.3.0 (+https://github.com/RUSLAN-DATA/local-ai-check; AI visibility auditor)";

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
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "") || parsed.origin;
}

export function siteOrigin(siteUrl: string): string {
  return new URL(siteUrl).origin;
}

export function joinUrl(origin: string, pathname: string): string {
  return new URL(pathname, origin.endsWith("/") ? origin : `${origin}/`).toString();
}

export const defaultFetch: FetchLike = async (url: string): Promise<FetchedResource> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8",
      },
    });
    const body = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      url: response.url,
      body,
      contentType: response.headers.get("content-type") ?? "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      status: 0,
      url,
      body: message,
      contentType: "",
    };
  } finally {
    clearTimeout(timeout);
  }
};
