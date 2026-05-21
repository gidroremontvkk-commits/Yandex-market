import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { chromium } from "playwright-core";
import { getConfig } from "./config.js";

const config = getConfig();
const browserOptions = {
  headless: false,
  viewport: { width: 1440, height: 1100 },
  locale: "ru-RU",
  timezoneId: "Europe/Moscow"
};

if (config.browserExecutable) {
  browserOptions.executablePath = config.browserExecutable;
} else {
  browserOptions.channel = config.browserChannel || "chrome";
}

const context = await chromium.launchPersistentContext(config.userDataDir, browserOptions);
const startupPages = context.pages();
const page = await context.newPage();
await page.bringToFront();
await navigateTo(page, config.referralUrl);
for (const startupPage of startupPages) {
  if (startupPage !== page && startupPage.url() === "about:blank") {
    await startupPage.close().catch(() => {});
  }
}

console.log("");
console.log("Chrome opened.");
console.log("");
console.log("Important:");
console.log("This is a separate Chrome profile for the parser.");
console.log("Your saved passwords from normal Chrome are not shown here.");
console.log("Log in to Yandex manually one time. The parser will remember this session.");
console.log("");
console.log("If you do not remember the password, use QR/login by phone in Yandex.");
console.log("When the Yandex Market referral page is ready, return to this black window and press Enter.");
console.log("");

const rl = readline.createInterface({ input, output });
await rl.question("Press Enter after login...");
rl.close();

await context.close();

async function navigateTo(page, url) {
  let lastError;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
      if (page.url() !== "about:blank") return;
    } catch (error) {
      lastError = error;
    }

    await page.evaluate((targetUrl) => {
      window.location.href = targetUrl;
    }, url).catch(() => {});
    await page.waitForLoadState("domcontentloaded", { timeout: 90_000 }).catch((error) => {
      lastError = error;
    });

    if (page.url() !== "about:blank") return;
  }

  throw new Error(
    `Chrome stayed on about:blank. Check internet access and YANDEX_REFERRAL_URL in .env. ${
      lastError ? lastError.message : ""
    }`
  );
}
