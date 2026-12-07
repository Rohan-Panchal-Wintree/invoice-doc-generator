import { useEffect, useState } from "react";

import {
  FileText,
  Mail,
  Upload,
  Files,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import { api } from "./services/api";
import TemplatePreview from "./components/TemplatePreview";
import TransactionUpload from "./components/TransactionUpload";
import InvoicePDF from "./components/InvoicePDF";
import WebsiteFields from "./components/WebsiteFields";
import EmailExport from "./components/EmailExport";
import WebsiteSelect from "./components/WebsiteSelect";

const SELECTED_WEBSITE_KEY = "invoice-generator-selected-website";

export default function App() {
  const [websites, setWebsites] = useState([]);
  const [selectedWebsite, setSelectedWebsite] = useState("");
  const [transactionData, setTransactionData] = useState(null);
  const [selectedRowNumber, setSelectedRowNumber] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const validTransactions =
    transactionData?.transactions?.filter(
      (transaction) => transaction.status === "valid",
    ) || [];

  const selectedTransaction =
    validTransactions.find(
      (transaction) => String(transaction.rowNumber) === selectedRowNumber,
    ) ||
    validTransactions[0] ||
    null;

  function handleWebsiteChange(websiteId) {
    setSelectedWebsite(websiteId);

    localStorage.setItem(SELECTED_WEBSITE_KEY, websiteId);

    // Reset transaction data when changing websites.
    setTransactionData(null);
    setSelectedRowNumber("");
  }

  useEffect(() => {
    async function loadWebsites() {
      try {
        const response = await api.getWebsites();
        const availableWebsites = response.websites || [];

        setWebsites(availableWebsites);

        const savedWebsite = localStorage.getItem(SELECTED_WEBSITE_KEY);

        const savedWebsiteExists = availableWebsites.some(
          (website) => website.id === savedWebsite,
        );

        const initialWebsite = savedWebsiteExists
          ? savedWebsite
          : availableWebsites[0]?.id || "";

        setSelectedWebsite(initialWebsite);

        if (initialWebsite) {
          localStorage.setItem(SELECTED_WEBSITE_KEY, initialWebsite);
        } else {
          localStorage.removeItem(SELECTED_WEBSITE_KEY);
        }
      } catch (err) {
        setError("Unable to connect to the backend.");
      } finally {
        setLoading(false);
      }
    }

    loadWebsites();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-5">
          <div className="rounded-xl bg-blue-600 p-2.5 text-white">
            <Files size={22} />
          </div>

          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Document Generator
            </h1>

            <p className="text-sm text-slate-500">Invoice & Email Automation</p>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Website selection */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Select Website
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Choose the website whose documents you want to generate.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-600">
              <AlertCircle size={18} />
              {error}
            </div>
          )}

          {/* <div className="relative max-w-md">
            <select
              value={selectedWebsite}
              onChange={(event) => {
                setSelectedWebsite(event.target.value);
                setTransactionData(null);
                setSelectedRowNumber("");
              }}
              disabled={loading || !!error}
              className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-4 py-3 pr-10 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-50"
            >
              {loading ? (
                <option value="">Loading websites...</option>
              ) : websites.length === 0 ? (
                <option value="">No websites available</option>
              ) : (
                websites.map((website) => (
                  <option key={website.id} value={website.id}>
                    {website.name}
                  </option>
                ))
              )}
            </select>

            <ChevronDown
              size={18}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div> */}

          <WebsiteSelect
            websites={websites}
            value={selectedWebsite}
            onChange={handleWebsiteChange}
            disabled={loading || !!error}
          />

          {!loading && !error && selectedWebsite && (
            <div className="mt-4 flex items-center gap-2 text-sm text-green-600">
              <CheckCircle2 size={17} />
              Website loaded successfully
            </div>
          )}
        </section>

        <WebsiteFields website={selectedWebsite} />

        {/* Templates */}

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Document Templates
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Preview the invoice and email layouts for the selected website.
            </p>
          </div>

          {validTransactions.length > 0 && (
            <div className="mb-5 max-w-md">
              <label
                htmlFor="preview-transaction"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Preview Transaction
              </label>

              <select
                id="preview-transaction"
                value={
                  selectedTransaction
                    ? String(selectedTransaction.rowNumber)
                    : ""
                }
                onChange={(event) => setSelectedRowNumber(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {validTransactions.map((transaction) => (
                  <option
                    key={transaction.rowNumber}
                    value={String(transaction.rowNumber)}
                  >
                    {transaction.invoiceNumber}
                    {" — "}
                    {transaction.customerName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <TemplatePreview
            website={selectedWebsite}
            transaction={selectedTransaction}
          />
        </section>

        <InvoicePDF
          key={`${selectedWebsite}-${selectedTransaction?.rowNumber ?? "none"}`}
          website={selectedWebsite}
          transaction={selectedTransaction}
        />

        <EmailExport
          key={`email-${selectedWebsite}-${selectedTransaction?.rowNumber ?? "none"}`}
          website={selectedWebsite}
          transaction={selectedTransaction}
        />

        {/* Transactions */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-900">
              Upload Transactions
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Upload one Excel file to prepare invoice and email documents for
              the selected website.
            </p>
          </div>

          <TransactionUpload
            key={selectedWebsite}
            website={selectedWebsite}
            onTransactionsChange={(result) => {
              setTransactionData(result);
              setSelectedRowNumber("");
            }}
          />
        </section>
      </main>
    </div>
  );
}

function TemplateCard({ icon: Icon, title, description }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-5">
      <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
        <Icon size={24} />
      </div>

      <div>
        <h3 className="font-medium text-slate-900">{title}</h3>

        <p className="mt-1 text-sm text-slate-500">{description}</p>

        <p className="mt-2 text-xs text-slate-400">
          Preview coming in the next stage
        </p>
      </div>
    </div>
  );
}
