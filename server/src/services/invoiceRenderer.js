const fs = require("fs/promises");
const path = require("path");
const Handlebars = require("handlebars");

const templatePath = path.resolve(
  __dirname,
  "../../templates/lumzair/invoice.html",
);

function formatDate(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "Not provided";
  }

  const [year, month, day] = value.split("-").map(Number);

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatMoney(value, currency) {
  if (value === null || value === undefined) {
    return "Not provided";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(Number(value));
}

function formatInvoiceNumber(number, date) {
  const raw = String(number).trim();

  // Preserve an existing invoice prefix.
  if (/^INV-\d{4}-/i.test(raw)) {
    return raw;
  }

  return `INV-${date.slice(0, 4)}-${raw}`;
}

function formatOrderNumber(number) {
  return String(number)
    .trim()
    .replace(/^INV-\d{4}-/i, "");
}

function prepareInvoiceData(transaction) {
  const {
    invoiceNumber,
    date,
    customerName,
    customerEmail,
    address,
    country,
    phone,
    paymentMethod,
    currency,
    amount,
    shippingCost,
    shippingProvided,
    trackingId,
    estimatedDelivery,
    items,
  } = transaction;

  if (
    !invoiceNumber ||
    !date ||
    !customerName ||
    !customerEmail ||
    !currency ||
    !Array.isArray(items) ||
    items.length === 0 ||
    !Number.isFinite(Number(amount)) ||
    amount === null
  ) {
    throw new Error("Transaction has missing invoice data.");
  }

  const normalizedCurrency = String(currency).toUpperCase();

  // Validate the currency before rendering.
  formatMoney(0, normalizedCurrency);

  const preparedItems = items.map((item, index) => {
    if (
      !item.name ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      !Number.isFinite(Number(item.unitPrice)) ||
      item.unitPrice === null ||
      Number(item.unitPrice) < 0
    ) {
      throw new Error(`Invalid item at position ${index + 1}.`);
    }

    const unitPrice = Number(item.unitPrice);

    return {
      number: index + 1,
      name: item.name,
      quantity: item.quantity,
      unitPrice: formatMoney(unitPrice, normalizedCurrency),
      total: formatMoney(unitPrice * item.quantity, normalizedCurrency),
    };
  });

  const subtotal =
    items.reduce(
      (sum, item) =>
        sum + Math.round(Number(item.unitPrice) * 100) * item.quantity,
      0,
    ) / 100;

  const shippingKnown =
    shippingProvided === true &&
    shippingCost !== null &&
    shippingCost !== undefined;

  return {
    invoiceNumber: formatInvoiceNumber(invoiceNumber, date),
    orderNumber: formatOrderNumber(invoiceNumber),
    invoiceDate: formatDate(date),
    orderDate: formatDate(date),

    customerName,
    customerEmail,
    address,
    country: country || "",
    phone: phone || "Not provided",

    paymentMethod: paymentMethod || "Not provided",
    paymentStatus: "Completed",
    orderStatus: "Completed",

    deliveryMethod: shippingKnown
      ? Number(shippingCost) === 0
        ? "Free Shipping"
        : "Shipping"
      : "Not provided",

    estimatedDelivery: formatDate(estimatedDelivery),
    trackingId: trackingId || "Not provided",

    items: preparedItems,
    subtotal: formatMoney(subtotal, normalizedCurrency),
    shipping: shippingKnown
      ? Number(shippingCost) === 0
        ? "Free"
        : formatMoney(shippingCost, normalizedCurrency)
      : "Not provided",

    total: formatMoney(amount, normalizedCurrency),
    amountDue: formatMoney(0, normalizedCurrency),
  };
}

async function renderInvoice(transaction) {
  const source = await fs.readFile(templatePath, "utf8");
  const template = Handlebars.compile(source);

  const data = prepareInvoiceData(transaction);

  return template(data);
}

module.exports = {
  renderInvoice,
};
