import { useRef, useState } from "react";

import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  X,
  Archive,
  Download,
} from "lucide-react";

import {
  api,
  startBatchJob,
  getBatchJob,
  downloadBatchJob,
} from "../services/api";

import GenerationProgressModal from "./GenerationProgressModal";

export default function TransactionUpload({ website, onTransactionsChange }) {
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [generating, setGenerating] = useState(null);
  const [generationError, setGenerationError] = useState("");
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(null);

  const [result, setResult] = useState(null);

  const clearResults = () => {
    setResult(null);
    setError("");
    onTransactionsChange?.(null);
    setGenerationError("");
    setGenerationProgress(null);
    setShowProgressModal(false);
  };

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];

    if (generating) return;

    clearResults();

    if (!selectedFile) {
      setFile(null);
      return;
    }

    if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
      setFile(null);
      setError("Please select an .xlsx Excel file.");
      return;
    }

    setFile(selectedFile);
  };

  const handleUpload = async (sheetName = "") => {
    if (!file || !website || loading || generating) return;

    setLoading(true);
    setError("");

    try {
      const response = await api.uploadTransactions(file, sheetName, website);

      setResult(response);
      onTransactionsChange?.(response);
    } catch (err) {
      setResult(null);
      onTransactionsChange?.(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = () => {
    if (generating) return;
    setFile(null);
    clearResults();

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  async function handleGenerateAll(type = "invoices") {
    if (
      !file ||
      !result ||
      !website ||
      generating ||
      loading ||
      result.summary.valid === 0 ||
      !["invoices", "documents"].includes(type)
    ) {
      return;
    }

    setGenerating(type);
    setGenerationError("");
    setShowProgressModal(true);
    setGenerationProgress({
      status: "running",
      stage: "Uploading workbook",
      processed: 0,
      total: result.summary.valid,
      succeeded: 0,
      failed: 0,
      errors: [],
    });

    try {
      const started = await startBatchJob(
        type,
        file,
        result.selectedSheet,
        website,
      );
      const jobId = started.job.id;
      let job = started.job;

      while (job.status === "running") {
        await new Promise((resolve) => setTimeout(resolve, 750));
        const latest = await getBatchJob(jobId);
        job = latest.job;
        setGenerationProgress(job);
      }

      if (job.status !== "completed") {
        const firstFailure = job.errors?.[0]?.error;
        throw new Error(
          [job.message || "Batch generation failed.", firstFailure]
            .filter(Boolean)
            .join(" "),
        );
      }

      const { blob, filename } = await downloadBatchJob(jobId);
      if (blob.size === 0) throw new Error("The generated ZIP file is empty.");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setGenerationError(error.message || "Document generation failed.");
    } finally {
      setShowProgressModal(false);
      setGenerating(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          <Upload size={24} />
        </div>

        <h3 className="font-medium text-slate-900">Upload Transaction File</h3>

        <p className="mt-1 text-sm text-slate-500">
          Select one Excel workbook (.xlsx)
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          disabled={Boolean(generating)}
          onChange={handleFileChange}
          className="hidden"
          id="transaction-file"
        />

        <label
          htmlFor="transaction-file"
          className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          <FileSpreadsheet size={17} />
          Choose Excel File
        </label>
      </div>

      {file && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <FileSpreadsheet size={21} className="shrink-0 text-green-600" />

            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {file.name}
              </p>

              <p className="text-xs text-slate-500">
                {(file.size / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRemove}
            disabled={loading || Boolean(generating)}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Remove file"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {file && (
        <button
          type="button"
          onClick={() => handleUpload()}
          disabled={loading || Boolean(generating) || !website}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 size={18} className="animate-spin" />
              Reading Transactions...
            </>
          ) : (
            <>
              <Upload size={18} />
              Preview Transactions
            </>
          )}
        </button>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Transaction Preview
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                Review the imported rows before generating documents.
              </p>
            </div>

            <select
              value={result.selectedSheet}
              onChange={(event) => handleUpload(event.target.value)}
              disabled={loading || Boolean(generating)}
              aria-label="Select worksheet"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {result.sheets.map((sheet) => (
                <option key={sheet.name} value={sheet.name}>
                  {sheet.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <SummaryCard label="Transactions" value={result.summary.total} />

            <SummaryCard
              label="Valid"
              value={result.summary.valid}
              color="text-green-600"
            />

            <SummaryCard
              label="Invalid"
              value={result.summary.invalid}
              color="text-red-600"
            />

            <SummaryCard
              label="Warnings"
              value={result.summary.warnings}
              color="text-amber-600"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-350 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">Invoice / Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Billing Address</th>
                  <th className="px-4 py-3">Card Type</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {result.transactions.map((tx) => (
                  <tr
                    key={tx.rowNumber}
                    className="align-top hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-4 text-slate-500">{tx.rowNumber}</td>

                    <td className="px-4 py-4 font-medium text-slate-900">
                      {tx.invoiceNumber || "—"}
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-medium text-slate-800">
                        {tx.customerName || "—"}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {tx.customerEmail || "—"}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                      {tx.phone || "—"}
                    </td>

                    <td className="min-w-55 max-w-[320px] px-4 py-4 text-slate-700">
                      <p className="wrap-break-word whitespace-normal leading-5">
                        {tx.address || "—"}
                      </p>

                      {tx.country && (
                        <p className="mt-1 text-xs text-slate-500">
                          {tx.country}
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                      {tx.paymentMethod || "—"}
                    </td>

                    <td className="min-w-50 max-w-75 px-4 py-4 text-slate-700">
                      {tx.items.length > 0
                        ? tx.items.map((item, index) => (
                            <p
                              key={`${item.name}-${item.unitPrice}-${index}`}
                              className="mb-1 wrap-break-word leading-5"
                            >
                              {item.name}
                              {item.quantity > 1 && ` × ${item.quantity}`}
                            </p>
                          ))
                        : "—"}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                      {tx.date || "—"}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 font-medium text-slate-800">
                      {tx.amount === null
                        ? "—"
                        : `${tx.currency} ${tx.amount.toFixed(2)}`}
                    </td>

                    <td className="min-w-45 px-4 py-4">
                      <div className="space-y-2">
                        {tx.status === "valid" ? (
                          <StatusLabel
                            icon={CheckCircle2}
                            text="Valid"
                            color="text-green-700"
                          />
                        ) : (
                          <StatusLabel
                            icon={AlertCircle}
                            text="Invalid"
                            color="text-red-700"
                          />
                        )}

                        {tx.errors.map((message, index) => (
                          <p
                            key={`error-${index}`}
                            className="text-xs text-red-600"
                          >
                            {message}
                          </p>
                        ))}

                        {tx.warnings.map((message, index) => (
                          <p
                            key={`warning-${index}`}
                            className="flex items-start gap-1 text-xs text-amber-700"
                          >
                            <AlertTriangle
                              size={12}
                              className="mt-0.5 shrink-0"
                            />
                            {message}
                          </p>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center gap-3">
                <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                  <Archive size={22} />
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900">
                    Generate Documents
                  </h3>

                  <p className="text-sm text-slate-500">
                    Download invoice PDFs only, or generate the complete
                    document set for every valid transaction.
                  </p>
                </div>
              </div>

              <div className="mb-4 rounded-lg bg-slate-50 p-4">
                <p className="text-sm text-slate-600">
                  Transactions found:
                  <strong className="ml-2 text-slate-900">
                    {result.summary.total}
                  </strong>
                </p>

                <p className="mt-1 text-sm text-slate-600">
                  Valid transactions:
                  <strong className="ml-2 text-green-700">
                    {result.summary.valid}
                  </strong>
                </p>

                {result.summary.invalid > 0 && (
                  <p className="mt-1 text-sm text-red-700">
                    {result.summary.invalid} invalid transactions will be
                    excluded and reported in the ZIP.
                  </p>
                )}

                <p className="mt-2 text-xs text-amber-700">
                  Invoices with unconfirmed shipping charges will be marked as
                  drafts.
                </p>
              </div>

              <div className="space-y-3">
                {/* Existing invoice-only ZIP */}
                <button
                  type="button"
                  onClick={() => handleGenerateAll("invoices")}
                  disabled={Boolean(generating) || result.summary.valid === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {generating === "invoices" ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Generating invoice ZIP...
                    </>
                  ) : (
                    <>
                      <Download size={18} />
                      Generate & Download Invoice ZIP
                    </>
                  )}
                </button>

                {/* New complete-document ZIP */}
                <button
                  type="button"
                  onClick={() => handleGenerateAll("documents")}
                  disabled={Boolean(generating) || result.summary.valid === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {generating === "documents" ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Generating complete ZIP...
                    </>
                  ) : (
                    <>
                      <Archive size={18} />
                      Generate & Download Complete ZIP
                    </>
                  )}
                </button>

                <p className="text-center text-xs text-slate-500">
                  Complete ZIP includes invoice PDFs, email HTML, PNG
                  screenshots, and a generation report.
                </p>
              </div>
            </div>

            {result.transactions.length === 0 && (
              <p className="p-6 text-center text-sm text-slate-500">
                No transactions found in this worksheet.
              </p>
            )}
          </div>
        </div>
      )}

      {generationError && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-sm text-red-700"
        >
          {generationError}
        </div>
      )}

      <GenerationProgressModal
        open={showProgressModal}
        progress={generationProgress}
      />
    </div>
  );
}

function SummaryCard({ label, value, color = "text-slate-900" }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <p className="text-xs text-slate-500">{label}</p>

      <p className={`mt-2 text-2xl font-semibold ${color}`}>{value}</p>
    </div>
  );
}

function StatusLabel({ icon: Icon, text, color }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${color}`}
    >
      <Icon size={14} />
      {text}
    </span>
  );
}
