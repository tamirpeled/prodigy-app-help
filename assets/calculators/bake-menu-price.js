(() => {
  'use strict';
  const panel = document.querySelector('#menu-comparison');
  const current = document.querySelector('#menu-price');
  const price = document.querySelector('output[data-result="price"]');
  const batchCost = document.querySelector('[data-result="batch"]');
  const quantity = document.querySelector('#yield');
  const response = document.querySelector('#menu-comparison-result');
  const currencyLabel = document.querySelector('#menu-price-currency');
  const decimal = new Intl.NumberFormat(navigator.language).formatToParts(1.1)
    .find(part => part.type === 'decimal').value;

  // Both cents results are displayed in en-US or en-CA, independently of input locale.
  function resultCents(element) {
    const shown = /^\$([\d,]+)\.(\d{2})$/.exec(element.textContent.trim());
    return shown ? BigInt(shown[1].replaceAll(',', '')) * 100n + BigInt(shown[2]) : null;
  }

  function update() {
    const currency = document.querySelector('input[name="currency"]:checked').value;
    currencyLabel.textContent = currency;
    const raw = current.value.trim();
    const normalized = decimal === ',' ? raw.replace(',', '.') : raw;
    const amount = /^(?=\d|\.\d)(\d{0,10})(?:\.(\d{0,2}))?$/.exec(normalized);
    current.setAttribute('aria-invalid', String(Boolean(raw && !amount)));
    let message = '';
    if (raw && !amount) {
      message = 'Enter a price with up to 10 whole digits and 2 decimal places.';
    } else if (amount) {
      const target = resultCents(price);
      const cost = resultCents(batchCost);
      if (target === null || cost === null || !/^\d+$/.test(quantity.value.trim())) {
        message = 'Complete the recipe inputs to compare these prices.';
      } else {
        const menu = BigInt(amount[1] || '0') * 100n + BigInt((amount[2] || '').padEnd(2, '0'));
        const pieces = BigInt(quantity.value.trim());
        const gap = target - menu;
        const money = value => globalThis.ProCalculators.money(value, currency) + ' ' + currency;
        const balance = menu * pieces - cost;
        if (gap === 0n) {
          message = 'Your menu price matches the suggested price for this recipe.';
        } else {
          const cents = gap < 0n ? -gap : gap;
          message = 'Your menu price is ' + money(cents) + (gap > 0n ? ' below' : ' above') +
            ' the suggested price per piece. For ' + pieces + (pieces === 1n ? ' piece' : ' pieces') +
            ', that means ' + money(cents * pieces) + (gap > 0n ? ' less' : ' more') + ' in sales at your menu price.';
        }
        if (balance < 0n) {
          message = 'At your price, this order loses ' + money(-balance) + ' based on the costs shown. ' + message;
        } else if (balance === 0n) {
          message = 'At your price, this order exactly covers the costs shown. ' + message;
        } else {
          message = 'At your price, this order leaves ' + money(balance) + ' after the costs shown. ' + message;
        }
      }
    }
    if (response.textContent !== message) response.textContent = message;
  }

  panel.hidden = false;
  current.addEventListener('input', update);
  new MutationObserver(update).observe(price, { childList: true, characterData: true, subtree: true });
  document.querySelector('#reset-example').addEventListener('click', () => { current.value = ''; update(); });
  update();
})();
