/* Standalone arithmetic for the public tools. All monetary values use integer cents. */
(() => {
  'use strict';
  class InputError extends Error {
    constructor(field, message) {
      super(message);
      this.field = field;
    }
  }
  function fixed(value, places, field, label, optional = false) {
    const text = String(value ?? '').trim();
    if (!text && optional) return 0n;
    const match = /^(\d{0,9})(?:\.(\d*))?$/.exec(text);
    if (!match || !(match[1] || match[2]) || (match[2] || '').length > places) {
      const precision = places ? `up to ${places} decimal places` : 'a whole number';
      throw new InputError(field, `Check ${label.toLowerCase()}. Enter a nonnegative value using ${precision}.`);
    }
    return BigInt(match[1] || '0') * 10n ** BigInt(places) + BigInt((match[2] || '').padEnd(places, '0') || '0');
  }
  const round = (numerator, denominator) => (numerator * 2n + denominator) / (2n * denominator);
  const ceiling = (numerator, denominator) => (numerator + denominator - 1n) / denominator;

  function estimate(inputs) {
    const hours = fixed(inputs.hours, 3, 'hours', 'Labor hours');
    const rate = fixed(inputs.rate, 2, 'rate', 'Hourly rate');
    let materials = fixed(inputs.materials, 2, 'materials', 'Materials');
    const taxRate = fixed(inputs.tax, 3, 'tax', 'Tax rate', true);
    if (taxRate > 100000n) throw new InputError('tax', 'Tax rate must be between 0% and 100%.');
    let labor = round(hours * rate, 1000n);
    const lineTotals = (inputs.extraLines ?? []).map((item, index) => {
      const field = 'estimate-line-' + index;
      const quantity = fixed(item.quantity, 3, field + '-quantity', 'Quantity for line ' + (index + 1));
      const unitPrice = fixed(item.rate, 2, field + '-rate', 'Unit price for line ' + (index + 1));
      const total = round(quantity * unitPrice, 1000n);
      if (item.kind === 'materials') materials += total;
      else labor += total;
      return total;
    });
    const subtotal = labor + materials;
    const tax = round(subtotal * taxRate, 100000n);
    return { labor, materials, subtotal, tax, total: subtotal + tax, lineTotals };
  }

  function greatestCommonDivisor(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  function sumExactCosts(costs) {
    let numerator = 0n, denominator = 1n;
    for (const [amount, divisor] of costs) {
      const common = greatestCommonDivisor(denominator, divisor);
      numerator = numerator * (divisor / common) + amount * (denominator / common);
      denominator *= divisor / common;
      const reduced = greatestCommonDivisor(numerator, denominator);
      numerator /= reduced;
      denominator /= reduced;
    }
    return [numerator, denominator];
  }

  function bakery(inputs) {
    const yieldCount = fixed(inputs.yield, 0, 'yield', 'Saleable pieces');
    if (!yieldCount) throw new InputError('yield', 'Enter at least one saleable piece.');
    const recipeYield = String(inputs.recipeYield ?? '').trim();
    const baseline = recipeYield ? fixed(recipeYield, 0, 'recipeYield', 'Recipe yield') : yieldCount;
    if (!baseline) throw new InputError('recipeYield', 'Enter at least one piece for the recipe yield.');
    const ingredientCosts = inputs.ingredients.map((row, index) => {
      const field = (key) => 'ingredient-' + index + '-' + key;
      const packPrice = fixed(row.price, 2, field('price'), 'Pack price');
      const packSize = fixed(row.size, 6, field('size'), 'Pack size');
      const used = fixed(row.used, 6, field('used'), 'Amount used');
      if (!packSize) throw new InputError(field('size'), 'Pack size must be greater than zero.');
      return [packPrice * used * yieldCount, packSize * baseline];
    });
    const rows = ingredientCosts.map(([amount, divisor]) => round(amount, divisor));
    const minutes = fixed(inputs.minutes, 3, 'minutes', 'Hands-on minutes');
    const rate = fixed(inputs.rate, 2, 'rate', 'Hourly labor rate');
    const packaging = fixed(inputs.packaging, 2, 'packaging', 'Packaging per piece');
    const overhead = fixed(inputs.overhead, 2, 'overhead', 'Recipe overhead', true);
    const margin = fixed(inputs.margin, 2, 'margin', 'Target margin');
    if (margin >= 10000n) throw new InputError('margin', 'Target margin must be below 100%.');
    const ingredients = rows.reduce((sum, amount) => sum + amount, 0n);
    const laborCost = [minutes * rate * yieldCount, 60000n * baseline];
    const labor = round(...laborCost);
    const packagingTotal = packaging * yieldCount;
    const overheadCost = [overhead * yieldCount, baseline];
    const overheadTotal = round(...overheadCost);
    const batch = ingredients + labor + packagingTotal + overheadTotal;
    const priceDivisor = yieldCount * (10000n - margin);
    const displayedPrice = ceiling(batch * 10000n, priceDivisor);
    // Keep the rounded breakdown while protecting the margin against fractional-cent expenses.
    const [amount, divisor] = sumExactCosts([...ingredientCosts, laborCost, [packagingTotal, 1n], overheadCost]);
    const exactPrice = ceiling(amount * 10000n, divisor * priceDivisor);
    const includesFractionalCosts = exactPrice > displayedPrice;
    const price = includesFractionalCosts ? exactPrice : displayedPrice;
    return { rows, ingredients, labor, packagingTotal, overheadTotal, batch, perPiece: round(batch, yieldCount), price, includesFractionalCosts };
  }

  function money(cents, currency) {
    if (cents < 0n) return '−' + money(-cents, currency);
    const formatter = new Intl.NumberFormat(currency === 'CAD' ? 'en-CA' : 'en-US', {style:'currency', currency});
    return formatter.formatToParts(cents / 100n).map(part => part.type === 'fraction'
      ? (cents % 100n).toString().padStart(2, '0') : part.value).join('');
  }

  const api = { estimate, bakery, money, fixed, ceiling, InputError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.ProCalculators = api;
})();
