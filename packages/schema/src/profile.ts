const ORCID_ID = /^(?:\d{4}-){3}\d{3}[\dX]$/i;

export function orcidId(value: string): string | undefined {
  const id = value.trim().replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, "").replace(/\/$/, "");
  return ORCID_ID.test(id) ? id.toUpperCase() : undefined;
}

export function isValidOrcid(value: string): boolean {
  return !value.trim() || Boolean(orcidId(value));
}

export function isValidScholarProfileUrl(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.username || url.password) {
      return false;
    }
    const hostname = url.hostname.toLowerCase();
    const isScholarHost = hostname === "scholar.google.com"
      || /^scholar\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(hostname);
    return isScholarHost && Boolean(url.searchParams.get("user"));
  } catch {
    return false;
  }
}

export function isValidOptionalHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && !/[\r\n]/.test(trimmed);
  } catch {
    return false;
  }
}

const maxPdfWebsites = 5;

export function readPdfWebsites(value: string): { websites: string[]; error: string | null } {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > maxPdfWebsites) {
    return { websites: [], error: "Enter at most 5 websites, one http or https address per line." };
  }
  const websites: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const website = canonicalWebsite(line);
    if (!website) {
      return { websites: [], error: "Enter an http or https address on each line, or leave the list empty." };
    }
    if (!seen.has(website)) {
      seen.add(website);
      websites.push(website);
    }
  }
  return { websites, error: null };
}

export function usablePdfWebsites(value: string): string[] {
  const parsed = readPdfWebsites(value);
  if (!parsed.error) return parsed.websites;
  const websites: string[] = [];
  for (const line of value.split(/\r?\n/)) {
    const item = readPdfWebsites(line);
    if (item.error) continue;
    for (const website of item.websites) {
      if (!websites.includes(website)) websites.push(website);
      if (websites.length === maxPdfWebsites) return websites;
    }
  }
  return websites;
}

function canonicalWebsite(value: string): string | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || !url.hostname) {
      return null;
    }
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}
