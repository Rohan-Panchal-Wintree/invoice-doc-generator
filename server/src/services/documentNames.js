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

  if (websiteId === "musicct") {
    const order = String(transaction.invoiceNumber ?? "").trim().replace(/^INV-\d{4}-/i, "");
    const clean = value => String(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
    const safeOrder = clean(order);
    const safeName = clean(transaction.customerName ?? "");
    if (!safeOrder || !safeName) throw new Error("Musicct order number and customer name are required.");
    return `Musicct_Invoice_${safeOrder}_${safeName}${isDraft ? "-DRAFT" : ""}.pdf`;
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
