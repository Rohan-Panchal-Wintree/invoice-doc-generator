const express = require("express");
const multer = require("multer");

const { readWorkbook } = require("../services/excelReader");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    if (!file.originalname.toLowerCase().endsWith(".xlsx")) {
      return callback(new Error("Only .xlsx Excel files are supported."));
    }

    callback(null, true);
  },
});

router.post(
  "/preview",
  (req, res, next) => {
    upload.single("file")(req, res, next);
  },
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please upload an Excel file.",
        });
      }

      const result = await readWorkbook(
        req.file.buffer,
        req.body.sheetName || undefined,
        req.body.website || "lumzair",
      );

      return res.json({
        success: true,
        ...result,
      });
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error.message || "Unable to read Excel file.",
      });
    }
  },
);

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  return res.status(400).json({
    success: false,
    message: error.message || "Upload failed.",
  });
});

module.exports = router;
