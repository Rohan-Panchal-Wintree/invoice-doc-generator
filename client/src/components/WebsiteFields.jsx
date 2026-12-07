import { useEffect, useState } from "react";

import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Download,
  FileSpreadsheet,
} from "lucide-react";

export default function WebsiteFields({ website }) {
  const [fields, setFields] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleDownloadFormat() {
    setError("");

    try {
      const response = await fetch(
        `/api/website-fields/${website}/excel-template`,
      );

      if (!response.ok) {
        let message = `Download failed (${response.status})`;

        try {
          const data = await response.json();
          message = data.message || message;
        } catch {
          // Backend response wasn't JSON.
        }

        throw new Error(message);
      }

      const blob = await response.blob();

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = `${website}-transaction-format.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (error) {
      console.error("Excel download error:", error);
      setError(error.message);
    }
  }

  useEffect(() => {
    if (!website) {
      setFields(null);
      return;
    }

    const controller = new AbortController();

    async function loadFields() {
      setLoading(true);
      setError("");
      setFields(null);

      try {
        const response = await fetch(`/api/website-fields/${website}`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Unable to load required fields.");
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setFields(data.fields);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadFields();

    return () => controller.abort();
  }, [website]);

  if (!website) return null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-900">
        Excel Field Requirements
      </h2>

      <p className="mt-1 text-sm text-slate-500">
        Fields used to generate documents for the selected website.
      </p>

      {loading && (
        <div className="mt-5 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 size={17} className="animate-spin" />
          Loading fields...
        </div>
      )}

      {error && (
        <div className="mt-5 flex items-center gap-2 text-sm text-red-600">
          <AlertCircle size={17} />
          {error}
        </div>
      )}

      {fields && (
        <>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckCircle2 size={17} className="text-green-600" />
                Required Fields ({fields.requiredFields.length})
              </h3>

              <div className="flex flex-wrap gap-2">
                {fields.requiredFields.map((field) => (
                  <span
                    key={field.key}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    {field.label}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-slate-900">
                Additional Fields ({fields.optionalFields.length})
              </h3>

              <div className="flex flex-wrap gap-2">
                {fields.optionalFields.map((field) => (
                  <span
                    key={field.key}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600"
                  >
                    {field.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Download button */}

          <div className="mt-6 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={handleDownloadFormat}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
            >
              <FileSpreadsheet size={18} />
              Download Excel Format
              <Download size={16} />
            </button>

            <p className="mt-2 text-xs text-slate-500">
              Download the Excel format for this website, fill in your
              transactions, and upload it below.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
