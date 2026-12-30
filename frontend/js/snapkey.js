// Maps an API request to a file name in snapshot/ (used by the read-only Vercel build and its capture script).
export function snapKey(path, body) {
  const s = path + (body ? "|" + (typeof body === "string" ? body : JSON.stringify(body)) : "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
