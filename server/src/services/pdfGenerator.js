const fs = require("fs/promises");
const path = require("path");
const { chromium } = require("playwright");
const { PDFDocument } = require("pdf-lib");

const { getWebsite, getTemplatePath } = require("../config/websites");

const { renderWebsiteTemplate } = require("./templateEngine");

function validateTransaction(transaction, website) {
  if (!transaction || transaction.status !== "valid") {
    throw new Error("Transaction is not valid.");
  }

  if (
    !transaction.invoiceNumber ||
    !transaction.date ||
    !Array.isArray(transaction.items) ||
    transaction.items.length === 0 ||
    !Number.isFinite(transaction.amount)
  ) {
    throw new Error("Transaction contains incomplete invoice data.");
  }

  const subtotalCents = transaction.items.reduce((sum, item) => {
    if (
      !item.name ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0
    ) {
      throw new Error("Invalid invoice product information.");
    }

    return sum + Math.round(item.unitPrice * 100) * item.quantity;
  }, 0);

  const shippingKnown =
    transaction.shippingProvided === true &&
    Number.isFinite(transaction.shippingCost) &&
    transaction.shippingCost >= 0;

  // Only websites requiring shipping should
  // generate draft PDFs for missing shipping.
  const requiresShipping = website.requiresShipping !== false;

  const isDraft = requiresShipping && !shippingKnown;

  // Preserve the existing subtotal + shipping
  // validation for physical product orders.
  if (requiresShipping && shippingKnown) {
    const calculatedTotal =
      subtotalCents + Math.round(transaction.shippingCost * 100);

    if (calculatedTotal !== Math.round(transaction.amount * 100)) {
      throw new Error(
        "Product subtotal plus shipping does not match the payment amount.",
      );
    }
  }

  return {
    isDraft,
  };
}

async function createBrowser() {
  return chromium.launch({
    headless: true,
  });
}

async function prepareInvoiceHTML(websiteId, transaction, isDraft) {
  // Always render the selected website's
  // invoice through the shared template engine.
  let html = await renderWebsiteTemplate(websiteId, "invoice", transaction, {
    isDraft,
  });

  // Each website owns its own stylesheet.
  const website = getWebsite(websiteId);

  const cssPath = getTemplatePath(websiteId, website.stylesheet);

  let css = await fs.readFile(cssPath, "utf8");

  // Embed the website's background image into the CSS.
  // This works for Lumzair, Klaiddo, Coderstask,
  // and future websites using the same convention.
  const backgroundUrl = `/template-assets/${websiteId}/assets/background.png`;

  if (css.includes(backgroundUrl)) {
    const backgroundPath = path.join(
      path.dirname(cssPath),
      "assets",
      "background.png",
    );

    const backgroundBuffer = await fs.readFile(backgroundPath);

    const backgroundDataUrl = `data:image/png;base64,${backgroundBuffer.toString("base64")}`;

    css = css.replaceAll(backgroundUrl, backgroundDataUrl);
  }

  // Replace an invoice asset link with embedded CSS.
  // This ensures Playwright can render PDFs
  // without relying on a running asset server.
  const stylesheetLink =
    /<link\b[^>]*href=["']\/template-assets\/[^"']+\/invoice\.css["'][^>]*\/?>/gi;

  if (stylesheetLink.test(html)) {
    html = html.replace(stylesheetLink, () => `<style>\n${css}\n</style>`);
  } else if (!/<style\b/i.test(html)) {
    // Some templates do not include a CSS link.
    // Embed their stylesheet when necessary.
    html = html.replace(
      /<\/head>/i,
      () => `<style>\n${css}\n</style>\n</head>`,
    );
  }

  if (isDraft) {
    const notice = `
      <div class="draft-notice">
        DRAFT — SHIPPING COST NOT CONFIRMED
      </div>
    `;

    // Preserve Lumzair's existing placement.
    if (html.includes('<main class="invoice">')) {
      html = html.replace(
        '<main class="invoice">',
        `<main class="invoice">${notice}`,
      );
    } else {
      html = html.replace(
        /<body([^>]*)>/i,
        (_, attributes) => `<body${attributes}>${notice}`,
      );
    }

    html = html.replace(
      /<\/head>/i,
      () => `
        <style>
          .draft-notice {
            padding: 8px;
            margin-bottom: 10px;
            background: #fff2db;
            color: #8a5500;
            text-align: center;
            font: bold 12px Arial, sans-serif;
          }
        </style>
      </head>`,
    );
  }

  return html;
}

async function generateInvoicePDF(
  transaction,
  existingBrowser = null,
  websiteId = "lumzair",
) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  const { isDraft } = validateTransaction(transaction, website);

  const html = await prepareInvoiceHTML(websiteId, transaction, isDraft);

  const ownsBrowser = !existingBrowser;

  const browser = existingBrowser || (await createBrowser());

  let page;

  try {
    page = await browser.newPage({
      viewport: {
        width: 1000,
        height: 1400,
      },
    });

    await page.setContent(html, {
      waitUntil: "load",
    });

    await page.evaluate(() => document.fonts.ready);

    await page.emulateMedia({
      media: "print",
    });

    // Scale the complete PDF, regardless of which
    // HTML elements or CSS classes a website uses.
    const scales = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5];

    for (const scale of scales) {
      const buffer = await page.pdf({
        format: "A4",
        printBackground: true,

        // Enforce A4 even when website CSS
        // contains its own @page size.
        preferCSSPageSize: false,

        // Playwright scales the entire document,
        // not just elements with class "invoice".
        scale,

        margin: {
          top: "0",
          right: "0",
          bottom: "0",
          left: "0",
        },
      });

      const pdf = await PDFDocument.load(buffer);
      const pageCount = pdf.getPageCount();

      if (pageCount === 1) {
        return {
          buffer,
          isDraft,
          pageCount,
        };
      }
    }

    throw new Error(
      "Invoice content exceeds one A4 page. " +
        "Review the product list or template spacing.",
    );
  } finally {
    if (page) {
      await page.close();
    }

    if (ownsBrowser) {
      await browser.close();
    }
  }
}

module.exports = {
  createBrowser,
  generateInvoicePDF,
};
