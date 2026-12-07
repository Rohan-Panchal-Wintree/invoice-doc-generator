const express = require("express");
const cors = require("cors");
const path = require("path");

const templateRoutes = require("./routes/templates");
const transactionRoutes = require("./routes/transactions");
const invoiceRoutes = require("./routes/invoices");
const websiteFieldsRoutes = require("./routes/websiteFields");
const batchRoutes = require("./routes/batch");
const emailRoutes = require("./routes/emails");
const { listWebsites } = require("./config/websites");

const app = express();

const PORT = process.env.PORT || 5000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";

const HOST = IS_PRODUCTION ? "0.0.0.0" : "127.0.0.1";

// ==========================================
// Middleware
// ==========================================

app.use(cors());
app.use(express.json());

// ==========================================
// Website template assets
// ==========================================

app.use(
  "/template-assets",
  express.static(path.resolve(__dirname, "../templates")),
);

// ==========================================
// Health check
// ==========================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Document Generator API is running",
  });
});

// ==========================================
// Website configuration
// ==========================================

app.get("/api/websites", (req, res) => {
  res.json({
    success: true,
    websites: listWebsites(),
  });
});

// ==========================================
// Application API routes
// ==========================================

app.use("/api/templates", templateRoutes);

app.use("/api/transactions", transactionRoutes);

app.use("/api/invoices", invoiceRoutes);

app.use("/api/website-fields", websiteFieldsRoutes);

app.use("/api/batch", batchRoutes);

app.use("/api/emails", emailRoutes);

// ==========================================
// Production frontend
// ==========================================

if (IS_PRODUCTION) {
  const clientDistPath = path.resolve(__dirname, "../../client/dist");

  // Serve the compiled React application.
  app.use(express.static(clientDistPath));

  // React frontend fallback.
  // Compatible with Express 5.
  app.get("/{*splat}", (req, res, next) => {
    if (
      req.path === "/api" ||
      req.path.startsWith("/api/") ||
      req.path === "/template-assets" ||
      req.path.startsWith("/template-assets/")
    ) {
      return next();
    }

    return res.sendFile(path.join(clientDistPath, "index.html"));
  });
}

// ==========================================
// Start server
// ==========================================

app.listen(PORT, HOST, () => {
  console.log("==========================================");
  console.log("Document Generator is running");
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  console.log(`Host: ${HOST}`);
  console.log(`Port: ${PORT}`);
  console.log(`Server URL: http://${HOST}:${PORT}`);
  console.log("==========================================");
});
