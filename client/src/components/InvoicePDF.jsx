import { useEffect, useState } from "react";

import { Download, FileText, Loader2, AlertCircle } from "lucide-react";

export default function InvoicePDF({ transaction, website }) {
  const [loading, setLoading] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const [filename, setFilename] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [error, setError] = useState("");

  // Clear old generation state when the
  // transaction or selected website changes.
  useEffect(() => {
    setPdfUrl("");
    setFilename("");
    setIsDraft(false);
    setError("");
  }, [transaction, website]);

  // Release temporary browser object URLs.
  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  async function handleGenerate() {
    if (!transaction || !website || loading) {
      return;
    }

    setLoading(true);
    setError("");
    setPdfUrl("");
    setFilename("");
    setIsDraft(false);

    try {
      const response = await fetch("/api/invoices/pdf", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          website,
          transaction,
        }),
      });

      if (!response.ok) {
        const contentType = response.headers.get("Content-Type") || "";

        if (contentType.includes("application/json")) {
          const data = await response.json();

          throw new Error(data.message || "Unable to generate PDF.");
        }

        throw new Error("Unable to generate PDF.");
      }

      const blob = await response.blob();

      const disposition = response.headers.get("Content-Disposition") || "";

      const filenameMatch = disposition.match(/filename="([^"]+)"/);

      const generatedFilename = filenameMatch
        ? filenameMatch[1]
        : `${website}-invoice.pdf`;

      setFilename(generatedFilename);

      setIsDraft(response.headers.get("X-Invoice-Draft") === "true");

      setPdfUrl(URL.createObjectURL(blob));
    } catch (err) {
      setError(err.message || "Unable to generate PDF.");
    } finally {
      setLoading(false);
    }
  }

  function handleDownload() {
    if (!pdfUrl) {
      return;
    }

    const link = document.createElement("a");

    link.href = pdfUrl;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-slate-900">
          Generate Invoice PDF
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Generate a PDF using the selected website&apos;s invoice template and
          transaction data.
        </p>
      </div>

      {!transaction ? (
        <div className="rounded-lg bg-slate-50 p-5 text-sm text-slate-500">
          Upload an Excel file and select a valid transaction first.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <FileText className="text-blue-600" size={22} />

              <div>
                <p className="font-medium text-slate-900">
                  Order {transaction.orderNumber || transaction.invoiceNumber}
                </p>

                <p className="text-sm text-slate-500">
                  {transaction.customerName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading || !website}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <FileText size={17} />
                  Generate PDF
                </>
              )}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle size={18} />
              {error}
            </div>
          )}

          {pdfUrl && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {filename}
                  </p>

                  {isDraft && (
                    <p className="mt-1 text-xs text-amber-700">
                      Draft only — shipping amount must be confirmed.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download size={17} />
                  Download PDF
                </button>
              </div>

              <iframe
                title="Generated invoice PDF"
                src={pdfUrl}
                className="h-162.5 w-full rounded-lg border border-slate-200"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
