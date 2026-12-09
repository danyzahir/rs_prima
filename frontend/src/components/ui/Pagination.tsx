import React from 'react';

export interface PaginationProps {
  summaryText: string;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  summaryText,
  currentPage,
  totalPages,
  onPageChange,
}) => {
  const pages = Array.from({ length: totalPages }, (_, idx) => idx + 1);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-[18px] py-3">
      <span className="text-[12.5px] text-slate-500">{summaryText}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="h-8 cursor-pointer rounded-lg border-[1.4px] border-slate-900 bg-white px-3 font-[inherit] text-xs font-semibold text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Sebelumnya
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            className={`h-8 w-8 cursor-pointer rounded-lg border-[1.4px] font-[inherit] text-xs font-semibold ${
              p === currentPage
                ? 'border-[#065f46] bg-[linear-gradient(135deg,#065f46_0%,#0d9488_58%,#10b981_100%)] text-white'
                : 'border-slate-900 bg-white text-slate-900'
            }`}
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className="h-8 cursor-pointer rounded-lg border-[1.4px] border-slate-900 bg-white px-3 font-[inherit] text-xs font-semibold text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        > 
          Berikutnya
        </button>
      </div>
    </div>
  );
};
