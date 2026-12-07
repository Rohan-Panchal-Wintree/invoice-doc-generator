const express = require("express");
const multer = require("multer");
const archiver = require("archiver");
const path = require("path");

const { getWebsite } = require("../config/websites");

const { readWorkbook } = require("../services/excelReader");

const {
  createBrowser,
  generateInvoicePDF,
} = require("../services/pdfGenerator");

const { getInvoiceFilename } = require("../services/documentNames");

const { renderWebsiteTemplate } = require("../services/templateEngine");

const { generateEmailScreenshot } = require("../services/screenshotGenerator");

const { getDocumentFilename } = require("../services/documentNames");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter(req, file, callback) {
    if (!file.originalname.toLowerCase().endsWith(".xlsx")) {
      return callback(new Error("Only .xlsx files are supported."));
    }

    callback(null, true);
  },
});

// Validate the selected website.
function resolveWebsite(websiteId) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error("Unsupported website.");
  }

  return website;
}

// Generate the invoice PDF ZIP.
router.post("/invoices", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload your Excel file.",
      });
    }

    const websiteId = req.body.website;

    const website = resolveWebsite(websiteId);

    const workbook = await readWorkbook(
      req.file.buffer,
      req.body.sheetName || undefined,
      websiteId,
    );

    const transactions = workbook.transactions;

    if (transactions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No transactions found.",
      });
    }

    if (transactions.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Maximum 100 transactions per batch.",
      });
    }

    const validTransactions = transactions.filter(
      (transaction) => transaction.status === "valid",
    );

    if (validTransactions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid transactions found.",
      });
    }

    const generated = [];
    const errors = [];

    // One Chromium instance for the full batch.
    const browser = await createBrowser();

    try {
      for (const transaction of validTransactions) {
        try {
          const pdf = await generateInvoicePDF(transaction, browser, websiteId);

          const filename = getInvoiceFilename(
            websiteId,
            transaction,
            pdf.isDraft,
          );

          generated.push({
            rowNumber: transaction.rowNumber,

            invoiceNumber: transaction.invoiceNumber,

            filename,

            buffer: pdf.buffer,

            isDraft: pdf.isDraft,
          });
        } catch (error) {
          errors.push({
            rowNumber: transaction.rowNumber,

            invoiceNumber: transaction.invoiceNumber,

            error: error.message,
          });
        }
      }
    } finally {
      await browser.close();
    }

    // Report invalid rows from the Excel workbook.
    for (const transaction of transactions) {
      if (transaction.status === "invalid") {
        errors.push({
          rowNumber: transaction.rowNumber,

          invoiceNumber: transaction.invoiceNumber,

          error: transaction.errors?.join("; ") || "Invalid transaction.",
        });
      }
    }

    if (generated.length === 0) {
      return res.status(422).json({
        success: false,
        message: "No PDFs could be generated.",
        errors,
      });
    }

    const report = {
      website: website.id,
      worksheet: workbook.selectedSheet,

      totalTransactions: transactions.length,

      generatedInvoices: generated.length,

      draftInvoices: generated.filter((item) => item.isDraft).length,

      failedTransactions: errors.length,

      errors,
    };

    const archive = archiver("zip", {
      zlib: {
        level: 6,
      },
    });

    archive.on("error", (error) => {
      console.error("ZIP generation error:", error);

      res.destroy(error);
    });

    // Use the registered website's filename prefix.
    const safePrefix = String(website.invoicePrefix || website.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );

    res.setHeader("Content-Type", "application/zip");

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safePrefix}-invoices.zip"`,
    );

    archive.pipe(res);

    // Add every successfully generated PDF.
    for (const item of generated) {
      const directory = item.isDraft ? "draft-invoices" : "invoices";

      archive.append(item.buffer, {
        name: path.posix.join(directory, item.filename),
      });
    }

    // Preserve the generation report.
    archive.append(JSON.stringify(report, null, 2), {
      name: "generation-report.json",
    });

    await archive.finalize();
  } catch (error) {
    console.error("Batch generation error:", error);

    if (!res.headersSent) {
      return res.status(400).json({
        success: false,
        message: error.message || "Batch generation failed.",
      });
    }

    res.destroy(error);
  }
});

router.post("/documents", upload.single("file"), async (req, res) => {
  let browser = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload your Excel file.",
      });
    }

    const websiteId = req.body?.website;
    const website = getWebsite(websiteId);

    if (!website) {
      return res.status(400).json({
        success: false,
        message: "Unsupported website.",
      });
    }

    // Use the existing Excel reader.
    const workbook = await readWorkbook(
      req.file.buffer,
      req.body.sheetName || undefined,
      websiteId,
    );

    const transactions = workbook.transactions;

    if (transactions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No transactions found.",
      });
    }

    if (transactions.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Maximum 100 transactions per batch.",
      });
    }

    const validTransactions = transactions.filter(
      (transaction) => transaction.status === "valid",
    );

    const errors = [];
    const generated = [];

    // Report invalid Excel rows too.
    for (const transaction of transactions) {
      if (transaction.status !== "valid") {
        errors.push({
          rowNumber: transaction.rowNumber,
          invoiceNumber: transaction.invoiceNumber,
          error: transaction.errors?.join("; ") || "Invalid transaction.",
        });
      }
    }

    if (validTransactions.length === 0) {
      return res.status(422).json({
        success: false,
        message: "No valid transactions found.",
        errors,
      });
    }

    // Prevent duplicate filenames inside the ZIP.
    const usedInvoiceNames = new Set();

    // Reuse one Chromium browser across the batch.
    browser = await createBrowser();

    for (const transaction of validTransactions) {
      try {
        // First: generate the actual invoice PDF.
        const pdf = await generateInvoicePDF(transaction, browser, websiteId);

        const pdfFilename = getInvoiceFilename(
          websiteId,
          transaction,
          pdf.isDraft,
        );

        if (usedInvoiceNames.has(pdfFilename)) {
          throw new Error(`Duplicate invoice filename: ${pdfFilename}`);
        }

        const htmlFilename = getDocumentFilename(
          websiteId,
          transaction,
          pdf.isDraft,
          "html",
        );

        const pngFilename = getDocumentFilename(
          websiteId,
          transaction,
          pdf.isDraft,
          "png",
        );

        const invoiceDirectory = pdf.isDraft ? "draft-invoices" : "invoices";

        const pdfArchivePath = path.posix.join(invoiceDirectory, pdfFilename);

        // Email files live in /emails.
        // Their PDF link must point one level up.
        const pdfRelativePath = `../${pdfArchivePath}`;

        // Second: render the email using real
        // PDF attachment metadata.
        const html = await renderWebsiteTemplate(
          websiteId,
          "email",
          transaction,
          {
            pdfFileName: pdfFilename,
            pdfSizeBytes: pdf.buffer.length,
            pdfRelativePath,
            isDraft: pdf.isDraft,
          },
        );

        // Third: capture the rendered Roundcube
        // email (or future website email) as PNG.
        const png = await generateEmailScreenshot(html, browser);

        // Store the transaction only after all
        // three outputs have been generated.
        generated.push({
          rowNumber: transaction.rowNumber,
          invoiceNumber: transaction.invoiceNumber,
          isDraft: pdf.isDraft,

          pdf: {
            filename: pdfFilename,
            path: pdfArchivePath,
            buffer: pdf.buffer,
          },

          email: {
            filename: htmlFilename,
            path: path.posix.join("emails", htmlFilename),
            buffer: Buffer.from(html, "utf8"),
          },

          screenshot: {
            filename: pngFilename,
            path: path.posix.join("screenshots", pngFilename),
            buffer: png,
          },
        });

        usedInvoiceNames.add(pdfFilename);
      } catch (error) {
        errors.push({
          rowNumber: transaction.rowNumber,
          invoiceNumber: transaction.invoiceNumber,
          error: error.message,
        });
      }
    }

    // Finish using Chromium before creating ZIP.
    await browser.close();
    browser = null;

    if (generated.length === 0) {
      return res.status(422).json({
        success: false,
        message: "No documents could be generated.",
        errors,
      });
    }

    const report = {
      website: websiteId,
      worksheet: workbook.selectedSheet,

      totalTransactions: transactions.length,
      successfulTransactions: generated.length,
      failedTransactions: errors.length,

      generatedInvoices: generated.length,
      generatedEmails: generated.length,
      generatedScreenshots: generated.length,

      draftInvoices: generated.filter((item) => item.isDraft).length,

      errors,
    };

    const archive = archiver("zip", {
      zlib: { level: 6 },
    });

    archive.on("error", (error) => {
      console.error("Complete ZIP generation error:", error);

      res.destroy(error);
    });

    const safePrefix = String(website.invoicePrefix || website.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );

    res.setHeader("Content-Type", "application/zip");

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safePrefix}-documents.zip"`,
    );

    res.setHeader("Cache-Control", "no-store");

    archive.pipe(res);

    // Add every complete document set.
    for (const item of generated) {
      archive.append(item.pdf.buffer, {
        name: item.pdf.path,
      });

      archive.append(item.email.buffer, {
        name: item.email.path,
      });

      archive.append(item.screenshot.buffer, {
        name: item.screenshot.path,
      });
    }

    // Include processing results and failures.
    archive.append(JSON.stringify(report, null, 2), {
      name: "generation-report.json",
    });

    await archive.finalize();
  } catch (error) {
    console.error("Complete batch generation error:", error);

    if (!res.headersSent) {
      return res.status(400).json({
        success: false,
        message: error.message || "Complete document generation failed.",
      });
    }

    res.destroy(error);
  } finally {
    if (browser) {
      await browser.close().catch((error) => {
        console.error("Browser cleanup error:", error.message);
      });
    }
  }
});

const { registerBatchJobs } = require("../services/batchJobs");

registerBatchJobs(router, upload);

module.exports = router;
