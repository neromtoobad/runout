/** An ISRC identifies one recording: 2 letters, 3 letters or digits, 7 digits. */
const ISRC = /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/;

/** Accepts "gb-cfb-17-00229" and returns "GBCFB1700229", or null if it is not an ISRC. */
export function normalizeIsrc(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  return ISRC.test(code) ? code : null;
}

/** GBCFB1700229 → GB-CFB-17-00229 */
export function formatIsrc(isrc: string): string {
  return `${isrc.slice(0, 2)}-${isrc.slice(2, 5)}-${isrc.slice(5, 7)}-${isrc.slice(7)}`;
}
