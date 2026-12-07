function assessTransaction(transaction) {
  const errors = [...(transaction?.errors || [])];
  const warnings = [...(transaction?.warnings || [])];

  function addError(message) {
    if (!errors.includes(message)) {
      errors.push(message);
    }
  }

  if (!transaction?.invoiceNumber) {
    addError("Invoice number is required.");
  }

  if (!transaction?.customerName) {
    addError("Customer name is required.");
  }

  if (
    !transaction?.customerEmail ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(transaction.customerEmail)
  ) {
    addError("A valid customer email is required.");
  }

  if (!Array.isArray(transaction?.items) || transaction.items.length === 0) {
    addError("At least one product is required.");
  }

  const shippingKnown =
    transaction?.shippingProvided === true &&
    typeof transaction.shippingCost === "number" &&
    Number.isFinite(transaction.shippingCost) &&
    transaction.shippingCost >= 0;

  if (transaction?.shippingProvided === true && !shippingKnown) {
    addError("Shipping cost is invalid.");
  }

  if (
    typeof transaction?.amount !== "number" ||
    !Number.isFinite(transaction.amount) ||
    transaction.amount < 0
  ) {
    addError("Transaction amount is invalid.");
  }

  const items = transaction?.items || [];

  let subtotalCents = 0;

  for (const item of items) {
    if (
      !item.name ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      typeof item.unitPrice !== "number" ||
      !Number.isFinite(item.unitPrice) ||
      item.unitPrice < 0
    ) {
      addError("A product has invalid details.");
      continue;
    }

    subtotalCents += Math.round(item.unitPrice * 100) * item.quantity;
  }

  if (
    shippingKnown &&
    typeof transaction.amount === "number" &&
    Number.isFinite(transaction.amount)
  ) {
    const expectedCents =
      subtotalCents + Math.round(transaction.shippingCost * 100);

    const amountCents = Math.round(transaction.amount * 100);

    if (expectedCents !== amountCents) {
      addError(
        "Product subtotal plus shipping does not match the transaction amount.",
      );
    }
  }

  if (!shippingKnown) {
    const warning = "Shipping is unconfirmed. Invoice will be a draft.";

    if (!warnings.includes(warning)) {
      warnings.push(warning);
    }
  }

  const generationStatus =
    errors.length > 0 ? "blocked" : shippingKnown ? "ready" : "draft";

  return {
    ...transaction,
    status: errors.length > 0 ? "invalid" : "valid",
    generationStatus,
    errors,
    warnings,
  };
}

module.exports = {
  assessTransaction,
};
