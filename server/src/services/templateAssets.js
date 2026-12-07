const fs = require("fs/promises");
const path = require("path");
const { getWebsite } = require("../config/websites");

const TEMPLATES_ROOT = path.resolve(__dirname, "../../templates");

const CONTENT_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/**
 * Embed only assets from the selected website into rendered HTML/CSS.
 * This works with browser previews, Playwright page.setContent(), and
 * screenshot generation without requiring external image requests.
 */
async function inlineTemplateAssets(html, websiteId) {
  if (!getWebsite(websiteId)) {
    throw new Error(`Unsupported website: ${websiteId}`);
  }

  const assetUrl = /\/template-assets\/([a-z0-9_-]+)\/assets\/([a-zA-Z0-9_.-]+\.(?:png|jpe?g|webp|gif))/gi;
  const matches = [...new Set(String(html).match(assetUrl) || [])];
  let result = String(html);

  for (const url of matches) {
    const match = url.match(/^\/template-assets\/([a-z0-9_-]+)\/assets\/([a-zA-Z0-9_.-]+\.([a-z0-9]+))$/i);
    if (!match || match[1] !== websiteId || match[2].startsWith(".")) {
      throw new Error(`Invalid template asset: ${url}`);
    }

    const filename = match[2];
    const mimeType = CONTENT_TYPES[match[3].toLowerCase()];
    if (!mimeType) throw new Error(`Unsupported asset type: ${filename}`);

    const assetPath = path.join(TEMPLATES_ROOT, websiteId, "assets", filename);
    const buffer = await fs.readFile(assetPath);
    if (buffer.length > 5 * 1024 * 1024) {
      throw new Error(`Template asset is too large: ${filename}`);
    }

    const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
    result = result.split(url).join(dataUri);
  }

  return result;
}

module.exports = { inlineTemplateAssets };
