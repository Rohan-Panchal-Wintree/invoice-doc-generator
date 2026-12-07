import { useEffect, useState } from "react";

import { Eye, FileText, Mail, X, Loader2, AlertCircle } from "lucide-react";

const TEMPLATE_TYPES = {
  invoice: {
    title: "Invoice Template",
    description: "Invoice document layout",
    icon: FileText,
    width: 940,
  },

  email: {
    title: "Email Template",
    description: "Roundcube email layout",
    icon: Mail,
    width: 1280,
  },
};

function PreviewCard({
  website,
  type,
  html,
  isLoading,
  error,
  hasTransaction,
  onPreview,
}) {
  const template = TEMPLATE_TYPES[type];
  const Icon = template.icon;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-3 border-b border-slate-100 p-4">
        <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <Icon size={20} />
        </div>

        <div>
          <h3 className="font-semibold text-slate-900">{template.title}</h3>

          <p className="text-xs text-slate-500">{template.description}</p>
        </div>
      </div>

      <div className="relative h-72 overflow-hidden bg-slate-100">
        {isLoading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={18} className="animate-spin" />
            Loading {type}...
          </div>
        ) : error ? (
          <div className="flex h-full items-center justify-center gap-2 px-4 text-center text-sm text-red-600">
            <AlertCircle size={18} />
            {error}
          </div>
        ) : html ? (
          <iframe
            key={`${website}-${type}-${html.length}`}
            title={`${template.title} thumbnail`}
            srcDoc={html}
            sandbox=""
            className="pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-white shadow-sm"
            style={{
              width: `${template.width}px`,
              height: "1450px",
              transform: "scale(0.25)",
            }}
            scrolling="no"
            tabIndex={-1}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            No preview available.
          </div>
        )}

        <span className="absolute left-3 top-3 rounded-md bg-white/95 px-2 py-1 text-xs font-medium text-slate-600 shadow-sm">
          {hasTransaction ? "Transaction preview" : "Sample layout"}
        </span>
      </div>

      <div className="p-4">
        <button
          type="button"
          onClick={() => onPreview(type)}
          disabled={isLoading || !!error || !html}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          <Eye size={17} />
          View Full Preview
        </button>
      </div>
    </div>
  );
}

export default function TemplatePreview({ website, transaction = null }) {
  const [activePreview, setActivePreview] = useState(null);

  const [previews, setPreviews] = useState({
    invoice: {
      html: "",
      isLoading: false,
      error: "",
    },
    email: {
      html: "",
      isLoading: false,
      error: "",
    },
  });

  useEffect(() => {
    const controller = new AbortController();

    // Reset previews whenever website or transaction changes.
    setPreviews({
      invoice: {
        html: "",
        isLoading: !!website,
        error: "",
      },
      email: {
        html: "",
        isLoading: !!website,
        error: "",
      },
    });

    // Close any open preview when switching transactions.
    setActivePreview(null);

    if (!website) {
      return () => controller.abort();
    }

    async function loadPreview(type) {
      try {
        const url = transaction
          ? `/api/templates/${website}/${type}/preview`
          : `/api/templates/${website}/${type}`;

        const response = await fetch(url, {
          method: transaction ? "POST" : "GET",

          headers: transaction
            ? { "Content-Type": "application/json" }
            : undefined,

          body: transaction ? JSON.stringify({ transaction }) : undefined,

          signal: controller.signal,
        });

        if (!response.ok) {
          let message = `Unable to load ${type} preview.`;

          try {
            const data = await response.json();
            message = data.message || message;
          } catch {
            // Response may be plain text.
          }

          throw new Error(message);
        }

        const html = await response.text();

        if (controller.signal.aborted) return;

        setPreviews((current) => ({
          ...current,
          [type]: {
            html,
            isLoading: false,
            error: "",
          },
        }));
      } catch (error) {
        if (controller.signal.aborted) return;

        setPreviews((current) => ({
          ...current,
          [type]: {
            html: "",
            isLoading: false,
            error: error.message,
          },
        }));
      }
    }

    // Load both previews independently.
    loadPreview("invoice");
    loadPreview("email");

    return () => controller.abort();
  }, [website, transaction]);

  if (!website) return null;

  const current = activePreview ? TEMPLATE_TYPES[activePreview] : null;

  const activeData = activePreview ? previews[activePreview] : null;

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <PreviewCard
          website={website}
          type="invoice"
          html={previews.invoice.html}
          isLoading={previews.invoice.isLoading}
          error={previews.invoice.error}
          hasTransaction={!!transaction}
          onPreview={setActivePreview}
        />

        <PreviewCard
          website={website}
          type="email"
          html={previews.email.html}
          isLoading={previews.email.isLoading}
          error={previews.email.error}
          hasTransaction={!!transaction}
          onPreview={setActivePreview}
        />
      </div>

      {current && activeData?.html && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 md:p-6"
        >
          <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-semibold text-slate-900">
                  {current.title}
                </h2>

                <p className="text-xs text-slate-500">
                  {transaction
                    ? `Order ${
                        transaction.orderNumber || transaction.invoiceNumber
                      }`
                    : "Sample template preview"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActivePreview(null)}
                aria-label="Close preview"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <iframe
              title={current.title}
              srcDoc={activeData.html}
              sandbox=""
              className="min-h-0 w-full flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
    </>
  );
}
