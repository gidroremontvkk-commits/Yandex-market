import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "./args.js";

const args = parseArgs(process.argv.slice(2));
const input = path.resolve(process.cwd(), args.input || "products_all.json");

const products = JSON.parse((await fs.readFile(input, "utf8")).replace(/^\uFEFF/, ""));
const counters = {
  found: 0,
  maybe: 0,
  ordinary: 0,
  not_found: 0,
  unknown: 0
};

for (const product of products) {
  const status = product.referralStatus || "unknown";
  counters[status] = (counters[status] || 0) + 1;
}

console.log(`Products: ${products.length}`);
console.log(`Referral found: ${counters.found}`);
console.log(`Maybe referral: ${counters.maybe}`);
console.log(`Ordinary links: ${counters.ordinary}`);
console.log(`Not found: ${counters.not_found}`);
console.log(`Unknown: ${counters.unknown}`);
console.log("");

const examples = products
  .filter((product) => product.referralStatus !== "found")
  .slice(0, 5)
  .map((product) => ({
    title: product.title,
    status: product.referralStatus || "unknown",
    source: product.referralSource || "",
    confidence: product.referralConfidence || "",
    note: product.referralNote || "",
    url: product.url
  }));

if (examples.length) {
  console.log("First links that need checking:");
  for (const item of examples) {
    console.log(`- ${item.status} / ${item.confidence} / ${item.source}: ${item.title}`);
    if (item.note) console.log(`  ${item.note}`);
    console.log(`  ${item.url}`);
  }
} else {
  console.log("All saved products look like referral links.");
}
