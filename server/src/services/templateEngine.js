const fs = require("fs/promises");
const Handlebars = require("handlebars");

const { getWebsite, getTemplatePath } = require("../config/websites");
const { renderInvoice } = require("./invoiceRenderer");
const { renderEmail } = require("./emailRenderer");
const { inlineTemplateAssets } = require("./templateAssets");

const hbs = Handlebars.create();

hbs.registerHelper("padId", (value, length = 10) => {
  const id = String(value ?? "").trim();

  const width = Number.isInteger(length)
    ? Math.min(Math.max(length, 1), 20)
    : 10;

  return id.padStart(width, "0");
});

// Shared currency formatting.
hbs.registerHelper("money", (value, currency) => {
  const amount = Number(value);

  if (
    value === null ||
    value === undefined ||
    value === "" ||
    !Number.isFinite(amount)
  ) {
    return "Not provided";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
  }).format(amount);
});

// Shared YYYY-MM-DD date formatting.
hbs.registerHelper("formatDate", (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "Not provided";
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return "Not provided";
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
});

hbs.registerHelper("shortDate", (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "Not provided";
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return "Not provided";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
});

hbs.registerHelper("padInvoiceId", (value) => {
  return String(value ?? "")
    .trim()
    .padStart(9, "0");
});

hbs.registerHelper("sentenceCase", (value) => {
  const text = String(value ?? "").trim();

  if (!text) {
    return "Service";
  }

  return (
    text.charAt(0).toLocaleUpperCase("en") +
    text.slice(1).toLocaleLowerCase("en")
  );
});

function capitalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en")
    .replace(
      /(^|[\s'-])(\p{L})/gu,
      (_, separator, letter) => separator + letter.toLocaleUpperCase("en"),
    );
}

function emailHeaderDateTime(transaction) {
  const date = String(transaction.emailDate ?? transaction.date ?? "").trim();

  const time = String(transaction.emailTime ?? transaction.time ?? "").trim();

  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(date)) {
    return date.replace("T", " ").slice(0, 16);
  }

  const displayTime = /^\d{2}:\d{2}(?::\d{2})?$/.test(time)
    ? time.slice(0, 5)
    : "";

  return [date, displayTime].filter(Boolean).join(" ");
}

function buildEmailProductSummary(items) {
  return items
    .map((item) => {
      const quantity = Number(item.quantity) || 1;

      return `${item.name}${quantity > 1 ? ` × ${quantity}` : ""}`;
    })
    .join(" + ");
}

function buildTemplateData(transaction, options = {}) {
  if (!transaction || typeof transaction !== "object") {
    throw new Error("Transaction data is required.");
  }

  const originalNumber = String(transaction.invoiceNumber ?? "").trim();

  if (!originalNumber) {
    throw new Error("Invoice number is required.");
  }

  const year = String(transaction.date ?? "").slice(0, 4);

  const invoiceNumber = /^INV-\d{4}-/i.test(originalNumber)
    ? originalNumber
    : `INV-${year}-${originalNumber}`;

  const orderNumber = originalNumber.replace(/^INV-\d{4}-/i, "");

  // Drafts only indicate unconfirmed shipping.
  const isDraft = options.isDraft ?? transaction.shippingProvided !== true;

  const items = (transaction.items || []).map((item, index) => {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);

    const total = Number.isFinite(item.total)
      ? item.total
      : unitPrice * quantity;

    return {
      ...item,
      number: index + 1,
      quantity,
      unitPrice,
      total,
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.total, 0);

  const shippingProvided = transaction.shippingProvided === true;

  const shippingCost = shippingProvided ? transaction.shippingCost : null;

  // Attachment filenames come from the real PDF
  // when PDF generation has already occurred.
  const fallbackPrefix = String(options.invoicePrefix || "invoice").replace(
    /[^a-zA-Z0-9_-]/g,
    "_",
  );

  const safeInvoiceNumber = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_");

  const pdfFilename = String(
    options.pdfFileName ||
      `${fallbackPrefix}-${safeInvoiceNumber}${isDraft ? "-DRAFT" : ""}.pdf`,
  );

  // Only allow relative paths to generated PDFs
  // inside our complete-document ZIP.
  const rawPdfRelativePath = String(options.pdfRelativePath || "");

  const validRelativePath =
    /^\.\.\/(?:invoices|draft-invoices)\/[a-zA-Z0-9_-]+\.pdf$/.test(
      rawPdfRelativePath,
    ) && rawPdfRelativePath.endsWith(`/${pdfFilename}`);

  const pdfRelativePath = validRelativePath ? rawPdfRelativePath : "";

  const customerFullName = capitalizeName(transaction.customerName);

  const firstName = customerFullName.split(/\s+/)[0] || "Customer";

  const emailProductSummary = buildEmailProductSummary(items);

  // Shared invoice presentation fields.
  // Preserve explicit invoice/order dates when supplied.
  const invoiceDate = String(
    transaction.invoiceDate ?? transaction.date ?? "",
  ).trim();

  const orderDate = String(
    transaction.orderDate ?? transaction.date ?? "",
  ).trim();

  // Optional delivery fields must be defined because
  // invoice templates use Handlebars strict mode.
  const deliveryMethod = String(
    transaction.deliveryMethod ?? "Not provided",
  ).trim();

  const estimatedDelivery = String(
    transaction.estimatedDelivery ?? "Not provided",
  ).trim();

  // Keep numeric values numeric for calculations.
  // Do not treat a missing shipping cost as zero.
  const shipping =
    transaction.shippingCost === null ||
    transaction.shippingCost === undefined ||
    transaction.shippingCost === ""
      ? "Not provided"
      : transaction.shippingCost;

  // The transaction amount is the payment total
  // from the uploaded Excel workbook.
  const total = transaction.amount;

  return {
    ...transaction,

    // Invoice date and order date.
    invoiceDate,
    orderDate,

    // Optional customer and payment fields.
    phone: String(transaction.phone ?? "").trim(),
    country: String(transaction.country ?? "").trim(),

    paymentMethod: String(transaction.paymentMethod ?? "Not provided").trim(),

    trackingId: String(transaction.trackingId ?? "").trim(),

    // Delivery information.
    deliveryMethod,
    estimatedDelivery,

    // Invoice totals.
    shipping,
    total,

    // Compatibility fields for Klaiddo.
    customerPhone: String(
      transaction.customerPhone ?? transaction.phone ?? "",
    ).trim(),

    transactionId: String(transaction.transactionId ?? "").trim(),

    speedOptimizationService: items.some((item) =>
      /speed optimization/i.test(String(item.name ?? "")),
    ),

    rawInvoiceNumber: originalNumber,
    invoiceNumber,
    orderNumber,

    // Shared email presentation fields.
    emailSubject: `Your Order Has Been Confirmed - ` + `Order #${orderNumber}`,

    headerDateTime: emailHeaderDateTime(transaction),

    greetingName: firstName,

    trackingDisplay: String(transaction.trackingId || "Not provided"),

    productLabel: items.length === 1 ? "Product" : "Products",

    productDescription: items.length === 1 ? "product" : "products",

    productSummary: emailProductSummary,

    // Fixed business rules.
    paymentStatus: "Completed",
    orderStatus: "Completed",
    amountDue: 0,

    // Capitalize names for invoices only.
    customerName:
      options.documentType === "invoice"
        ? customerFullName
        : transaction.customerName,

    isDraft,
    shippingProvided,
    shippingCost,

    items,
    subtotal,

    attachment: {
      filename: pdfFilename,

      size: Number.isFinite(options.pdfSizeBytes)
        ? `${(options.pdfSizeBytes / 1024).toFixed(2)} KB`
        : "",

      relativePath: pdfRelativePath,
    },
  };
}

async function renderWebsiteTemplate(
  websiteId,
  type,
  transaction,
  options = {},
) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  if (!["invoice", "email"].includes(type)) {
    throw new Error(`Unsupported template type: ${type}`);
  }

  const engine = website.engines?.[type] ?? website.engine;

  // Preserve compatibility during migration.
  if (engine === "legacy") {
    if (type === "invoice") {
      return renderInvoice(transaction);
    }

    return renderEmail(transaction, options);
  }

  if (engine !== "handlebars") {
    throw new Error(`Unsupported template engine: ${engine}`);
  }

  const data = buildTemplateData(transaction, {
    ...options,
    documentType: type,
    invoicePrefix: website.invoicePrefix || website.id,
  });

  const templatePath = getTemplatePath(websiteId, website.templates[type]);

  const source = await fs.readFile(templatePath, "utf8");

  const template = hbs.compile(source, {
    strict: true,
  });

  let html = template(data);

  // Embed the website's stylesheet when an invoice
  // template doesn't already provide its own styles.
  if (
    type === "invoice" &&
    !/<style\b/i.test(html) &&
    !/<link\b[^>]*rel=["']stylesheet["']/i.test(html)
  ) {
    const cssPath = getTemplatePath(websiteId, website.stylesheet);

    const css = await fs.readFile(cssPath, "utf8");

    html = html.replace(
      /<\/head>/i,
      () => `<style>\n${css}\n</style>\n</head>`,
    );
  }

  // return html;
  return inlineTemplateAssets(html, websiteId);
}

module.exports = {
  renderWebsiteTemplate,
  buildTemplateData,
};
