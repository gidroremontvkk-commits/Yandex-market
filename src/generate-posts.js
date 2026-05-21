import fs from "node:fs/promises";
import path from "node:path";
import { parseArgs, parseNumber } from "./args.js";
import { getConfig } from "./config.js";

const args = parseArgs(process.argv.slice(2));
const config = getConfig();
const input = path.resolve(process.cwd(), args.input || "products.json");
const output = path.resolve(process.cwd(), args.output || "posts.json");
const limit = parseNumber(args.limit, 20);

const products = parseJsonFile(await fs.readFile(input, "utf8")).slice(0, limit);
const posts = [];

for (const product of products) {
  posts.push(await generateContent(product, config.ai));
}

await fs.writeFile(output, `${JSON.stringify(posts, null, 2)}\n`, "utf8");
console.log(`Saved ${posts.length} generated posts to ${output}`);

async function generateContent(product, aiConfig) {
  if (aiConfig.apiKey && aiConfig.model) {
    return generateWithAi(product, aiConfig).catch((error) => {
      console.warn(`AI failed for "${product.title}": ${error.message}`);
      return generateWithTemplate(product);
    });
  }

  return generateWithTemplate(product);
}

async function generateWithAi(product, aiConfig) {
  const prompt = [
    "Сгенерируй контент для партнерского товара.",
    "Верни строго JSON с полями: telegramPost, hooks, shorts.",
    "hooks: массив из 5 коротких hooks.",
    "shorts: массив из 3 сценариев до 30 секунд.",
    `Товар: ${product.title}`,
    `Цена: ${product.price || "не указана"} RUB`,
    `Рейтинг: ${product.rating || "нет данных"}`,
    `Отзывы: ${product.reviewsCount || "нет данных"}`,
    `Скидка: ${product.discountPercent || "нет данных"}%`,
    `Ссылка: ${product.url}`
  ].join("\n");

  const response = await fetch(aiConfig.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${aiConfig.apiKey}`
    },
    body: JSON.stringify({
      model: aiConfig.model,
      messages: [
        {
          role: "system",
          content: "Ты пишешь короткий честный affiliate-контент на русском языке без выдуманных характеристик."
        },
        { role: "user", content: prompt }
      ],
      temperature: 0.8
    })
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("empty AI response");

  return {
    product,
    ...parseJsonResponse(text)
  };
}

function parseJsonResponse(text) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  return JSON.parse(cleaned);
}

function parseJsonFile(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}

function generateWithTemplate(product) {
  const price = product.price ? `${product.price.toLocaleString("ru-RU")} ₽` : "цена на странице";
  const rating = product.rating ? `Рейтинг ${product.rating}` : "Рейтинг смотрите на странице";
  const reviews = product.reviewsCount ? `${product.reviewsCount} отзывов` : "Отзывы смотрите на странице";
  const discount = product.discountPercent ? `, скидка ${product.discountPercent}%` : "";

  return {
    product,
    telegramPost: `${product.title}\n\n${price}. ${rating}, ${reviews}${discount}.\n\n${product.url}`,
    hooks: [
      `Нашел вариант по электронике: ${product.title}`,
      `Проверяем, стоит ли брать: ${product.title}`,
      `Цена сейчас: ${price}`,
      `Коротко о находке: ${product.title}`,
      `Сравни перед покупкой: ${product.title}`
    ],
    shorts: [
      `Кадр 1: показать товар и цену ${price}. Кадр 2: выделить рейтинг и отзывы. Кадр 3: показать ссылку и призыв сравнить цену.`,
      `Хук: "Эта электроника сейчас в подборке". Затем показать название, цену, скидку и финальный экран со ссылкой.`,
      `Формат топ-находки: название товара, чем привлек, цена, рейтинг, быстрый вывод без выдуманных характеристик.`
    ]
  };
}
