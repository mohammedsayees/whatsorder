import Link from "next/link";

/** "Newer / Older" style paging; nothing when everything fits on one page. */
export function PageLinks({ page, pageSize, total, href }: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1 && page === 1) return null;
  const link = "focus-ring rounded-lg border border-stone-300 bg-white px-3 py-2 font-black";
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link className={link} href={href(Math.min(page - 1, pages))}>← Previous</Link> : <span />}
      <span className="text-stone-600">Page {page} of {pages}</span>
      {page < pages ? <Link className={link} href={href(page + 1)}>Next →</Link> : <span />}
    </nav>
  );
}

export function pageFromParam(value: string | string[] | undefined) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page < 100000 ? page : 1;
}
