const ExcelJS = require("exceljs");
const fs = require("fs/promises");

const { getWebsite, getTemplatePath } = require("../config/websites");

const HEADER_ALIASES = {
  invoiceNumber: ["invoice number", "invoicenumber", "order number"],
  date: ["date msk", "date", "order date"],
  time: ["time", "order time"],
  amount: ["amount", "total amount"],
  currency: ["currency"],
  paymentMethod: ["card type", "payment method"],
  customerName: ["name", "customer name"],
  customerEmail: ["e mail", "email", "customer email"],
  address: ["billing address", "address"],
  country: ["country"],
  phone: ["phone", "customer phone"],
  items: ["product name", "products", "items"],
  shippingCost: ["shipping cost", "shippingcost"],
  trackingId: ["tracking id", "trackingid"],
  cardLast4: ["last 4 digits", "card last 4", "last four digits", "last4", "card last4", "card last four", "last 4", "last 4 digits of card"],
};

async function loadWebsiteFields(websiteId) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  const filePath = getTemplatePath(websiteId, website.fieldsFile);

  const source = await fs.readFile(filePath, "utf8");

  const config = JSON.parse(source);

  if (
    !Array.isArray(config.requiredFields) ||
    !Array.isArray(config.optionalFields)
  ) {
    throw new Error(`Invalid fields configuration for ${websiteId}.`);
  }

  const allFields = [...config.requiredFields, ...config.optionalFields];

  for (const field of allFields) {
    if (!field.key || !field.excelHeader) {
      throw new Error("Every website field needs a key and excelHeader.");
    }
  }

  return config;
}

function normalizeHeader(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function readCell(cell) {
  const value = cell.value;

  if (value == null) return "";

  if (value instanceof Date) return value;

  if (typeof value === "object") {
    if ("result" in value) return value.result ?? "";
    if ("richText" in value) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("text" in value) return value.text;
  }

  return value;
}

function getHeaderMap(worksheet, fieldsConfig) {
  const headers = new Map();

  worksheet.getRow(1).eachCell((cell, column) => {
    headers.set(normalizeHeader(readCell(cell)), column);
  });

  const mapping = {};

  const configuredFields = [
    ...fieldsConfig.requiredFields,
    ...fieldsConfig.optionalFields,
  ];

  // Include the normalized core fields as fallback.
  const fieldKeys = new Set([
    ...Object.keys(HEADER_ALIASES),
    ...configuredFields.map((field) => field.key),
  ]);

  for (const fieldKey of fieldKeys) {
    const configuration = configuredFields.find(
      (field) => field.key === fieldKey,
    );

    const aliases = [
      configuration?.excelHeader,
      ...(configuration?.aliases || []),
      fieldKey,
      ...(HEADER_ALIASES[fieldKey] || []),
    ].filter(Boolean);

    for (const alias of aliases) {
      const column = headers.get(normalizeHeader(alias));

      if (column) {
        mapping[fieldKey] = column;
        break;
      }
    }
  }

  return mapping;
}

function getField(row, mapping, name) {
  const column = mapping[name];

  if (!column) return "";

  return readCell(row.getCell(column));
}

function asText(value) {
  return String(value ?? "").trim();
}

function parseMoney(value) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const cleaned = String(value)
    .trim()
    .replace(/[,$€£\s]/g, "");

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
}

function moneyInCents(value) {
  return Math.round(value * 100);
}

function parseDateTime(value, separateTime, musicct = false) {
  let date = "";
  let time = "";

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    date = [
      (musicct ? value.getUTCFullYear() : value.getFullYear()),
      String((musicct ? value.getUTCMonth() : value.getMonth()) + 1).padStart(2, "0"),
      String((musicct ? value.getUTCDate() : value.getDate())).padStart(2, "0"),
    ].join("-");

    time = [
      String((musicct ? value.getUTCHours() : value.getHours())).padStart(2, "0"),
      String((musicct ? value.getUTCMinutes() : value.getMinutes())).padStart(2, "0"),
      String((musicct ? value.getUTCSeconds() : value.getSeconds())).padStart(2, "0"),
    ].join(":");
  } else {
    const text = asText(value);
    const match = text.match(
      /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/,
    );

    if (match) {
      date = match[1];
      time = match[2] || "";
    } else if (musicct) {
      const us = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
      if (us) {
        const [, month, day, year, hour, minute, second] = us;
        date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
        if (hour !== undefined && Number(hour) < 24 && Number(minute) < 60 && Number(second || 0) < 60) {
          time = `${hour.padStart(2, "0")}:${minute}:${second || "00"}`;
        }
      }
    }
  }

  if (separateTime !== "" && separateTime != null) {
    if (separateTime instanceof Date) {
      time = [
        String((musicct ? separateTime.getUTCHours() : separateTime.getHours())).padStart(2, "0"),
        String((musicct ? separateTime.getUTCMinutes() : separateTime.getMinutes())).padStart(2, "0"),
      ].join(":");
    } else {
      const suppliedTime = asText(separateTime);

      if (/^\d{2}:\d{2}(?::\d{2})?$/.test(suppliedTime)) {
        time = suppliedTime;
      }
    }
  }

  if (date) {
    const parsed = new Date(`${date}T00:00:00Z`);

    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    ) {
      date = "";
    }
  }

  return { date, time };
}

function addDays(date, days) {
  if (!date) return "";

  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);

  return value.toISOString().slice(0, 10);
}

function parseItems(itemsValue, amount, shippingCost) {
  const input = asText(itemsValue);
  const errors = [];

  if (!input) {
    return {
      items: [],
      errors: ["Product information is missing."],
    };
  }

  const entries = input.split("+").map((entry) => entry.trim());

  const hasMultipleProducts = entries.length > 1;
  const grouped = new Map();

  entries.forEach((entry, index) => {
    const position = index + 1;

    if (!entry) {
      errors.push(`Product ${position} is empty.`);
      return;
    }

    const separatorIndex = entry.lastIndexOf("=");

    let name = "";
    let unitPrice = null;

    if (separatorIndex !== -1) {
      // Product with an explicitly provided price.
      name = entry.slice(0, separatorIndex).trim();

      unitPrice = parseMoney(entry.slice(separatorIndex + 1).trim());
    } else {
      name = entry;

      if (hasMultipleProducts) {
        errors.push(
          `Product ${position} requires a price because multiple products are present.`,
        );
        return;
      }

      // Single product: derive price from transaction amount.
      // Only subtract shipping when it is explicitly provided.
      if (amount !== null && Number.isFinite(amount)) {
        unitPrice = Number(
          (amount - (shippingCost !== null ? shippingCost : 0)).toFixed(2),
        );
      }
    }

    if (!name) {
      errors.push(`Product ${position} has no product name.`);
      return;
    }

    if (unitPrice === null || !Number.isFinite(unitPrice) || unitPrice < 0) {
      errors.push(`Product ${position} has an invalid or missing price.`);
      return;
    }

    const priceCents = Math.round(unitPrice * 100);
    const key = `${name.toLowerCase()}\u0000${priceCents}`;

    if (!grouped.has(key)) {
      grouped.set(key, {
        name,
        quantity: 0,
        unitPrice: priceCents / 100,
        total: 0,
      });
    }

    const item = grouped.get(key);

    item.quantity += 1;
    item.total = (priceCents * item.quantity) / 100;
  });

  return {
    items: Array.from(grouped.values()),
    errors,
  };
}

function parseTransaction(row, mapping, seenNumbers, websiteId, fieldsConfig) {
  const musicct = websiteId === "musicct";
  const invoiceNumber = asText(getField(row, mapping, "invoiceNumber"));

  const customerName = asText(getField(row, mapping, "customerName"));
  const customerEmail = asText(getField(row, mapping, "customerEmail"));
  const address = asText(getField(row, mapping, "address"));
  const phone = asText(getField(row, mapping, "phone"));
  const currency = asText(getField(row, mapping, "currency")).toUpperCase();

  const amountValue = getField(row, mapping, "amount");
  const amount = parseMoney(amountValue);

  const shippingValue = getField(row, mapping, "shippingCost");
  const shippingCost = parseMoney(shippingValue);

  const { date, time } = parseDateTime(
    getField(row, mapping, "date"),
    getField(row, mapping, "time"),
    musicct,
  );

  const parsedItems = parseItems(
    getField(row, mapping, "items"),
    amount,
    shippingCost,
  );

  const errors = [...parsedItems.errors];
  const warnings = [];

  if (!invoiceNumber) errors.push("Invoice number is missing.");
  if (!date) errors.push("Valid transaction date is missing.");
  if (!customerName) errors.push("Customer name is missing.");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    errors.push("Customer email is missing or invalid.");
  }

  if (!address) errors.push("Billing address is missing.");
  if (!phone && !musicct) warnings.push("Phone number is missing.");

  if (!/^[A-Z]{3}$/.test(currency)) {
    errors.push("Currency must be a three-letter code, such as USD.");
  }

  if (amount === null || amount < 0) {
    errors.push("Valid transaction amount is required.");
  }

  if (invoiceNumber) {
    if (seenNumbers.has(invoiceNumber)) {
      errors.push("Duplicate invoice number in this worksheet.");
    }
    seenNumbers.add(invoiceNumber);
  }

  if (!time) warnings.push("Transaction time is missing.");

  if (shippingValue !== "" && (shippingCost === null || shippingCost < 0)) {
    errors.push("Shipping cost must be a valid non-negative number.");
  }

  if (!musicct && (!mapping.shippingCost || shippingValue === "")) {
    warnings.push("Shipping cost was not supplied.");
  }

  const trackingId = asText(getField(row, mapping, "trackingId"));

  if (!trackingId) {
    warnings.push("Tracking ID was not supplied.");
  }

  if (
    parsedItems.items.length > 0 &&
    amount !== null &&
    shippingCost !== null
  ) {
    const itemTotalCents = parsedItems.items.reduce(
      (sum, item) => sum + moneyInCents(item.total),
      0,
    );

    if (itemTotalCents + moneyInCents(shippingCost) !== moneyInCents(amount)) {
      errors.push(
        "Item totals plus shipping do not match the transaction amount.",
      );
    }
  }

  return {
    ...Object.fromEntries(
      [...fieldsConfig.requiredFields, ...fieldsConfig.optionalFields]
        .filter(({ key }) => !["__proto__", "constructor", "prototype", "paymentStatus", "orderStatus", "taxProvided"].includes(key))
        .map(({ key }) => [key, asText(getField(row, mapping, key))]),
    ),
    cardLast4: (() => {
      const value = asText(getField(row, mapping, "cardLast4"));
      return /^\d{1,4}$/.test(value) ? value.padStart(4, "0") : "";
    })(),
    verifiedPaymentStatus: /^paid$/i.test(asText(getField(row, mapping, "verifiedPaymentStatus"))) ? "Paid" : "",
    ...(musicct || mapping.taxAmount || [...fieldsConfig.requiredFields, ...fieldsConfig.optionalFields].some(({ key }) => key === "taxAmount") ? {
      taxAmount: parseMoney(getField(row, mapping, "taxAmount")),
      taxProvided: parseMoney(getField(row, mapping, "taxAmount")) !== null,
    } : {}),
    rowNumber: row.number,
    invoiceNumber,
    orderNumber: invoiceNumber,
    date,
    time,
    estimatedDelivery: addDays(date, 3),
    customerName,
    customerEmail,
    address,
    country: asText(getField(row, mapping, "country")),
    phone,
    paymentMethod: asText(getField(row, mapping, "paymentMethod")),
    paymentStatus: "Completed",
    orderStatus: "Completed",
    currency,
    amount,
    shippingCost,
    shippingProvided: shippingValue !== "",
    trackingId,
    items: parsedItems.items,
    status: errors.length > 0 ? "invalid" : "valid",
    errors,
    warnings,
  };
}

async function readWorkbook(buffer, sheetName, websiteId = "lumzair") {
  const fieldsConfig = await loadWebsiteFields(websiteId);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheets = workbook.worksheets
    .filter((sheet) => sheet.rowCount > 0)
    .map((sheet) => ({
      name: sheet.name,
      rowCount: Math.max(0, sheet.actualRowCount - 1),
    }));

  if (sheets.length === 0) {
    throw new Error("The Excel workbook has no populated worksheets.");
  }

  const selectedSheetName = sheetName || sheets[0].name;
  const worksheet = workbook.getWorksheet(selectedSheetName);

  if (!worksheet) {
    throw new Error("The selected worksheet does not exist.");
  }

  const mapping = getHeaderMap(worksheet, fieldsConfig);

  const requiredHeaders = [
    ...new Set([
      "invoiceNumber",
      "date",
      "amount",
      "currency",
      "customerName",
      "customerEmail",
      "address",
      "items",
      ...fieldsConfig.requiredFields.map((field) => field.key),
    ]),
  ];

  const missingHeaders = requiredHeaders.filter((field) => !mapping[field]);

  if (missingHeaders.length > 0) {
    throw new Error(
      `Missing required Excel columns: ${missingHeaders.join(", ")}`,
    );
  }

  const transactions = [];
  const seenNumbers = new Set();

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1 || !row.hasValues) return;

    transactions.push(parseTransaction(row, mapping, seenNumbers, websiteId, fieldsConfig));
  });

  return {
    sheets,
    selectedSheet: selectedSheetName,
    summary: {
      total: transactions.length,
      valid: transactions.filter((tx) => tx.status === "valid").length,
      invalid: transactions.filter((tx) => tx.status === "invalid").length,
      warnings: transactions.reduce(
        (count, tx) => count + tx.warnings.length,
        0,
      ),
    },
    transactions,
  };
}

module.exports = { readWorkbook };
