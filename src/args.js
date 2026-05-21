export function parseArgs(argv) {
  const result = {};

  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;

    const rawKey = item.slice(2);
    const inlineSeparator = rawKey.indexOf("=");
    if (inlineSeparator !== -1) {
      result[rawKey.slice(0, inlineSeparator)] = rawKey.slice(inlineSeparator + 1);
      continue;
    }

    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      result[rawKey] = true;
      continue;
    }

    result[rawKey] = next;
    index += 1;
  }

  return result;
}

export function parseNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
