import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs, parseNumber } from "./args.js";
import { getConfig } from "./config.js";
import { sortProducts } from "./sorting.js";
import { scrapeYandexMarket } from "./scraper/yandexMarket.js";

const args = parseArgs(process.argv.slice(2));
const config = getConfig();

const options = {
  url: args.url || config.referralUrl,
  category: args.category || "electronics",
  limit: parseNumber(args.limit, 100),
  output: path.resolve(process.cwd(), args.output || "products.json"),
  allOutput: path.resolve(process.cwd(), args.allOutput || "products_all.json"),
  csvOutput: path.resolve(process.cwd(), args.csvOutput || "products.csv"),
  sort: args.sort || "none",
  headless: args.headless === undefined ? config.headless : args.headless === "true",
  browserChannel: args.browserChannel || config.browserChannel,
  browserExecutable: args.browserExecutable || config.browserExecutable,
  userDataDir: config.userDataDir,
  waitForLogin: args.waitForLogin === undefined ? true : args.waitForLogin !== "false",
  resolveReferralLinks: args.resolveReferralLinks === undefined ? true : args.resolveReferralLinks !== "false",
  targetFoundOnly: args.targetFoundOnly === undefined ? true : args.targetFoundOnly !== "false",
  scrollDelayMs: parseNumber(args.scrollDelayMs, 1200),
  maxIdleScrolls: parseNumber(args.maxIdleScrolls, 8)
};

console.log(`Opening: ${options.url}`);
console.log(`Category: ${options.category}`);
console.log(`Limit: ${options.limit}`);
console.log(`Referral link resolving: ${options.resolveReferralLinks ? "on" : "off"}`);
console.log(`Target mode: ${options.targetFoundOnly ? "found referral links" : "all products"}`);

const products = await scrapeYandexMarket(options);
const allSorted = sortProducts(products, options.sort);
const foundSorted = allSorted.filter((product) => product.referralStatus === "found");

await fs.writeFile(options.allOutput, `${JSON.stringify(allSorted, null, 2)}\n`, "utf8");
await fs.writeFile(options.output, `${JSON.stringify(foundSorted, null, 2)}\n`, "utf8");
await fs.writeFile(options.csvOutput, toCsv(foundSorted), "utf8");

console.log(`Saved ${foundSorted.length} found referral products to ${options.output}`);
console.log(`Saved ${allSorted.length} diagnostic products to ${options.allOutput}`);
console.log(`Saved CSV table to ${options.csvOutput}`);

function toCsv(products) {
  const columns = [
    ["title", "Название"],
    ["price", "Цена"],
    ["currency", "Валюта"],
    ["rewardText", "Награда"],
    ["referralUrl", "Реферальная ссылка"],
    ["productUrl", "Ссылка товара"],
    ["rating", "Рейтинг"],
    ["reviewsCount", "Отзывы"],
    ["discountPercent", "Скидка %"],
    ["image", "Фото"],
    ["collectedAt", "Дата сбора"]
  ];

  const lines = [
    columns.map(([, header]) => csvCell(header)).join(";"),
    ...products.map((product) =>
      columns.map(([key]) => csvCell(product[key] === null || product[key] === undefined ? "" : product[key])).join(";")
    )
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function csvCell(value) {
  const text = String(value).replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  return `"${text.replace(/"/g, '""')}"`;
}
