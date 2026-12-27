import { hostnameOf, extractSitemapLocs, looksLikeSitemap, sitemapKind } from "./html.js";
import { pathFromUrl } from "./robots.js";
import type { FetchLike, FetchedResource } from "./types.js";

export const MAX_SITEMAP_URLS = 500;
export const MAX_CHILD_SITEMAPS = 5;
export const MAX_SITEMAP_DEPTH = 1;

export interface SitemapCollection {
  ok: boolean;
  pageUrls: string[];
  pagePaths: string[];
  truncated: boolean;
  foreignCount: number;
  kind: "urlset" | "sitemapindex" | null;
  detail: string;
}

function sameHost(url: string, host: string): boolean {
  return hostnameOf(url) === host;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export async function collectSitemapPages(
  sitemap: FetchedResource,
  fetchResource: FetchLike,
  siteHost: string,
): Promise<SitemapCollection> {
  if (!sitemap.ok || !looksLikeSitemap(sitemap.body, sitemap.contentType)) {
    return {
      ok: false,
      pageUrls: [],
      pagePaths: ["/"],
      truncated: false,
      foreignCount: 0,
      kind: null,
      detail: "",
    };
  }

  const kind = sitemapKind(sitemap.body);
  const locs = extractSitemapLocs(sitemap.body);
  const pageUrls: string[] = [];
  let foreignCount = 0;
  let truncated = false;

  const takePages = (urls: string[]) => {
    for (const url of urls) {
      if (!sameHost(url, siteHost)) {
        foreignCount += 1;
        continue;
      }
      if (pageUrls.length >= MAX_SITEMAP_URLS) {
        truncated = true;
        break;
      }
      pageUrls.push(url);
    }
  };

  if (kind === "urlset") {
    takePages(locs);
  } else if (kind === "sitemapindex") {
    const children = locs.slice(0, MAX_CHILD_SITEMAPS);
    if (locs.length > MAX_CHILD_SITEMAPS) {
      truncated = true;
    }
    for (const childUrl of children) {
      if (!sameHost(childUrl, siteHost)) {
        foreignCount += 1;
        continue;
      }
      const child = await fetchResource(childUrl);
      if (!child.ok || !looksLikeSitemap(child.body, child.contentType)) {
        continue;
      }
      if (sitemapKind(child.body) === "sitemapindex") {
        continue;
      }
      takePages(extractSitemapLocs(child.body));
      if (pageUrls.length >= MAX_SITEMAP_URLS) {
        truncated = true;
        break;
      }
    }
  }

  const uniqueUrls = unique(pageUrls).slice(0, MAX_SITEMAP_URLS);
  const pagePaths = unique(["/", ...uniqueUrls.map(pathFromUrl)]);
  const notes = [
    kind === "sitemapindex" ? "Read a sitemap index and collected page URLs from child sitemaps." : "",
    truncated ? `Sitemap URL list was truncated at ${MAX_SITEMAP_URLS} page URLs.` : "",
    foreignCount > 0 ? `Ignored ${foreignCount} sitemap URL(s) on other hosts.` : "",
  ].filter(Boolean);

  return {
    ok: uniqueUrls.length > 0 || kind === "urlset" || kind === "sitemapindex",
    pageUrls: uniqueUrls,
    pagePaths,
    truncated,
    foreignCount,
    kind,
    detail: notes.join(" "),
  };
}
