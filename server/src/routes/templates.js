const express = require("express");

const { getWebsite } = require("../config/websites");
const { renderWebsiteTemplate } = require("../services/templateEngine");

const router = express.Router();

const sampleTransaction = {
  status: "valid",
  invoiceNumber: "SAMPLE",
  date: "2026-10-19",
  time: "10:30:00",

  customerName: "Sample Customer",
  customerEmail: "customer@example.com",
  address: "Sample Address, Sample City",
  country: "Sample Country",
  phone: "+000000000",

  paymentMethod: "Credit Card",
  currency: "USD",
  amount: 25,

  shippingCost: 0,
  shippingProvided: true,

  trackingId: "",
  estimatedDelivery: "2026-10-22",

  transactionId: "123456789",

  items: [
    {
      name: "Basic Speed Optimization",
      quantity: 1,
      unitPrice: 25,
      total: 25,
    },
  ],
};

function validateWebsiteAndType(req, res) {
  const { website, type } = req.params;

  const websiteConfig = getWebsite(website);

  if (!websiteConfig) {
    res.status(404).json({
      success: false,
      message: `Website not found: ${website}`,
    });

    return false;
  }

  if (!["invoice", "email"].includes(type)) {
    res.status(400).json({
      success: false,
      message: `Unsupported template type: ${type}`,
    });

    return false;
  }

  return true;
}

/**
 * Dynamic previews using a selected Excel transaction.
 *
 * POST /api/templates/:website/:type/preview
 */
router.post("/:website/:type/preview", async (req, res) => {
  try {
    if (!validateWebsiteAndType(req, res)) {
      return;
    }

    const { website, type } = req.params;
    const transaction = req.body?.transaction;

    if (!transaction || transaction.status !== "valid") {
      return res.status(400).json({
        success: false,
        message: "Select a valid transaction.",
      });
    }

    const html = await renderWebsiteTemplate(website, type, transaction);

    res.setHeader("Cache-Control", "no-store");

    return res.type("html").send(html);
  } catch (error) {
    console.error("Dynamic template preview error:", error);

    return res.status(400).json({
      success: false,
      message: error.message || "Unable to render template.",
    });
  }
});

/**
 * Sample previews when no Excel transaction is selected.
 *
 * GET /api/templates/:website/:type
 */
router.get("/:website/:type", async (req, res) => {
  try {
    if (!validateWebsiteAndType(req, res)) {
      return;
    }

    const { website, type } = req.params;

    const html = await renderWebsiteTemplate(website, type, sampleTransaction);

    res.setHeader("Cache-Control", "no-store");

    return res.type("html").send(html);
  } catch (error) {
    console.error("Sample template preview error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to render template preview.",
    });
  }
});

module.exports = router;
