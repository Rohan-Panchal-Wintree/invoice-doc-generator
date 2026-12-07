const fs = require("fs");
const path = require("path");

const TEMPLATES_ROOT = path.resolve(__dirname, "../../templates");

const REQUIRED_FILES = [
  "invoice.html",
  "invoice.css",
  "email.html",
  "fields.json",
];

const WEBSITE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function formatWebsiteName(id) {
  return id
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function readWebsiteConfig(id) {
  if (typeof id !== "string" || !WEBSITE_ID_PATTERN.test(id)) {
    return null;
  }

  const directory = path.join(TEMPLATES_ROOT, id);

  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    return null;
  }

  const hasAllFiles = REQUIRED_FILES.every((filename) => {
    const filePath = path.join(directory, filename);

    return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
  });

  if (!hasAllFiles) {
    return null;
  }

  const metadataPath = path.join(directory, "website.json");

  let metadata = {};

  if (fs.existsSync(metadataPath)) {
    metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));

    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      throw new Error(`Invalid website.json for ${id}`);
    }
  }

  return {
    id,

    name:
      typeof metadata.name === "string" && metadata.name.trim()
        ? metadata.name.trim()
        : formatWebsiteName(id),

    engines: {
      invoice: "handlebars",
      email: "handlebars",
    },

    templates: {
      invoice: "invoice.html",
      email: "email.html",
    },

    stylesheet: "invoice.css",
    fieldsFile: "fields.json",

    invoicePrefix: id,

    requiresShipping:
      typeof metadata.requiresShipping === "boolean"
        ? metadata.requiresShipping
        : true,
  };
}

function listWebsites() {
  if (!fs.existsSync(TEMPLATES_ROOT)) {
    return [];
  }

  return fs
    .readdirSync(TEMPLATES_ROOT, {
      withFileTypes: true,
    })
    .filter(
      (entry) => entry.isDirectory() && WEBSITE_ID_PATTERN.test(entry.name),
    )
    .map((entry) => {
      try {
        return readWebsiteConfig(entry.name);
      } catch (error) {
        console.error(
          `Invalid website configuration: ${entry.name}`,
          error.message,
        );

        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name }) => ({
      id,
      name,
    }));
}

function getWebsite(id) {
  try {
    return readWebsiteConfig(id);
  } catch (error) {
    console.error(`Unable to load website: ${id}`, error.message);

    return null;
  }
}

function getTemplatePath(websiteId, fileName) {
  const website = getWebsite(websiteId);

  if (!website) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  const allowedFiles = [
    ...Object.values(website.templates),
    website.stylesheet,
    website.fieldsFile,
  ];

  if (!allowedFiles.includes(fileName)) {
    throw new Error(`Unsupported template file: ${fileName}`);
  }

  return path.join(TEMPLATES_ROOT, website.id, fileName);
}

module.exports = {
  getWebsite,
  listWebsites,
  getTemplatePath,
};
