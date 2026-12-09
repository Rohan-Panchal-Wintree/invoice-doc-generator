const { getWebsite } = require("../config/websites");

function getInvoiceNumber(transaction) {
  const original = String(transaction?.invoiceNumber ?? "").trim();

  const year = String(transaction?.date ?? "").slice(0, 4);

  if (!original) {
    throw new Error("Invoice number is required.");
  }

  if (/^INV-\d{4}-/i.test(original)) {
    return original;
  }

  if (!/^\d{4}$/.test(year)) {
    throw new Error("Valid transaction year is required.");
  }

  return `INV-${year}-${original}`;
}

function getInvoiceFilename(websiteId, transaction, isDraft = false) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  const invoiceNumber = getInvoiceNumber(transaction);

  const safeNumber = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_");

  const prefix = String(website.invoicePrefix || website.id).replace(
    /[^a-zA-Z0-9_-]/g,
    "_",
  );

  return `${prefix}-${safeNumber}` + `${isDraft ? "-DRAFT" : ""}.pdf`;
}

function getDocumentFilename(websiteId, transaction, isDraft, extension) {
  if (!["html", "png"].includes(extension)) {
    throw new Error("Unsupported document extension.");
  }

  const pdfFilename = getInvoiceFilename(websiteId, transaction, isDraft);

  return pdfFilename.replace(/\.pdf$/i, `.${extension}`);
}

module.exports = {
  getInvoiceNumber,
  getInvoiceFilename,
  getDocumentFilename,
};
