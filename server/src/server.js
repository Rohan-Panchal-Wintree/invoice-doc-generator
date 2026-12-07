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

app.use(cors());
app.use(express.json());

app.use(
  "/template-assets",
  express.static(path.resolve(__dirname, "../templates")),
);

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Document Generator API is running",
  });
});

app.get("/api/websites", (req, res) => {
  res.json({
    success: true,
    websites: listWebsites(),
  });
});

app.use("/api/templates", templateRoutes);

app.use("/api/transactions", transactionRoutes);

app.use("/api/invoices", invoiceRoutes);

app.use("/api/website-fields", websiteFieldsRoutes);

app.use("/api/batch", batchRoutes);

app.use("/api/emails", emailRoutes);

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
