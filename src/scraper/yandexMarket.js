import { chromium } from "playwright-core";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const SHARE_TEXT_RE = /\u043f\u043e\u0434\u0435\u043b\u0438\u0442\u044c\u0441\u044f|share/i;
const COPY_TEXT_RE =
  /\u0441\u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u0442\u044c|\u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u0442\u044c|copy/i;
const REWARD_HEADING_RE =
  /\u0442\u043e\u0432\u0430\u0440\u044b\s+\u0441\s+\u043d\u0430\u0433\u0440\u0430\u0434/i;
const PRODUCT_URL_RE =
  /^https?:\/\/market\.yandex\.[^/]+\/(?:card|product|product--|offer|sku)(?:[/?#]|$)/i;
const REFERRAL_HINT_RE =
  /(?:\/cc\/|ya\.cc\/|clck\.yandex|clck\.ru|utm_|yclid|clid=|ref=|affiliate|partner|promocode|recommendation|admitad|subid|erid|mclid)/i;

export async function scrapeYandexMarket(options) {
  const browserOptions = buildBrowserOptions(options);
  const context = await chromium.launchPersistentContext(options.userDataDir, browserOptions);
  await grantClipboardPermissions(context, options.url);

  const startupPages = context.pages();
  const listPage = startupPages[0] || (await context.newPage());
  let detailPage = null;

  try {
    await closeStartupPages(startupPages, [listPage]);

    console.log(`Opening referral page: ${options.url}`);
    await listPage.bringToFront();
    await navigateTo(listPage, options.url);
    await settle(listPage);
    await acceptCookies(listPage);
    await waitForManualLoginIfNeeded(listPage, options);

    await prepareRewardProductsPage(listPage, options.category);

    const productsByKey = new Map();
    let idleScrolls = 0;
    let previousCount = 0;
    let referralFound = 0;
    let referralMissing = 0;

    while (getProgressCount(productsByKey, options) < options.limit && idleScrolls < options.maxIdleScrolls) {
      const batch = await extractRewardProducts(listPage);

      for (const product of batch) {
        if (!product.title || !product.productUrl) continue;

        const key = makeProductKey(product);
        if (productsByKey.has(key)) continue;

        if (options.resolveReferralLinks !== false && !detailPage) {
          detailPage = await context.newPage();
        }

        const enriched = detailPage
          ? await resolveReferralFromProductPage(context, detailPage, product, [listPage, detailPage])
          : markReferralMissing(product, "disabled");

        const outputProduct = {
          ...enriched,
          collectedAt: new Date().toISOString()
        };

        if (outputProduct.referralStatus === "found") {
          referralFound += 1;
        } else {
          referralMissing += 1;
        }

        productsByKey.set(key, outputProduct);
        if (getProgressCount(productsByKey, options) >= options.limit) break;
      }

      console.log(
        `Collected found: ${referralFound}/${options.limit}. Checked total: ${productsByKey.size}. Not found: ${referralMissing}.`
      );

      if (productsByKey.size === previousCount) {
        idleScrolls += 1;
      } else {
        idleScrolls = 0;
        previousCount = productsByKey.size;
      }

      if (getProgressCount(productsByKey, options) >= options.limit) break;
      await scrollRewardProducts(listPage, options.scrollDelayMs);
    }

    return [...productsByKey.values()];
  } finally {
    await context.close();
  }
}

function getProgressCount(productsByKey, options) {
  if (!options.targetFoundOnly) return productsByKey.size;
  return [...productsByKey.values()].filter((product) => product.referralStatus === "found").length;
}

async function prepareRewardProductsPage(page, category) {
  await scrollToRewardProducts(page);
  await selectRewardTab(page, category);
  await scrollToRewardProducts(page);
}

async function scrollToRewardProducts(page) {
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    const found = await page.evaluate(() => {
      const headingPattern = /\u0442\u043e\u0432\u0430\u0440\u044b\s+\u0441\s+\u043d\u0430\u0433\u0440\u0430\u0434/i;
      const tabsPattern = /\u0442\u043e\u043f\s+\u043f\u0440\u043e\u0434\u0430\u0436/i;
      const electronicsPattern = /\u044d\u043b\u0435\u043a\u0442\u0440\u043e\u043d/i;
      const elements = [...document.querySelectorAll("h1,h2,h3,h4,div,section,span")];
      const heading = elements.find((element) => {
        const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
        return text.length < 80 && headingPattern.test(text);
      });

      const fallbackTab = !heading
        ? elements.find((element) => {
            const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
            return text.length < 80 && tabsPattern.test(text) && electronicsPattern.test(document.body.innerText || "");
          })
        : null;

      const target = heading || fallbackTab;
      if (!target) return false;
      target.scrollIntoView({ block: "start", behavior: "instant" });
      window.scrollBy(0, -90);
      return true;
    });

    if (found) {
      await page.waitForTimeout(800);
      return;
    }

    await page.evaluate(() => window.scrollBy(0, Math.max(window.innerHeight * 0.8, 600)));
    await page.waitForTimeout(700);
  }

  await page.screenshot({ path: "debug-reward-page.png", fullPage: true }).catch(() => {});
  throw new Error(
    `Could not find "Products with reward" section on the referral page. Current URL: ${page.url()}. Screenshot saved to debug-reward-page.png`
  );
}

async function selectRewardTab(page, category) {
  const normalizedCategory = normalizeCategory(category);
  if (!normalizedCategory || normalizedCategory === "top") return;

  const currentUrl = page.url();
  if (normalizedCategory === "electronics" && /[?&]tabId=CONSUMER_ELECTRONICS(?:&|$)/i.test(currentUrl)) {
    console.log("Electronics reward tab is already selected by URL.");
    return;
  }

  let clicked = false;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await scrollToRewardProducts(page);

    const box = await page.evaluate((target) => {
      const headingPattern = /\u0442\u043e\u0432\u0430\u0440\u044b\s+\u0441\s+\u043d\u0430\u0433\u0440\u0430\u0434/i;
      const categoryPatterns = {
        electronics: /\u044d\u043b\u0435\u043a\u0442\u0440\u043e\u043d/i,
        everyday: /\u043f\u043e\u0432\u0441\u0435\u0434\u043d\u0435\u0432/i,
        home: /\u0434\u043e\u043c/i,
        beauty: /\u043a\u0440\u0430\u0441\u043e\u0442/i,
        repair: /\u0440\u0435\u043c\u043e\u043d\u0442/i,
        kids: /\u0434\u0435\u0442\u044f\u043c/i,
        sport: /\u0441\u043f\u043e\u0440\u0442/i,
        clothes: /\u043e\u0434\u0435\u0436\u0434/i,
        auto: /\u0430\u0432\u0442\u043e/i,
        furniture: /\u043c\u0435\u0431\u0435\u043b/i,
        pharmacy: /\u0430\u043f\u0442\u0435\u043a/i
      };
      const targetPattern = categoryPatterns[target];
      if (!targetPattern) return null;

      const elements = [...document.querySelectorAll("h1,h2,h3,h4,div,section,span")];
      const heading = elements.find((element) => {
        const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
        return text.length < 80 && headingPattern.test(text);
      });
      if (!heading) return null;

      const headingTop = heading.getBoundingClientRect().top + window.scrollY;
      const seen = new Set();
      const controls = [...document.querySelectorAll("button,[role='button'],[role='tab'],a,div,span")]
        .map((element) => element.closest("button,a,[role='button'],[role='tab']") || element)
        .filter((element) => {
          if (seen.has(element)) return false;
          seen.add(element);
          return true;
        });

      const candidate = controls.find((element) => {
        const rect = element.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
        if (top < headingTop || top > headingTop + 340) return false;
        if (rect.width <= 0 || rect.height <= 0) return false;
        return text.length > 1 && text.length < 60 && targetPattern.test(text);
      });

      if (!candidate) return null;
      candidate.scrollIntoView({ block: "center", behavior: "instant" });
      const rect = candidate.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        text: String(candidate.textContent || "").replace(/\s+/g, " ").trim()
      };
    }, normalizedCategory);

    if (!box) continue;

    await page.mouse.click(box.x, box.y);
    await page.waitForTimeout(1600);
    console.log(`Reward tab selected: ${box.text || normalizedCategory}`);
    clicked = true;
    break;
  }

  if (!clicked) {
    console.log(`Reward tab "${normalizedCategory}" was not found. Keeping current tab.`);
  }
}

function normalizeCategory(category) {
  const value = String(category || "").trim().toLowerCase();
  if (!value || value === "all") return "";
  if (value === "electronics") return "electronics";
  if (/\u044d\u043b\u0435\u043a\u0442\u0440\u043e\u043d/i.test(value)) return "electronics";
  if (/top|sale|\u0442\u043e\u043f/i.test(value)) return "top";
  return value;
}

async function scrollRewardProducts(page, delayMs) {
  await page.evaluate(() => {
    window.scrollBy({ top: Math.max(window.innerHeight * 0.85, 600), behavior: "smooth" });
  });
  await page.waitForTimeout(delayMs);
}

async function extractRewardProducts(page) {
  return page.evaluate(() => {
    const moneyPattern = /(?:\d[\d\s\u00a0]*)(?:[,.]\d{1,2})?\s*(?:\u20bd|\u0440\u0443\u0431\.?|\u0440\.)/i;
    const productHrefPattern =
      /\/(?:card|product|product--|offer|sku)\b|market\.yandex\.[^/]+\/(?:card|product|offer|sku)/i;
    const headingTop = getRewardHeadingTop();
    const blocks = new Map();

    function getRewardHeadingTop() {
      const headingPattern = /\u0442\u043e\u0432\u0430\u0440\u044b\s+\u0441\s+\u043d\u0430\u0433\u0440\u0430\u0434/i;
      const elements = [...document.querySelectorAll("h1,h2,h3,h4,div,section,span")];
      const heading = elements.find((element) => {
        const text = normalizeText(element.textContent);
        return text.length < 80 && headingPattern.test(text);
      });
      return heading ? heading.getBoundingClientRect().top + window.scrollY : 0;
    }

    function normalizeText(value) {
      return String(value || "").replace(/\s+/g, " ").trim();
    }

    function absoluteUrl(value) {
      try {
        return new URL(value, location.href).href;
      } catch {
        return "";
      }
    }

    function closestCard(element) {
      const selectors = [
        "[data-zone-name*='snippet']",
        "[data-zone-name*='product']",
        "[data-auto*='snippet']",
        "[data-auto*='product']",
        "[data-testid*='product']",
        "article",
        "li",
        "div"
      ];

      for (const selector of selectors) {
        const card = element.closest(selector);
        if (!card) continue;
        const rect = card.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const text = normalizeText(card.innerText);
        if (top >= headingTop - 20 && text.length > 10 && card.querySelector("img")) return card;
      }

      return element.parentElement || element;
    }

    function extractNumber(value) {
      if (!value) return null;
      const cleaned = String(value).replace(/[^\d,.]/g, "").replace(",", ".");
      const number = Number(cleaned);
      return Number.isFinite(number) ? number : null;
    }

    function extractPrice(text) {
      const match = text.match(moneyPattern);
      if (!match) return null;
      return extractNumber(match[0]);
    }

    function extractRating(text) {
      const candidates = [...text.matchAll(/\b([0-5][,.]\d)\b/g)]
        .map((match) => Number(match[1].replace(",", ".")))
        .filter((number) => number >= 0 && number <= 5);
      return candidates.length ? candidates[0] : null;
    }

    function extractReviews(text) {
      const match = text.match(
        /(\d[\d\s\u00a0]*)\s*(?:\u043e\u0442\u0437\u044b\u0432|\u043e\u0446\u0435\u043d\u043a)/i
      );
      return match ? extractNumber(match[1]) : null;
    }

    function extractDiscount(text, price) {
      const percentMatch = text.match(/-\s*(\d{1,2})\s*%/);
      if (percentMatch) return Number(percentMatch[1]);

      const prices = [...text.matchAll(/(\d[\d\s\u00a0]*)\s*(?:\u20bd|\u0440\u0443\u0431\.?|\u0440\.)/gi)]
        .map((match) => extractNumber(match[1]))
        .filter((number) => Number.isFinite(number));

      if (prices.length >= 2 && price) {
        const oldPrice = Math.max(...prices);
        if (oldPrice > price) return Math.round(((oldPrice - price) / oldPrice) * 100);
      }

      return null;
    }

    function extractTitle(card, anchor) {
      const titleSelectors = [
        "[data-auto='snippet-title']",
        "[data-zone-name='title']",
        "h1",
        "h2",
        "h3",
        "[title]"
      ];

      for (const selector of titleSelectors) {
        const element = card.querySelector(selector);
        const value = normalizeText(element?.getAttribute("title") || element?.textContent);
        if (value && value.length > 3 && !moneyPattern.test(value)) return value;
      }

      const imageAlt = normalizeText(card.querySelector("img[alt]")?.getAttribute("alt"));
      if (imageAlt && imageAlt.length > 3) return imageAlt;

      const anchorText = normalizeText(anchor?.textContent);
      if (anchorText && anchorText.length > 3 && !moneyPattern.test(anchorText)) return anchorText;

      return "";
    }

    function extractImage(card) {
      const image = card.querySelector("img");
      if (!image) return "";
      return absoluteUrl(image.currentSrc || image.src || image.getAttribute("src") || "");
    }

    function extractRewardText(card) {
      const text = normalizeText(card.innerText);
      const match = text.match(/(?:\u20bd|\u0442)\s*[\d\s\u00a0]{1,8}/i);
      return match ? normalizeText(match[0]) : "";
    }

    for (const anchor of document.querySelectorAll("a[href]")) {
      const href = anchor.getAttribute("href") || "";
      if (!productHrefPattern.test(href)) continue;

      const rect = anchor.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      if (top < headingTop - 20) continue;

      const productUrl = absoluteUrl(href);
      if (!productUrl) continue;

      const card = closestCard(anchor);
      blocks.set(card, { card, anchor, productUrl });
    }

    return [...blocks.values()]
      .map(({ card, anchor, productUrl }) => {
        const text = normalizeText(card.innerText);
        const price = extractPrice(text);

        return {
          title: extractTitle(card, anchor),
          price,
          currency: price === null ? null : "RUB",
          url: productUrl,
          productUrl,
          referralUrl: "",
          referralStatus: "not_found",
          referralSource: "not-processed",
          rewardText: extractRewardText(card),
          rating: extractRating(text),
          reviewsCount: extractReviews(text),
          discountPercent: extractDiscount(text, price),
          image: extractImage(card)
        };
      })
      .filter((product) => product.title && product.productUrl);
  });
}

async function resolveReferralFromProductPage(context, page, product, keepPages) {
  console.log(`Opening product page for share link: ${product.title.slice(0, 80)}`);

  await navigateTo(page, product.productUrl);
  await settle(page);
  await acceptCookies(page);

  const currentProductUrl = page.url();
  const clipboardBefore = await readClipboard(page);

  const clickedShare = await clickShareButton(page);
  if (!clickedShare) {
    await closeExtraPages(context, keepPages);
    return markReferralMissing(product, "share-button-not-found");
  }

  await page.waitForTimeout(1000);
  await closeExtraPages(context, keepPages);

  let candidateUrl = "";
  let candidateSource = "";

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await clickCopyButton(page);
    await page.waitForTimeout(700);

    const clipboardAfter = await readClipboard(page);
    if (isNewHttpUrl(clipboardAfter, clipboardBefore)) {
      const classification = classifyReferralUrl(clipboardAfter);
      if (classification.status === "found") {
        await closeTransientUi(page);
        return setReferral(product, clipboardAfter, "product-share-clipboard");
      }

      if (!candidateUrl) {
        candidateUrl = cleanUrl(clipboardAfter);
        candidateSource = "product-share-clipboard";
      }
    }
  }

  const pageUrlAfterCopy = await findShareUrlOnPage(page, product.productUrl, currentProductUrl);
  if (pageUrlAfterCopy) {
    const classification = classifyReferralUrl(pageUrlAfterCopy);
    if (classification.status === "found") {
      await closeTransientUi(page);
      return setReferral(product, pageUrlAfterCopy, "product-share-dialog");
    }

    if (!candidateUrl) {
      candidateUrl = cleanUrl(pageUrlAfterCopy);
      candidateSource = "product-share-dialog";
    }
  }

  await closeTransientUi(page);
  return markReferralMissing(product, "strict-referral-link-not-found", candidateUrl, candidateSource);
}

async function clickShareButton(page) {
  const selectors = [
    page.getByRole("button", { name: SHARE_TEXT_RE }).first(),
    page.getByRole("link", { name: SHARE_TEXT_RE }).first(),
    page.locator("button,a,[role='button']").filter({ hasText: SHARE_TEXT_RE }).first()
  ];

  for (const locator of selectors) {
    if (!(await locator.isVisible({ timeout: 1500 }).catch(() => false))) continue;
    await locator.click({ timeout: 5000 }).catch(async () => {
      await locator.click({ timeout: 5000, force: true });
    });
    return true;
  }

  const clickedByDom = await page.evaluate(() => {
    const sharePattern = /\u043f\u043e\u0434\u0435\u043b\u0438\u0442\u044c\u0441\u044f|share/i;
    const controls = [...document.querySelectorAll("button,a,[role='button'],div,span")];
    const candidate = controls.find((element) => {
      const text = String(element.textContent || "").replace(/\s+/g, " ").trim();
      const aria = element.getAttribute?.("aria-label") || "";
      const title = element.getAttribute?.("title") || "";
      if (!sharePattern.test(`${text} ${aria} ${title}`)) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    if (!candidate) return false;
    candidate.click();
    return true;
  }).catch(() => false);

  return Boolean(clickedByDom);
}

async function clickCopyButton(page) {
  const selectors = [
    page.getByRole("button", { name: COPY_TEXT_RE }).first(),
    page.getByRole("link", { name: COPY_TEXT_RE }).first(),
    page.locator("button,a,[role='button']").filter({ hasText: COPY_TEXT_RE }).first()
  ];

  for (const locator of selectors) {
    if (!(await locator.isVisible({ timeout: 1000 }).catch(() => false))) continue;
    await locator.click({ timeout: 4000 }).catch(async () => {
      await locator.click({ timeout: 4000, force: true });
    });
    return true;
  }

  return page.evaluate(() => {
    const copyPattern = /\u0441\u043a\u043e\u043f|\u043a\u043e\u043f\u0438\u0440|copy/i;
    const scopes = [
      ...document.querySelectorAll("[role='dialog'], [aria-modal='true']")
    ].filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const roots = scopes.length ? scopes : [document];

    for (const root of roots) {
      const controls = [...root.querySelectorAll("button,a,[role='button'],[aria-label],[title],[data-auto],[data-testid]")];
      const candidate = controls.find((element) => {
        const values = [
          element.textContent,
          element.getAttribute?.("aria-label"),
          element.getAttribute?.("title"),
          element.getAttribute?.("data-auto"),
          element.getAttribute?.("data-testid"),
          element.getAttribute?.("class")
        ];
        const text = values.filter(Boolean).join(" ");
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && copyPattern.test(text);
      });

      if (candidate) {
        candidate.click();
        return true;
      }
    }

    return false;
  }).catch(() => false);
}

async function findShareUrlOnPage(page, productUrl, currentProductUrl) {
  const candidates = await page.evaluate(() => {
    const scopes = [
      ...document.querySelectorAll("[role='dialog'], [aria-modal='true'], div, section")
    ].filter((element) => {
      const text = String(element.textContent || "");
      if (!/\u043f\u043e\u0434\u0435\u043b\u0438\u0442\u044c\u0441\u044f|share|\u0441\u043a\u043e\u043f\u0438\u0440/i.test(text)) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    const roots = scopes.length ? scopes.slice(0, 6) : [document];
    const urls = [];
    for (const root of roots) {
      urls.push(...collectUrls(root));
    }
    return [...new Set(urls)];

    function collectUrls(root) {
      const urls = [];
      const nodes = root.querySelectorAll(
        "a[href],input,textarea,button,[data-clipboard-text],[data-share-url],[data-url],[data-link],[data-href]"
      );

      for (const node of nodes) {
        urls.push(...readAttributes(node));
        if ("value" in node) urls.push(...findUrls(node.value));
        urls.push(...findUrls(node.textContent || ""));
      }

      return urls;
    }

    function readAttributes(element) {
      const names = [
        "href",
        "value",
        "data-href",
        "data-url",
        "data-link",
        "data-clipboard-text",
        "data-share-url",
        "data-product-url",
        "data-referral-url"
      ];

      return names
        .map((name) => element.getAttribute?.(name))
        .filter(Boolean)
        .flatMap((value) => findUrls(value));
    }

    function findUrls(value) {
      const normalized = String(value || "");
      const decoded = safelyDecode(normalized);
      const candidates = [normalized, decoded].flatMap((item) => {
        const matches = item.match(/https?:\/\/[^\s"'<>]+|\/[^\s"'<>]+/g) || [];
        return matches.map(absoluteUrl).filter(Boolean);
      });

      return candidates;
    }

    function absoluteUrl(value) {
      try {
        return new URL(value, location.href).href;
      } catch {
        return "";
      }
    }

    function safelyDecode(value) {
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }).catch(() => []);

  return pickShareUrl(candidates, productUrl, currentProductUrl);
}

function pickShareUrl(candidates, productUrl, currentProductUrl) {
  const unique = [...new Set((candidates || []).map(cleanUrl).filter(Boolean))];
  const productClean = cleanUrl(productUrl);
  const currentClean = cleanUrl(currentProductUrl);

  return (
    unique.find((url) => REFERRAL_HINT_RE.test(url) && url !== productClean && url !== currentClean) ||
    unique.find((url) => PRODUCT_URL_RE.test(url) && url !== productClean && url !== currentClean) ||
    unique.find((url) => REFERRAL_HINT_RE.test(url) || PRODUCT_URL_RE.test(url)) ||
    ""
  );
}

function isNewHttpUrl(url, previousClipboard) {
  const cleaned = cleanUrl(url);
  if (!cleaned) return false;
  if (previousClipboard && cleaned === cleanUrl(previousClipboard)) return false;
  return /^https?:\/\//i.test(cleaned);
}

async function grantClipboardPermissions(context, url) {
  try {
    const origin = new URL(url).origin;
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  } catch {
    // Some Chrome builds refuse clipboard permissions; dialog parsing still works.
  }
}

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

async function closeStartupPages(pages, keepPages) {
  const keep = new Set(keepPages.filter(Boolean));
  for (const page of pages) {
    if (keep.has(page)) continue;
    await page.close().catch(() => {});
  }
}

async function closeExtraPages(context, keepPages) {
  const keep = new Set(keepPages.filter(Boolean));
  for (const page of context.pages()) {
    if (keep.has(page)) continue;
    await page.close().catch(() => {});
  }
}

async function waitForManualLoginIfNeeded(page, options) {
  if (options.waitForLogin === false || options.headless) return;

  const needsAction = await page.evaluate(() => {
    const text = document.body?.innerText || "";
    const url = location.href;
    return /passport\.yandex|showcaptcha|captcha|login|robot|verify|\u043a\u0430\u043f\u0447\u0430|\u0440\u043e\u0431\u043e\u0442|\u043f\u0440\u043e\u0432\u0435\u0440/i.test(`${url}\n${text}`);
  }).catch(() => false);

  if (!needsAction) return;

  console.log("");
  console.log("Yandex may require login or a manual check.");
  console.log("Finish it in Chrome, then return here and press Enter.");
  console.log("");

  const rl = readline.createInterface({ input, output });
  await rl.question("Press Enter to continue scraping...");
  rl.close();
  await settle(page);
  await acceptCookies(page);
}

function buildBrowserOptions(options) {
  const browserOptions = {
    headless: options.headless,
    viewport: { width: 1440, height: 1100 },
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    args: [
      "--disable-blink-features=AutomationControlled",
      "--disable-session-crashed-bubble",
      "--disable-restore-session-state",
      "--no-first-run"
    ]
  };

  if (options.browserExecutable) {
    browserOptions.executablePath = options.browserExecutable;
  } else if (options.browserChannel) {
    browserOptions.channel = options.browserChannel;
  }

  return browserOptions;
}

async function settle(page) {
  await page.waitForLoadState("domcontentloaded", { timeout: 90_000 }).catch(() => {});
  await page.waitForTimeout(2200);
}

async function acceptCookies(page) {
  const acceptPattern =
    /Accept|OK|Got it|\u043f\u0440\u0438\u043d\u044f\u0442|\u043f\u043e\u043d\u044f\u0442|\u0445\u043e\u0440\u043e\u0448/i;
  const button = page.locator("button").filter({ hasText: acceptPattern }).first();

  if (await button.isVisible({ timeout: 1000 }).catch(() => false)) {
    await button.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(700);
  }
}

async function readClipboard(page) {
  return page.evaluate(async () => {
    if (!navigator.clipboard?.readText) return "";
    return navigator.clipboard.readText();
  }).catch(() => "");
}

async function closeTransientUi(page) {
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(200);
  await page.keyboard.press("Escape").catch(() => {});
}

function setReferral(product, referralUrl, source) {
  const cleaned = cleanUrl(referralUrl);
  const classification = classifyReferralUrl(cleaned);
  return {
    ...product,
    url: cleaned,
    referralUrl: cleaned,
    referralStatus: classification.status,
    referralSource: source,
    referralConfidence: classification.confidence,
    referralNote: classification.note
  };
}

function classifyReferralUrl(url) {
  if (!url) {
    return {
      status: "not_found",
      confidence: "none",
      note: "Empty URL"
    };
  }

  if (/business\.market\.yandex\./i.test(url) && /utm_term=hotlink/i.test(url)) {
    return {
      status: "maybe",
      confidence: "medium",
      note: "Taken from the product Share flow, but the URL has no visible partner id; Yandex may attribute it server-side."
    };
  }

  if (REFERRAL_HINT_RE.test(url)) {
    return {
      status: "found",
      confidence: "high",
      note: "URL contains referral/tracking markers."
    };
  }

  if (PRODUCT_URL_RE.test(url)) {
    return {
      status: "maybe",
      confidence: "low",
      note: "Taken from Share flow, but it looks like a regular product URL."
    };
  }

  return {
    status: "maybe",
    confidence: "low",
    note: "Taken from Share flow, but referral markers are not visible."
  };
}

function markReferralMissing(product, source, rawCandidateUrl = "", candidateSource = "") {
  const candidateUrl = cleanUrl(rawCandidateUrl);
  const candidateClassification = candidateUrl ? classifyReferralUrl(candidateUrl) : null;

  return {
    ...product,
    url: product.productUrl || product.url,
    referralUrl: "",
    referralStatus: "not_found",
    referralSource: source || "not-found",
    referralCandidateUrl: candidateUrl,
    referralCandidateSource: candidateSource,
    referralCandidateConfidence: candidateClassification?.confidence || "",
    referralNote: candidateClassification
      ? `Candidate rejected: ${candidateClassification.note}`
      : "No strict /cc/ referral link was found."
  };
}

function makeProductKey(product) {
  const sourceUrl = product.productUrl || product.url;
  try {
    const url = new URL(sourceUrl);
    url.searchParams.delete("hid");
    url.searchParams.delete("clid");
    url.searchParams.delete("lr");
    return `${url.origin}${url.pathname}:${product.title}`;
  } catch {
    return `${sourceUrl}:${product.title}`;
  }
}

function cleanUrl(url) {
  if (!url) return "";
  const trimmed = String(url).trim().replace(/[),.;\]]+$/g, "");
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}
