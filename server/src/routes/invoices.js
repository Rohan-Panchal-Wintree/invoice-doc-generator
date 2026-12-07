const express = require("express");

const { generateInvoicePDF } = require("../services/pdfGenerator");

const { getWebsite } = require("../config/websites");

const { getInvoiceFilename } = require("../services/documentNames");

const router = express.Router();

router.post("/pdf", async (req, res) => {
  try {
    const transaction = req.body?.transaction;

    // Existing requests still use Lumzair.
    const websiteId = req.body?.website || "lumzair";

    const website = getWebsite(websiteId);

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website not supported.",
      });
    }

    if (!transaction) {
      return res.status(400).json({
        success: false,
        message: "Transaction is required.",
      });
    }

    const result = await generateInvoicePDF(transaction, null, websiteId);

    // const originalNumber = String(transaction.invoiceNumber).trim();

    // const displayNumber = /^INV-\d{4}-/i.test(originalNumber)
    //   ? originalNumber
    //   : `INV-${transaction.date.slice(0, 4)}-${originalNumber}`;

    // const safeNumber = displayNumber.replace(/[^a-zA-Z0-9_-]/g, "_");

    // const safePrefix = String(website.invoicePrefix).replace(
    //   /[^a-zA-Z0-9_-]/g,
    //   "_",
    // );

    // const filename = result.isDraft
    //   ? `${safePrefix}-${safeNumber}-DRAFT.pdf`
    //   : `${safePrefix}-${safeNumber}.pdf`;

    const filename = getInvoiceFilename(websiteId, transaction, result.isDraft);

    res.setHeader("Content-Type", "application/pdf");

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    res.setHeader("X-Invoice-Draft", String(result.isDraft));

    return res.send(result.buffer);
  } catch (error) {
    console.error("PDF generation error:", error.message);

    return res.status(400).json({
      success: false,
      message: error.message || "Unable to generate PDF.",
    });
  }
});

module.exports = router;
