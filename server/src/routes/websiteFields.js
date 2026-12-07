const express = require("express");
const fs = require("fs/promises");
// const path = require("path");

const { getWebsite, getTemplatePath } = require("../config/websites");

const router = express.Router();

// const templatesDirectory = path.resolve(__dirname, "../../templates");

router.get("/:website/excel-template", async (req, res) => {
  try {
    const websiteId = req.params.website;
    const website = getWebsite(websiteId);

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website not found.",
      });
    }

    const ExcelJS = require("exceljs");

    const configPath = getTemplatePath(websiteId, website.fieldsFile);

    const config = JSON.parse(await fs.readFile(configPath, "utf8"));

    const allFields = [...config.requiredFields, ...config.optionalFields];

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Document Generator";

    // Sheet 1: Transactions
    const sheet = workbook.addWorksheet("Transactions");

    sheet.columns = allFields.map((field) => ({
      header: field.excelHeader || field.key,
      key: field.key,
      width: ["address", "items"].includes(field.key) ? 36 : 22,
    }));

    sheet.views = [
      {
        state: "frozen",
        ySplit: 1,
      },
    ];

    sheet.autoFilter = {
      from: {
        row: 1,
        column: 1,
      },
      to: {
        row: 1,
        column: allFields.length,
      },
    };

    const headerRow = sheet.getRow(1);

    headerRow.height = 32;

    headerRow.eachCell((cell, columnNumber) => {
      const field = allFields[columnNumber - 1];
      const required = columnNumber <= config.requiredFields.length;

      cell.font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: required ? "FF1D4ED8" : "FF64748B",
        },
      };

      cell.alignment = {
        vertical: "middle",
        wrapText: true,
      };

      cell.note = `${field.label} (${required ? "Required" : "Additional"})`;
    });

    // Leave transaction rows empty; no invented sample orders.
    for (let rowNumber = 2; rowNumber <= 21; rowNumber++) {
      const row = sheet.getRow(rowNumber);
      row.height = 23;

      for (let column = 1; column <= allFields.length; column++) {
        row.getCell(column).font = {
          color: { argb: "FF2563EB" },
        };
      }

      // Prevent Excel from displaying numbers as currency
      // without considering the row's currency column.

      const columnFormats = {
        invoiceNumber: "@",
        phone: "@",
        trackingId: "@",
        date: "yyyy-mm-dd hh:mm",
        amount: "0.00",
        shippingCost: "0.00",
      };

      for (const [fieldKey, format] of Object.entries(columnFormats)) {
        const columnIndex = allFields.findIndex(
          (field) => field.key === fieldKey,
        );

        if (columnIndex !== -1) {
          row.getCell(columnIndex + 1).numFmt = format;
        }
      }
    }

    // Sheet 2: Instructions
    const instructions = workbook.addWorksheet("Instructions");

    instructions.columns = [
      { header: "Field", key: "field", width: 29 },
      { header: "Requirement", key: "requirement", width: 20 },
      { header: "Description", key: "description", width: 90 },
    ];

    instructions.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    instructions.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1D4ED8" },
    };

    for (const field of config.requiredFields) {
      instructions.addRow({
        field: field.excelHeader,
        requirement: "Required",
        description: field.label,
      });
    }

    for (const field of config.optionalFields) {
      instructions.addRow({
        field: field.excelHeader,
        requirement: "Additional",
        description: field.label,
      });
    }

    instructions.addRow({});
    instructions.addRow({
      field: "Invoice / Order",
      description:
        "Enter the original invoice number once. It is also the order number. Display prefixes are applied by the website template.",
    });

    instructions.addRow({
      field: "Date (MSK)",
      description:
        "Use an Excel date/time cell or yyyy-mm-dd hh:mm format. The date is reused for the invoice and order details.",
    });

    instructions.addRow({
      field: "Product name",
      description:
        "For a single product, enter only its name, for example Product A. " +
        "Its price will be calculated from the transaction Amount, minus confirmed shipping if provided. " +
        "For multiple products, use Product Name = Price and separate products with +. " +
        "Example: Product A = 10 + Product B = 20 + Product A = 10. " +
        "Identical products with the same price are grouped automatically.",
    });

    instructions.addRow({
      field: "unitPrices",
      description:
        "For multiple products, enter one matching price per product, separated with +, for example 10.00 + 5.00 + 10.00.",
    });

    instructions.addRow({
      field: "Amount",
      description:
        "Enter the actual transaction total, including any shipping charge.",
    });

    instructions.addRow({
      field: "shippingCost",
      description:
        "Enter the confirmed shipping amount. Use 0 only when free shipping is confirmed. Missing shipping results in a draft.",
    });

    instructions.addRow({
      field: "General",
      description:
        "One row represents one transaction. Do not enter duplicate invoice numbers.",
    });

    instructions.eachRow((row) => {
      row.alignment = {
        vertical: "middle",
        wrapText: true,
      };

      if (row.number > 1) {
        row.height = 33;
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${website.id}-transaction-format.xlsx"`,
    );

    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("Excel template error:", error);

    return res.status(500).json({
      success: false,
      message:
        process.env.NODE_ENV === "production"
          ? "Unable to generate Excel template."
          : error.message,
    });
  }
});

router.get("/:website", async (req, res) => {
  try {
    const websiteId = req.params.website;
    const website = getWebsite(websiteId);

    if (!website) {
      return res.status(404).json({
        success: false,
        message: "Website not found.",
      });
    }

    const filePath = getTemplatePath(websiteId, website.fieldsFile);

    const source = await fs.readFile(filePath, "utf8");

    res.json({
      success: true,
      fields: JSON.parse(source),
    });
  } catch (error) {
    console.error("Website fields error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load website fields.",
    });
  }
});

module.exports = router;
