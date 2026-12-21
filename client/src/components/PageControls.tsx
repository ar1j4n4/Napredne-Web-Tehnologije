export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

type Props = {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
};

export default function PageControls({
  meta,
  onPageChange,
}: Props) {
  return (
    <nav className="pagination" aria-label="Stranice rezultata">
      <button
        type="button"
        disabled={meta.page <= 1}
        onClick={() => onPageChange(meta.page - 1)}
      >
        Prethodna
      </button>

      <span>
        Stranica {meta.pages === 0 ? 0 : meta.page}
        {" / "}
        {meta.pages}
        {" · "}
        Ukupno: {meta.total}
      </span>

      <button
        type="button"
        disabled={meta.page >= meta.pages}
        onClick={() => onPageChange(meta.page + 1)}
      >
        Sljedeća
      </button>
    </nav>
  );
}