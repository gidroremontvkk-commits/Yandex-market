import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs, parseNumber } from "../args.js";
import { getConfig } from "../config.js";

const args = parseArgs(process.argv.slice(2));
const config = getConfig();
const input = path.resolve(process.cwd(), args.input || "posts.json");
const limit = parseNumber(args.limit, 5);

if (!config.telegram.botToken || !config.telegram.chatId) {
  throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env");
}

const posts = JSON.parse((await fs.readFile(input, "utf8")).replace(/^\uFEFF/, "")).slice(0, limit);

for (const post of posts) {
  await publishTelegramPost(config.telegram, post.telegramPost, post.product?.image);
  await wait(1200);
}

console.log(`Published ${posts.length} posts to Telegram`);

async function publishTelegramPost(telegram, text, imageUrl) {
  const method = imageUrl ? "sendPhoto" : "sendMessage";
  const url = `https://api.telegram.org/bot${telegram.botToken}/${method}`;
  const body = imageUrl
    ? {
        chat_id: telegram.chatId,
        photo: imageUrl,
        caption: text.slice(0, 1024)
      }
    : {
        chat_id: telegram.chatId,
        text,
        disable_web_page_preview: false
      };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
