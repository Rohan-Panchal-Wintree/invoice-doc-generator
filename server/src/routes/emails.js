const express = require("express");

const { getWebsite } = require("../config/websites");

const { renderWebsiteTemplate } = require("../services/templateEngine");

const {
  generateInvoicePDF,
  createBrowser,
} = require("../services/pdfGenerator");

const { generateEmailScreenshot } = require("../services/screenshotGenerator");

const { assessTransaction } = require("../services/transactionValidator");

const {
  getInvoiceFilename,
  getDocumentFilename,
} = require("../services/documentNames");

const router = express.Router();

// Prepare the email and its real PDF attachment metadata.
async function prepareEmail(websiteId, transaction, browser) {
  const assessed = assessTransaction(transaction);

  if (assessed.status !== "valid" || assessed.generationStatus === "blocked") {
    throw new Error(assessed.errors?.join("; ") || "Transaction is invalid.");
  }

  // Generate the PDF first.
  const pdf = await generateInvoicePDF(assessed, browser, websiteId);

  // Use the same filename convention as invoice exports.
  const pdfFilename = getInvoiceFilename(websiteId, assessed, pdf.isDraft);

  // Render the selected website's email HTML.
  const html = await renderWebsiteTemplate(websiteId, "email", assessed, {
    pdfFileName: pdfFilename,
    pdfSizeBytes: pdf.buffer.length,
    isDraft: pdf.isDraft,
  });

  return {
    transaction: assessed,
    html,
    pdf,
    pdfFilename,
  };
}

router.post("/:website/:format", async (req, res) => {
  const { website: websiteId, format } = req.params;

  // Only registered websites are supported.
  const website = getWebsite(websiteId);

  if (!website) {
    return res.status(404).json({
      success: false,
      message: "Website not supported.",
    });
  }

  if (!["html", "screenshot"].includes(format)) {
    return res.status(400).json({
      success: false,
      message: "Unsupported export format.",
    });
  }

  const transaction = req.body?.transaction;

  if (!transaction) {
    return res.status(400).json({
      success: false,
      message: "Transaction is required.",
    });
  }

  let browser;

  try {
    // Reuse the same browser for PDF and screenshot.
    browser = await createBrowser();

    const prepared = await prepareEmail(websiteId, transaction, browser);

    const extension = format === "html" ? "html" : "png";

    const filename = getDocumentFilename(
      websiteId,
      prepared.transaction,
      prepared.pdf.isDraft,
      extension,
    );

    res.setHeader("Cache-Control", "no-store");

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    // Download the rendered HTML.
    if (format === "html") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");

      return res.send(prepared.html);
    }

    // Download a PNG screenshot of the email.
    const png = await generateEmailScreenshot(prepared.html, browser);

    res.setHeader("Content-Type", "image/png");

    return res.send(png);
  } catch (error) {
    console.error("Email export error:", error.message);

    return res.status(422).json({
      success: false,
      message: error.message || "Unable to generate email document.",
    });
  } finally {
    if (browser) {
      await browser.close().catch((error) => {
        console.error("Browser close error:", error.message);
      });
    }
  }
});

module.exports = router;
