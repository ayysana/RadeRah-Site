export interface PageOptions {
  page: number;
  limit: number;
  skip: number;
  take: number;
}

export const MAX_PAGE_SIZE = 100;

/** Normalizes user-supplied pagination values into safe bounds. */
export function pageOptions(page?: number, limit?: number): PageOptions {
  const p = Number.isFinite(page) && (page as number) > 0 ? Math.floor(page as number) : 1;
  const rawLimit =
    Number.isFinite(limit) && (limit as number) > 0 ? Math.floor(limit as number) : 20;
  const take = Math.min(Math.max(rawLimit, 1), MAX_PAGE_SIZE);
  return { page: p, limit: take, skip: (p - 1) * take, take };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function paginate<T>(
  items: T[],
  total: number,
  options: PageOptions,
): Paginated<T> {
  return {
    items,
    page: options.page,
    limit: options.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / options.limit)),
  };
}
