const SORTERS = {
  none: () => 0,
  rating: (a, b) => value(b.rating) - value(a.rating),
  reviews: (a, b) => value(b.reviewsCount) - value(a.reviewsCount),
  discount: (a, b) => value(b.discountPercent) - value(a.discountPercent),
  priceAsc: (a, b) => priceValue(a.price, "asc") - priceValue(b.price, "asc"),
  priceDesc: (a, b) => value(b.price) - value(a.price)
};

export function sortProducts(products, sortBy = "none") {
  const sorter = SORTERS[sortBy] || SORTERS.none;
  return [...products].sort(sorter);
}

function value(input) {
  return Number.isFinite(input) ? input : -1;
}

function priceValue(input, direction) {
  if (Number.isFinite(input)) return input;
  return direction === "asc" ? Number.POSITIVE_INFINITY : -1;
}
