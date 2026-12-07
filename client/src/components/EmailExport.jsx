import { useState } from "react";

import { Download, FileCode2, Image, Loader2 } from "lucide-react";

export default function EmailExport({ website, transaction }) {
  const [downloading, setDownloading] = useState(null);
  const [error, setError] = useState("");

  async function downloadEmail(format) {
    if (!transaction || downloading) return;

    setDownloading(format);
    setError("");

    try {
      const response = await fetch(`/api/emails/${website}/${format}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transaction }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        throw new Error(data.message || "Email export failed.");
      }

      const blob = await response.blob();

      const disposition = response.headers.get("Content-Disposition") || "";

      const filenameMatch = disposition.match(/filename="([^"]+)"/);

      const filename = filenameMatch
        ? filenameMatch[1]
        : `lumzair-email.${format === "html" ? "html" : "png"}`;

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(null);
    }
  }

  if (!website || !transaction) {
    return null;
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4">
        <h3 className="font-semibold text-slate-900">Email Documents</h3>

        <p className="mt-1 text-sm text-slate-500">
          Export the email preview for the selected transaction. The email is
          not sent.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => downloadEmail("html")}
          disabled={downloading !== null}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {downloading === "html" ? (
            <Loader2 size={17} className="animate-spin" />
          ) : (
            <FileCode2 size={17} />
          )}
          <Download size={16} />
          Download Email HTML
        </button>

        <button
          type="button"
          onClick={() => downloadEmail("screenshot")}
          disabled={downloading !== null}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {downloading === "screenshot" ? (
            <Loader2 size={17} className="animate-spin" />
          ) : (
            <Image size={17} />
          )}
          <Download size={16} />
          Download Email Screenshot
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
