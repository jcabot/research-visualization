const ORCID_ID = /^(?:\d{4}-){3}\d{3}[\dX]$/i;

export function isValidOrcid(value: string): boolean {
  const normalized = value.trim().replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, "");
  return normalized.length === 0 || ORCID_ID.test(normalized);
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
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
