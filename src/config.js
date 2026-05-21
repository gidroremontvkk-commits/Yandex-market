import fs from "node:fs";
import path from "node:path";

const DEFAULT_URL =
  "https://market.yandex.ru/page/referral_products?tabId=CONSUMER_ELECTRONICS&generalContext=t%3DcprPage%3Bcpk%3Dreferral_products%3B&how=explicit_order&rs=eJwzkj7B-Kyb5wRj43HWE4zPQazPZ1g_MbJwMEgwAACxUwqV";

export function loadEnv(filePath = path.resolve(process.cwd(), ".env")) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getConfig() {
  loadEnv();

  return {
    referralUrl: process.env.YANDEX_REFERRAL_URL || DEFAULT_URL,
    browserChannel: process.env.BROWSER_CHANNEL || "chrome",
    browserExecutable: process.env.BROWSER_EXECUTABLE || "",
    headless: parseBoolean(process.env.HEADLESS, false),
    userDataDir: path.resolve(process.cwd(), ".browser-profile"),
    ai: {
      apiKey: process.env.AI_API_KEY || "",
      apiUrl: process.env.AI_API_URL || "https://api.openai.com/v1/chat/completions",
      model: process.env.AI_MODEL || ""
    },
    telegram: {
      botToken: process.env.TELEGRAM_BOT_TOKEN || "",
      chatId: process.env.TELEGRAM_CHAT_ID || ""
    }
  };
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "y"].includes(String(value).toLowerCase());
}
