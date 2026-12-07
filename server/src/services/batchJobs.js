const { randomUUID } = require("crypto");
const { PassThrough } = require("stream");
const archiver = require("archiver");
const path = require("path");

const { getWebsite } = require("../config/websites");
const { readWorkbook } = require("./excelReader");

const { createBrowser, generateInvoicePDF } = require("./pdfGenerator");

const { getInvoiceFilename, getDocumentFilename } = require("./documentNames");

const { renderWebsiteTemplate } = require("./templateEngine");

const { generateEmailScreenshot } = require("./screenshotGenerator");

// Temporary in-memory generation jobs.
const jobs = new Map();

const JOB_TTL_MS = 5 * 60 * 1000;
const MAX_ZIP_BYTES = 150 * 1024 * 1024;

// Allow only one active generation job.
let activeJob = null;

// Remove expired jobs periodically.
const cleanupTimer = setInterval(purgeExpiredJobs, 60 * 1000);

cleanupTimer.unref();

function purgeExpiredJobs() {
  const now = Date.now();

  for (const [id, job] of jobs) {
    if (job.status !== "running" && now - job.finishedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}

// Return only the progress information
// required by the frontend.
function publicJob(job) {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    stage: job.stage,
    processed: job.processed,
    total: job.total,
    succeeded: job.succeeded,
    failed: job.failed,
    message: job.message,
    errors: job.errors,
  };
}

// Create the ZIP in memory and enforce a
// maximum generated archive size.
function createZip(files) {
  return new Promise((resolve, reject) => {
    const archive = archiver("zip", {
      zlib: { level: 6 },
    });

    const output = new PassThrough();

    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    function fail(error) {
      if (settled) return;

      settled = true;
      archive.abort();
      output.destroy();

      reject(error);
    }

    output.on("data", (chunk) => {
      totalBytes += chunk.length;

      if (totalBytes > MAX_ZIP_BYTES) {
        fail(new Error("Generated ZIP exceeds the 150 MB limit."));
        return;
      }

      chunks.push(chunk);
    });

    output.on("end", () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });

    output.on("error", fail);
    archive.on("error", fail);

    archive.pipe(output);

    for (const file of files) {
      archive.append(file.buffer, {
        name: file.name,
      });
    }

    archive.finalize().catch(fail);
  });
}

// Generate invoices, emails and screenshots
// while updating job progress.
async function runJob(job, inputBuffer, sheetName, websiteId) {
  let browser;

  const files = [];
  const errors = [];

  try {
    const website = getWebsite(websiteId);

    if (!website) {
      throw new Error("Unsupported website.");
    }

    job.stage = "Reading workbook";

    const workbook = await readWorkbook(
      inputBuffer,
      sheetName || undefined,
      websiteId,
    );

    const transactions = workbook.transactions;

    if (!transactions.length) {
      throw new Error("No transactions found.");
    }

    if (transactions.length > 100) {
      throw new Error("Maximum 100 transactions per batch.");
    }

    const validTransactions = transactions.filter(
      (tx) => tx.status === "valid",
    );

    job.total = validTransactions.length;

    // Record invalid Excel rows.
    for (const tx of transactions) {
      if (tx.status !== "valid") {
        errors.push({
          rowNumber: tx.rowNumber,
          invoiceNumber: tx.invoiceNumber,
          error: tx.errors?.join("; ") || "Invalid transaction.",
        });
      }
    }

    if (!validTransactions.length) {
      throw new Error("No valid transactions found.");
    }

    const usedNames = new Set();

    job.stage = "Starting PDF renderer";
    browser = await createBrowser();

    for (const tx of validTransactions) {
      let stage = "invoice PDF";

      try {
        job.stage =
          `Generating invoice ${job.processed + 1} ` + `of ${job.total}`;

        const pdf = await generateInvoicePDF(tx, browser, websiteId);

        stage = "document names";

        const pdfName = getInvoiceFilename(websiteId, tx, pdf.isDraft);

        if (usedNames.has(pdfName)) {
          throw new Error(`Duplicate invoice filename: ${pdfName}`);
        }

        const pdfPath = path.posix.join(
          pdf.isDraft ? "draft-invoices" : "invoices",
          pdfName,
        );

        // Store the invoice for this transaction.
        const transactionFiles = [
          {
            name: pdfPath,
            buffer: pdf.buffer,
          },
        ];

        // Complete ZIP also generates email HTML
        // and a PNG screenshot.
        if (job.type === "documents") {
          const htmlName = getDocumentFilename(
            websiteId,
            tx,
            pdf.isDraft,
            "html",
          );

          const pngName = getDocumentFilename(
            websiteId,
            tx,
            pdf.isDraft,
            "png",
          );

          stage = "email HTML";

          job.stage =
            `Rendering email ${job.processed + 1} ` + `of ${job.total}`;

          const html = await renderWebsiteTemplate(websiteId, "email", tx, {
            pdfFileName: pdfName,
            pdfSizeBytes: pdf.buffer.length,
            pdfRelativePath: `../${pdfPath}`,
            isDraft: pdf.isDraft,
          });

          stage = "email screenshot";

          job.stage =
            `Capturing email ${job.processed + 1} ` + `of ${job.total}`;

          const png = await generateEmailScreenshot(html, browser);

          transactionFiles.push(
            {
              name: path.posix.join("emails", htmlName),
              buffer: Buffer.from(html, "utf8"),
            },
            {
              name: path.posix.join("screenshots", pngName),
              buffer: png,
            },
          );
        }

        // Only accept a complete transaction
        // after all required files are generated.
        files.push(...transactionFiles);

        usedNames.add(pdfName);
        job.succeeded += 1;
      } catch (error) {
        errors.push({
          rowNumber: tx.rowNumber,
          invoiceNumber: tx.invoiceNumber,
          stage,
          error: error.message,
        });

        job.failed += 1;

        console.error(
          `Batch job ${job.id}, ` + `row ${tx.rowNumber}, ${stage}:`,
          error,
        );
      } finally {
        job.processed += 1;
      }
    }

    await browser.close();
    browser = null;

    job.errors = errors;

    if (!job.succeeded) {
      throw new Error(
        job.type === "documents"
          ? "No documents could be generated."
          : "No PDFs could be generated.",
      );
    }

    // All valid transactions are processed.
    // Now create the final ZIP.
    job.stage = "Creating ZIP";

    const report = {
      website: websiteId,
      worksheet: workbook.selectedSheet,

      totalTransactions: transactions.length,
      successfulTransactions: job.succeeded,
      failedTransactions: errors.length,

      generatedInvoices: job.succeeded,

      ...(job.type === "documents"
        ? {
            generatedEmails: job.succeeded,
            generatedScreenshots: job.succeeded,
          }
        : {}),

      errors,
    };

    files.push({
      name: "generation-report.json",
      buffer: Buffer.from(JSON.stringify(report, null, 2)),
    });

    job.buffer = await createZip(files);

    const prefix = String(website.invoicePrefix || website.id).replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );

    job.filename = `${prefix}-${job.type}.zip`;

    job.status = "completed";
    job.stage = "Ready to download";

    job.message =
      `${job.succeeded} transaction(s) ` + "generated successfully.";
  } catch (error) {
    job.status = "failed";
    job.stage = "Failed";
    job.errors = errors;

    job.message = error.message || "Batch generation failed.";

    console.error(`Batch job ${job.id} failed:`, error);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }

    job.finishedAt = Date.now();
    activeJob = null;
  }
}

// Register progress-job endpoints on the
// existing /api/batch router.
function registerBatchJobs(router, upload) {
  // Start generation.
  router.post("/jobs/:type", upload.single("file"), (req, res) => {
    purgeExpiredJobs();

    const type = req.params.type;

    if (!["invoices", "documents"].includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported batch type.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload your Excel file.",
      });
    }

    const websiteId = req.body.website;

    if (!getWebsite(websiteId)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported website.",
      });
    }

    if (activeJob) {
      return res.status(429).json({
        success: false,
        message: "Another batch is running. " + "Try again after it finishes.",
      });
    }

    const job = {
      id: randomUUID(),
      type,
      status: "running",
      stage: "Queued",

      processed: 0,
      total: 0,
      succeeded: 0,
      failed: 0,

      errors: [],
      message: "",

      buffer: null,
      filename: "",
      finishedAt: 0,
    };

    jobs.set(job.id, job);
    activeJob = job.id;

    const buffer = req.file.buffer;
    const sheetName = req.body.sheetName;

    res.status(202).json({
      success: true,
      job: publicJob(job),
    });

    // Start processing after responding.
    setImmediate(() => {
      runJob(job, buffer, sheetName, websiteId).catch((error) => {
        console.error("Unexpected batch job failure:", error);

        job.status = "failed";
        job.message = "Unexpected generation failure.";
        job.finishedAt = Date.now();

        activeJob = null;
      });
    });
  });

  // Get actual generation progress.
  router.get("/jobs/:id", (req, res) => {
    purgeExpiredJobs();

    const job = jobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found or expired.",
      });
    }

    res.setHeader("Cache-Control", "no-store");

    return res.json({
      success: true,
      job: publicJob(job),
    });
  });

  // Download generated ZIP.
  router.get("/jobs/:id/download", (req, res) => {
    purgeExpiredJobs();

    const job = jobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found or expired.",
      });
    }

    if (job.status !== "completed" || !job.buffer) {
      return res.status(409).json({
        success: false,
        message: "ZIP is not ready.",
      });
    }

    res.setHeader("Cache-Control", "no-store");

    res.setHeader("Content-Type", "application/zip");

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${job.filename}"`,
    );

    return res.send(job.buffer);
  });
}

module.exports = {
  registerBatchJobs,
};
