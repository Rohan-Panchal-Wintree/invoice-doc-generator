const fs = require("fs/promises");
const path = require("path");
const cheerio = require("cheerio");

const EMAIL_TEMPLATE = path.resolve(
  __dirname,
  "../../templates/lumzair/email.html",
);

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMoney(value, currency) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    throw new Error("Invalid amount in email transaction.");
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
  }).format(amount);
}

function getOrderNumber(transaction) {
  return String(transaction.invoiceNumber ?? "")
    .trim()
    .replace(/^INV-\d{4}-/i, "");
}

function getInvoiceFilename(transaction, isDraft) {
  const original = String(transaction.invoiceNumber ?? "").trim();
  const year = String(transaction.date ?? "").slice(0, 4);

  const invoiceNumber = /^INV-\d{4}-/i.test(original)
    ? original
    : `INV-${year}-${original}`;

  const safeNumber = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "_");

  return `lumzair-${safeNumber}${isDraft ? "-DRAFT" : ""}.pdf`;
}

function toTitleCaseName(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\b([a-z])/g, (match) => match.toUpperCase());
}

function getGreetingName(fullName) {
  const formatted = toTitleCaseName(fullName);
  return formatted.split(/\s+/)[0] || formatted;
}

function getHeaderDateTime(transaction) {
  const date = String(transaction.emailDate ?? transaction.date ?? "").trim();

  const time = String(transaction.emailTime ?? transaction.time ?? "").trim();

  // The normalized Excel reader may include seconds.
  // Roundcube's reference layout displays HH:mm.
  const displayTime = /^\d{2}:\d{2}(?::\d{2})?$/.test(time)
    ? time.slice(0, 5)
    : "";

  // Avoid appending a time twice if the date already
  // includes one.
  if (/\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(date)) {
    return date.replace("T", " ").slice(0, 16);
  }

  return [date, displayTime].filter(Boolean).join(" ");
}

function buildProductLine(transaction) {
  const items = Array.isArray(transaction.items) ? transaction.items : [];

  if (items.length === 0) {
    return "Not provided";
  }

  if (items.length === 1) {
    const item = items[0];
    const quantity = Number(item.quantity) || 1;

    return escapeHtml(item.name) + (quantity > 1 ? `, ${quantity}PCS` : "");
  }

  return items
    .map((item) => {
      const quantity = Number(item.quantity) || 1;
      return escapeHtml(item.name) + (quantity > 1 ? ` × ${quantity}` : "");
    })
    .join(" + ");
}

function buildEmailBody(transaction) {
  const orderNumber = getOrderNumber(transaction);
  const greetingName = getGreetingName(transaction.customerName);
  const tracking = transaction.trackingId
    ? escapeHtml(transaction.trackingId)
    : "Not provided";

  const productLine = buildProductLine(transaction);
  const amountPaid = formatMoney(transaction.amount, transaction.currency);

  return `
    Dear ${escapeHtml(greetingName)},<br><br>

    Thank you for choosing Lumzair. We have received your order and payment successfully.<br><br>

    <b>Order details</b><br>
    <b>Order number:</b> #${escapeHtml(orderNumber)}<br>
    <b>Tracking ID:</b> ${tracking}<br>
    <b>${Array.isArray(transaction.items) && transaction.items.length > 1 ? "Products" : "Product"}:</b> ${productLine}<br>
    <b>Amount paid:</b> ${escapeHtml(amountPaid)}<br><br>

    Your invoice is attached to this email. You can view your ordered product${Array.isArray(transaction.items) && transaction.items.length > 1 ? "s" : ""}, ${productLine}, anytime from the Order section of your Lumzair account.<br><br>

    Kind regards,<br>
    Lumzair Support Team<br>
    <a href="mailto:support@lumzair.com">support@lumzair.com</a><br>
    <a href="https://lumzair.com">lumzair.com</a> | Contact support
  `;
}

function removeComments($) {
  function clean(node) {
    if (!node.children) return;

    for (const child of [...node.children]) {
      if (child.type === "comment") {
        $(child).remove();
      } else {
        clean(child);
      }
    }
  }

  clean($.root()[0]);
}

function cleanSavedPage($) {
  $("script, iframe, object, embed, form, base").remove();
  $('meta[http-equiv="refresh"]').remove();

  $('link[rel="stylesheet"]').remove();
  $('link[rel="preconnect"]').remove();
  $('link[rel="prefetch"]').remove();

  removeComments($);

  $("*").each((_, element) => {
    const attributes = Object.keys(element.attribs || {});

    for (const name of attributes) {
      const normalized = name.toLowerCase();

      if (
        normalized.startsWith("on") ||
        normalized.startsWith("data-") ||
        normalized === "srcset" ||
        normalized === "formaction" ||
        normalized === "bis_skin_checked"
      ) {
        $(element).removeAttr(name);
      }
    }

    if (element.name === "img") {
      const src = $(element).attr("src") || "";

      const isEmbeddedImage =
        /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,/i.test(src);

      if (!isEmbeddedImage) {
        $(element).removeAttr("src");
      }
    }
  });

  $("style").each((_, element) => {
    const css = $(element).html() || "";

    const cleaned = css
      .replace(/@import\s+[^;]+;/gi, "")
      .replace(/url\(\s*["']?https?:\/\/[^)]*\)/gi, "none");

    $(element).text(cleaned);
  });
}

function validateTemplate($) {
  const requiredSelectors = {
    subject: "#message-header .subject",
    header: "#message-header .header-summary",
    body: "#messagebody .pre",
    attachment: "#attachment-list #attach1",
    attachmentName: "#attachment-list #attach1 .attachment-name",
    attachmentSize: "#attachment-list #attach1 .attachment-size",
    attachmentLink: "#attachment-list #attach1 a.filename",
  };

  for (const [name, selector] of Object.entries(requiredSelectors)) {
    if ($(selector).length !== 1) {
      throw new Error(
        `Email template is missing or duplicates ${name}: ${selector}`,
      );
    }
  }
}

function preserveRoundcubeLayout($) {
  // The original template already contains all
  // Roundcube styling and its embedded icon font.
  // Only lock the desktop sidebar to the compact
  // layout used in the reference screenshot.

  $("head").append(`
    <style id="roundcube-reference-layout">
      @media screen and (min-width: 769px) {
        #layout-menu {
          width: 42px !important;
          min-width: 42px !important;
          flex: 0 0 42px !important;
        }

        #layout-menu .popover-header {
          width: 42px !important;
        }

        #layout-menu .popover-header img {
          max-width: 42px !important;
        }

        #taskmenu a {
          width: 42px !important;
          height: 42px !important;
          font-size: 1.2rem !important;
          padding: 0 !important;
        }

        #taskmenu a:before {
          float: none !important;
          line-height: 42px !important;
        }

        #taskmenu .special-buttons {
          width: 42px !important;
        }

        #taskmenu span.inner {
          display: none !important;
        }
      }
    </style>
  `);
}

async function renderEmail(transaction, options = {}) {
  if (!transaction?.invoiceNumber) {
    throw new Error("Invoice number is required.");
  }

  if (!transaction?.customerEmail) {
    throw new Error("Customer email is required.");
  }

  if (!Array.isArray(transaction.items) || transaction.items.length === 0) {
    throw new Error("At least one product is required.");
  }

  const source = await fs.readFile(EMAIL_TEMPLATE, "utf8");
  const $ = cheerio.load(source);

  validateTemplate($);
  cleanSavedPage($);
  preserveRoundcubeLayout($);

  const isDraft = options.isDraft ?? false;
  const orderNumber = getOrderNumber(transaction);
  const subject = `Your Order Has Been Confirmed - Order #${orderNumber}`;
  const filename =
    options.pdfFileName || getInvoiceFilename(transaction, isDraft);

  const attachmentSize = Number.isFinite(options.pdfSizeBytes)
    ? `(${(options.pdfSizeBytes / 1024).toFixed(2)} KB)`
    : "";

  const subjectElement = $("#message-header .subject");

  // Keep the original Roundcube icon and markup.
  const subjectTextNode = subjectElement
    .contents()
    .filter((_, node) => node.type === "text")
    .first();

  if (subjectTextNode.length) {
    subjectTextNode.replaceWith(`${subject} `);
  } else {
    subjectElement.prepend(`${subject} `);
  }

  const headerSummary = $("#message-header .header-summary");
  const headerLine = $("<span>");

  headerLine.append("To ");

  headerLine.append(
    $("<a>")
      .addClass("rcmContactAddress")
      .attr("href", `mailto:${transaction.customerEmail}`)
      .text(transaction.customerEmail),
  );

  headerLine.append(" on ");

  headerLine.append(
    $("<span>").addClass("text-nowrap").text(getHeaderDateTime(transaction)),
  );

  headerSummary.empty().append(headerLine);

  $("#messagebody .pre").first().html(buildEmailBody(transaction));

  const attachment = $("#attachment-list #attach1");

  attachment.find(".attachment-name").text(filename);
  attachment.find(".attachment-size").text(attachmentSize);

  const attachmentLink = attachment.find("a.filename");
  const relativePath = options.pdfRelativePath;

  const isValidRelativePath =
    typeof relativePath === "string" &&
    /^\.\.\/(?:invoices|draft-invoices)\/[a-zA-Z0-9_-]+\.pdf$/i.test(
      relativePath,
    );

  if (isValidRelativePath) {
    attachmentLink.attr("href", relativePath);
  } else {
    attachmentLink.removeAttr("href");
  }

  const optionsLink = attachment
    .find("a")
    .filter(
      (_, element) => $(element).text().trim().toLowerCase() === "options",
    )
    .first();

  if (optionsLink.length) {
    optionsLink.removeAttr("href");
  }

  $("title").text(`Lumzair Order Email - ${orderNumber}`);

  $("#local-preview-notice").remove();

  return $.html();
}

module.exports = {
  renderEmail,
};
