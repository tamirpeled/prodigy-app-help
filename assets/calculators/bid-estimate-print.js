(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const print = byId('print-estimate');
  const copy = byId('copy-breakdown');
  const result = byId('result');
  if (!print || !copy || !result) return;

  function refreshButton() {
    print.disabled = copy.disabled;
  }

  function prepare() {
    document.body.removeAttribute('data-estimate-print-ready');
    if (copy.disabled) return false;
    const currency = result.querySelector('.calc-total [data-currency]').textContent;
    const summary = byId('print-summary');
    const rows = Array.from(result.querySelector('.calc-rows').children, row => {
      const clone = row.cloneNode(true);
      clone.querySelector('dd').removeAttribute('data-result');
      return clone;
    });
    summary.replaceChildren(...rows);
    const totalRow = document.createElement('div');
    totalRow.className = 'estimate-paper-total';
    const label = document.createElement('dt');
    label.textContent = 'Estimate total';
    const amount = document.createElement('dd');
    amount.textContent = result.querySelector('.calc-total output').textContent + ' ' + currency;
    totalRow.append(label, amount);
    summary.append(totalRow);

    const breakdown = byId('estimate-line-costs');
    byId('print-lines-section').hidden = byId('estimate-breakdown').hidden;
    byId('print-lines').replaceChildren(...Array.from(breakdown.children, row => row.cloneNode(true)));
    byId('print-currency').textContent = 'Amounts in ' + currency;
    byId('print-calculation').textContent = byId('formula').textContent;
    document.body.setAttribute('data-estimate-print-ready', '');
    return true;
  }

  new MutationObserver(refreshButton).observe(copy, {attributes:true, attributeFilter:['disabled']});
  refreshButton();
  print.hidden = false;
  print.addEventListener('click', () => { if (prepare()) window.print(); });
  window.addEventListener('beforeprint', prepare);
})();
