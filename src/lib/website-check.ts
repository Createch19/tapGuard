/**
 * Checks the website listed on a Google profile, for the sales audit: is it a real website or only a
 * social / listing page, does it load, and is it on https.
 *
 * The URL comes from Google, but it is still someone else's input, so only public web addresses on the
 * normal ports are fetched (no private, loopback or link-local IPs), redirects are checked hop by hop,
 * and the page body is never read.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type WebsiteKind = "none" | "social" | "real";

export interface WebsiteCheck {
  kind: WebsiteKind;
  /** Hostname of the listed website, e.g. "instagram.com". */
  host: string | null;
  /** True when the site answered with a 2xx/3xx page. Null when not checked (none / social). */
  reachable: boolean | null;
  /** True when the final page is served over https. */
  https: boolean;
}

/** Hosts that are a social or directory page, not the business's own website. */
const SOCIAL_HOSTS = [
  "instagram.com", "facebook.com", "fb.com", "fb.me", "m.facebook.com", "wa.me", "whatsapp.com",
  "linktr.ee", "youtube.com", "youtu.be", "x.com", "twitter.com", "linkedin.com", "pinterest.com",
  "justdial.com", "sulekha.com", "indiamart.com", "zomato.com", "swiggy.com", "magicpin.in",
  "g.page", "business.site", "maps.app.goo.gl", "goo.gl", "bit.ly", "t.me", "sites.google.com",
];

const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 8000;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isSocialHost(host: string): boolean {
  return SOCIAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === "::" || s === "::1") return true;
    if (s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb")) return true;
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPrivateIp(mapped[1]) : false;
  }
  return true;
}

/** True when the URL is http(s) on a default port and its host resolves only to public IPs. */
async function isPublicUrl(url: URL): Promise<boolean> {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  if (isIP(host)) return !isPrivateIp(host);
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

/** Fetches the page (following up to 4 checked redirects) and reports whether it loaded. */
async function probe(start: string): Promise<{ reachable: boolean; https: boolean }> {
  let url: URL;
  try {
    url = new URL(start);
  } catch {
    return { reachable: false, https: false };
  }
  // One deadline for the whole check, redirects included.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isPublicUrl(url))) return { reachable: false, https: url.protocol === "https:" };
    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; TapGenieAudit/1.0)", Accept: "text/html,*/*" },
        signal,
      });
    } catch {
      return { reachable: false, https: url.protocol === "https:" };
    }
    // Never read the body.
    res.body?.cancel().catch(() => {});
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      try {
        url = new URL(loc, url);
      } catch {
        return { reachable: false, https: url.protocol === "https:" };
      }
      continue;
    }
    // 401/403 usually mean a bot wall or login page, but the site is up.
    const up = (res.status >= 200 && res.status < 300) || res.status === 401 || res.status === 403;
    return { reachable: up, https: url.protocol === "https:" };
  }
  return { reachable: false, https: url.protocol === "https:" };
}

export async function checkWebsite(website: string | null): Promise<WebsiteCheck> {
  if (!website) return { kind: "none", host: null, reachable: null, https: false };
  const host = hostOf(website);
  if (!host) return { kind: "real", host: null, reachable: false, https: false };
  if (isSocialHost(host)) return { kind: "social", host, reachable: null, https: website.startsWith("https:") };
  const { reachable, https } = await probe(website);
  return { kind: "real", host, reachable, https };
}
