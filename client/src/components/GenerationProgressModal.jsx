import { useEffect } from "react";
import { createPortal } from "react-dom";
import { FileArchive, Loader2 } from "lucide-react";

export default function GenerationProgressModal({ open, progress }) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open || !progress) return null;

  const {
    stage = "Preparing documents",
    processed = 0,
    total = 0,
    succeeded = 0,
    failed = 0,
  } = progress;

  const percentage =
    total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="generation-modal-title"
        aria-describedby="generation-modal-description"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <FileArchive size={24} />
          </div>
          <div>
            <h2
              id="generation-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Generating documents
            </h2>
            <p
              id="generation-modal-description"
              className="mt-1 text-sm text-slate-500"
            >
              Preparing your ZIP download
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-slate-700">
              <Loader2
                size={16}
                className="shrink-0 animate-spin text-blue-600"
              />
              <span className="truncate">{stage}</span>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
              {percentage}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Transaction processing progress"
            aria-valuemin={0}
            aria-valuemax={total || 1}
            aria-valuenow={processed}
            className="h-2.5 overflow-hidden rounded-full bg-slate-200"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${percentage}%` }}
            />
          </div>

          <p className="mt-3 text-xs text-slate-500">
            {processed} of {total} valid transactions processed
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-green-100 bg-white p-3">
              <p className="text-xs text-slate-500">Successful</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-green-700">
                {succeeded}
              </p>
            </div>
            <div className="rounded-lg border border-red-100 bg-white p-3">
              <p className="text-xs text-slate-500">Failed</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-red-700">
                {failed}
              </p>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          This window closes automatically when the download starts or
          generation fails.
        </p>
      </div>
    </div>,
    document.body,
  );
}
