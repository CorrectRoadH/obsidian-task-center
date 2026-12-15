export interface TaskRef {
  path: string;
  line: number;
  hash?: string;
}

export function parseTaskId(id: string): { path: string; line?: number; hash?: string } {
  // Formats:
  //   "path:L42"
  //   "path:42"
  //   "hash:abcdef123456"
  //   "abcdef123456"  (12 hex chars, bare hash)
  const bareHash = id.match(/^[a-f0-9]{12}$/i);
  if (bareHash) return { path: "", hash: id };
  const hashPrefixed = id.match(/^hash:([a-f0-9]{12})$/i);
  if (hashPrefixed) return { path: "", hash: hashPrefixed[1] };
  const m = id.match(/^(.+?):L?(\d+)$/);
  if (m) return { path: m[1], line: parseInt(m[2], 10) - 1 };
  return { path: id };
}
