async function generateEmailScreenshot(html, browser) {
  if (!browser) {
    throw new Error("Playwright browser is required.");
  }

  if (typeof html !== "string" || !html.trim()) {
    throw new Error("Email HTML is required.");
  }

  const context = await browser.newContext({
    viewport: {
      width: 1808,
      height: 850,
    },
    deviceScaleFactor: 1,
    javaScriptEnabled: false,
  });

  try {
    const page = await context.newPage();

    // Block external network requests from saved HTML.
    await page.route("**/*", (route) => {
      const url = route.request().url();

      if (/^https?:\/\//i.test(url)) {
        return route.abort();
      }

      return route.continue();
    });

    // Render the already-generated email HTML.
    await page.setContent(html, {
      waitUntil: "load",
      timeout: 30000,
    });

    // Wait for embedded fonts to finish loading.
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    // Expand internal scroll containers so the
    // screenshot does not cut off message content.
    await page.evaluate(() => {
      const elements = document.querySelectorAll("body *");

      for (const element of elements) {
        const style = getComputedStyle(element);

        if (
          ["auto", "scroll"].includes(style.overflowY) &&
          element.scrollHeight > element.clientHeight
        ) {
          element.style.setProperty("height", "auto", "important");

          element.style.setProperty("max-height", "none", "important");

          element.style.setProperty("overflow-y", "visible", "important");
        }
      }
    });

    // Capture the full email layout as PNG.
    return await page.screenshot({
      type: "png",
      fullPage: true,
      animations: "disabled",
    });
  } finally {
    await context.close();
  }
}

module.exports = {
  generateEmailScreenshot,
};
