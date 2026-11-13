export interface PaginationOptions {
  limit?: number;
  skip?: number;
}

export function parsePagination(limitRaw?: string, skipRaw?: string): PaginationOptions {
  const out: PaginationOptions = {};
  if (limitRaw !== undefined && limitRaw !== '') {
    const parsed = Number(limitRaw);
    if (Number.isFinite(parsed) && parsed > 0) {
      out.limit = Math.min(Math.floor(parsed), 500);
    }
  }
  if (skipRaw !== undefined && skipRaw !== '') {
    const parsed = Number(skipRaw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      out.skip = Math.floor(parsed);
    }
  }
  return out;
}
