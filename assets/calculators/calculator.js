(() => {
  'use strict';
  const {estimate, bakery, money, InputError} = globalThis.ProCalculators;
  const isBid = document.body.dataset.kind === 'bid';
  const routeParams = new URLSearchParams(window.location.search);
  const field = id => document.getElementById(id);
  const ingredients = field('ingredients');
  const estimateLines = field('estimate-lines');
  const addEstimateLine = field('add-estimate-line');
  const estimateBreakdown = field('estimate-breakdown');
  const maximumEstimateLines = 20;
  const estimateTrade = field('estimate-trade');
  const useEstimateTemplate = field('use-estimate-template');
  const templateStatus = field('estimate-template-status');
  const exampleNote = field('calc-example-note');
  const presets = routeParams.getAll('preset');
  const bakePreset = ingredients && presets.length === 1
    ? Array.from(document.querySelectorAll('[data-bake-preset], #bake-preset')).find(template=>template.dataset.preset===presets[0])
    : null;
  if (bakePreset) {
    ingredients.replaceChildren(bakePreset.content.cloneNode(true));
    const values = JSON.parse(bakePreset.dataset.fields);
    for (const [id, value] of Object.entries(values)) field(id).value = value;
    exampleNote.textContent = bakePreset.dataset.note;
  }
  const initialExampleNote = exampleNote?.textContent;
  const sources = routeParams.getAll('source');
  const invitation = document.querySelector('[data-invite-options]');
  if (sources.length === 1) {
    if (invitation) {
      const attributed = JSON.parse(invitation.dataset.inviteOptions).find(option=>option.source===sources[0]);
      if (attributed) {
        for (const link of invitation.querySelectorAll('[data-invite-kind]')) link.href = attributed[link.dataset.inviteKind];
        invitation.querySelector('[data-invite-copy-message]').textContent = attributed.message;
      }
    } else {
      // A returning visitor may still have the previous calculator HTML cached.
      for (const link of document.querySelectorAll('[data-invite-source]')) {
        if (link.dataset.inviteSource === sources[0]) link.href = link.dataset.sourceHref;
      }
      const copySource = document.querySelector('[data-invite-copy-source]');
      if (copySource?.dataset.inviteCopySource === sources[0]) copySource.textContent = copySource.dataset.sourceMessage;
    }
  }
  const estimateLineRows = () => Array.from(estimateLines?.children ?? []);
  const copyButton = field('copy-breakdown');
  const copyFeedback = field('copy-feedback');
  const manualCopy = field('copy-manual');
  let displayedVersion = 0;
  let resetEstimate;
  const originalIngredients = ingredients ? ingredients.cloneNode(true) : null;
  const initialFields = Array.from(document.querySelectorAll('.calc-fields input'), input => [input.id,input.value]);
  const ingredientRows = () => [...document.querySelectorAll('[data-ingredient]')];
  const selectedCurrency = () => document.querySelector('input[name="currency"]:checked').value;
  const decimalSeparator = new Intl.NumberFormat(navigator.language).formatToParts(1.1)
    .find(part => part.type === 'decimal')?.value;
  const numericValue = input => {
    const value = input.value;
    return decimalSeparator === ',' && input.inputMode === 'decimal' &&
      /^\s*(?:\d+,\d*|,\d+)\s*$/.test(value) ? value.replace(',','.') : value;
  };

  function renumber() {
    const rows = ingredientRows();
    rows.forEach((row,index) => {
      row.querySelector('legend').textContent = 'Ingredient ' + (index+1);
      const remove = row.querySelector('[data-remove]');
      remove.disabled = rows.length === 1;
      remove.setAttribute('aria-label','Remove ingredient ' + (index+1));
      row.querySelector('[data-unit]').setAttribute('aria-label','Unit for ingredient ' + (index+1));
      row.querySelectorAll('[data-value]').forEach((input,i) => {
        input.id = `ingredient-${index}-${['price','size','used'][i]}`;
        const label = input.closest('label');
        label.htmlFor = input.id;
        label.firstElementChild.id = input.id+'-label';
        input.setAttribute('aria-labelledby', label.firstElementChild.id);
      });
    });
    field('add-ingredient').disabled = rows.length >= 25;
  }

  function renumberEstimateLines() {
    const rows = estimateLineRows();
    rows.forEach((row,index) => {
      const number = index + 1;
      row.querySelector('legend').textContent = 'Line ' + number;
      row.querySelector('[data-estimate-remove]').setAttribute('aria-label', 'Remove line ' + number);
      row.querySelectorAll('[data-value]').forEach((input,i) => {
        input.id = 'estimate-line-' + index + '-' + ['quantity','rate'][i];
        const label = input.closest('label');
        label.htmlFor = input.id;
        label.firstElementChild.id = input.id + '-label';
        input.setAttribute('aria-labelledby', label.firstElementChild.id);
      });
    });
    addEstimateLine.disabled = rows.length >= maximumEstimateLines;
  }

  function showCosts(target, entries, format) {
    target.replaceChildren(...entries.map(([description,value]) => {
      const line = document.createElement('div');
      const label = document.createElement('dt');
      const amount = document.createElement('dd');
      label.textContent = description;
      amount.textContent = format(value);
      line.append(label,amount);
      return line;
    }));
  }

  function display() {
    displayedVersion++;
    if (copyButton) {
      copyFeedback.textContent = '';
      manualCopy.hidden = true;
      manualCopy.value = '';
    }
    const currency = selectedCurrency();
    const format = value => money(value,currency);
    const enteredMoney = value => format(BigInt(Math.round(Number(value)*100)));
    document.querySelectorAll('[data-currency]').forEach(node => { node.textContent = currency; });
    document.querySelectorAll('[aria-invalid="true"]').forEach(input => {
      input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby');
    });
    const problem = field('calc-error');
    const breakdown = document.querySelector('.calc-formula');
    const entries = Object.fromEntries(Array.from(document.querySelectorAll('.calc-fields input'),
      input => [input.id,numericValue(input)]));
    entries.extraLines = estimateLineRows().map(row => {
      const [quantity,rate] = Array.from(row.querySelectorAll('[data-value]'), numericValue);
      return {
        name:row.querySelector('[data-estimate-name]').value.trim(),
        kind:row.querySelector('[data-estimate-type]').value,
        quantity,
        rate,
      };
    });
    const rows = ingredientRows();
    entries.ingredients = rows.map(row => {
      const [price,size,used] = Array.from(row.querySelectorAll('[data-value]'),numericValue);
      const unit = row.querySelector('[data-unit]').value;
      row.querySelectorAll('[data-unit-copy]').forEach(span => { span.textContent = unit; });
      return {name:row.querySelector('[data-name]').value,price,size,used,unit};
    });
    try {
      const result = isBid ? estimate(entries) : bakery(entries);
      document.querySelectorAll('[data-result]').forEach(node => {
        node.textContent = format(result[node.dataset.result]);
      });
      if (isBid) {
        const tax = 'At ' + (entries.tax || '0') + '%, tax adds ' + format(result.tax) + '.';
        field('formula').textContent = entries.extraLines.length
          ? `${format(result.labor)} labor + ${format(result.materials)} materials = ${format(result.subtotal)} before tax. ${tax}`
          : `${entries.hours} hours × ${enteredMoney(entries.rate)} + ${format(result.materials)} = ${format(result.subtotal)} before tax. ${tax}`;
        if (estimateBreakdown) {
          estimateBreakdown.hidden = !entries.extraLines.length;
          if (estimateBreakdown.hidden) estimateBreakdown.open = false;
          const details = entries.extraLines.map((item,index) => [
            `${item.name || 'Line '+(index+1)} · ${item.kind === 'materials' ? 'Materials' : 'Labor'} · ${item.quantity} × ${enteredMoney(item.rate)}`,
            result.lineTotals[index],
          ]);
          showCosts(field('estimate-line-costs'),details,format);
        }
      } else {
        field('formula').textContent = result.includesFractionalCosts
          ? `The ${format(result.price)} asking price includes fractional cents in your costs and rounds up to protect your ${entries.margin}% target margin.`
          : `${format(result.batch)} ÷ ${entries.yield} pieces ÷ (1 − ${entries.margin}%) gives an asking price of ${format(result.price)}, rounded up to a whole cent.`;
        const originalYield = entries.recipeYield?.trim();
        const scale = originalYield && Number(originalYield) !== Number(entries.yield)
          ? ' × ' + entries.yield + ' ÷ ' + originalYield : '';
        const details = entries.ingredients.map((row,index) => [
          `${row.name.trim() || 'Ingredient '+(index+1)} · ${enteredMoney(row.price)} × ${row.used} ÷ ${row.size} ${row.unit}${scale}`,
          result.rows[index]
        ]);
        details.push([`${entries.minutes} min ÷ 60 × ${enteredMoney(entries.rate)} per hour${scale}`, result.labor]);
        details.push([`${entries.yield} pieces × ${enteredMoney(entries.packaging)} packaging`, result.packagingTotal]);
        if (entries.overhead?.trim()) {
          details.push(['Recipe overhead · ' + enteredMoney(entries.overhead) + scale, result.overheadTotal]);
        }
        showCosts(field('ingredient-costs'),details,format);
      }
      problem.hidden = true; problem.textContent = ''; breakdown.hidden = false;
      if (copyButton) copyButton.disabled = false;
    } catch (exception) {
      if (!(exception instanceof InputError)) throw exception;
      document.querySelectorAll('[data-result]').forEach(node => { node.textContent = '—'; });
      breakdown.hidden = true;
      if (copyButton) copyButton.disabled = true;
      problem.hidden = false; problem.textContent = exception.message;
      const invalid = field(exception.field);
      if (invalid?.id.endsWith('-rate') && invalid.closest('[data-template-line]') && !invalid.value.trim()) {
        problem.textContent = 'Price each template line or remove lines you do not need.';
      } else if (invalid) {
        invalid.setAttribute('aria-invalid','true');
        invalid.setAttribute('aria-describedby', 'calc-error');
      }
    }
  }

  copyButton?.addEventListener('click', async () => {
    if (copyButton.disabled) return;
    const version = displayedVersion;
    const rowText = [...document.querySelectorAll('.calc-rows > div, #ingredient-costs > div, #estimate-line-costs > div')].map(row =>
      row.querySelector('dt').textContent + ' — ' + row.querySelector('dd').textContent);
    const summary = [
      document.querySelector('.result-product').textContent + ' · ' + selectedCurrency(),
      field('result-heading').textContent + ' — ' + document.querySelector('.calc-total output').textContent,
      ...rowText, '', field('formula').textContent,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      if (version === displayedVersion) {
        manualCopy.hidden = true;
        copyFeedback.textContent = 'Breakdown copied.';
      }
    } catch {
      if (version !== displayedVersion) return;
      copyFeedback.textContent = 'Copy the breakdown below.';
      manualCopy.value = summary;
      manualCopy.hidden = false;
      manualCopy.focus();
      manualCopy.select();
    }
  });
  if (copyButton) field('calc-copy').hidden = false;

  const inputs = field('inputs');
  inputs.addEventListener('input',display);
  inputs.addEventListener('change',display);
  if (ingredients) {
    renumber();
    field('add-ingredient').addEventListener('click',() => {
      if (ingredientRows().length >= 25) return;
      ingredients.append(field('ingredient-template').content.cloneNode(true));
      renumber(); display(); ingredientRows().at(-1).querySelector('[data-name]').focus();
    });
    ingredients.addEventListener('click',event => {
      const remove = event.target.closest('[data-remove]');
      if (!remove || ingredientRows().length===1) return;
      const row = remove.closest('[data-ingredient]');
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove(); renumber(); display(); next.querySelector('[data-name]').focus();
    });
  }
  if (estimateLines) {
    const linesHeading = field('estimate-lines-heading');
    const linesNote = field('estimate-lines-note');
    const originalHeading = linesHeading.textContent;
    const originalNote = linesNote.textContent;
    const trades = routeParams.getAll('trade');
    const estimatePreset = presets.length===1 && trades.length===0
      ? Array.from(document.querySelectorAll('[data-estimate-preset], #estimate-preset')).find(template=>template.dataset.preset===presets[0])
      : null;
    const workedLines = estimatePreset ? JSON.parse(estimatePreset.dataset.lines) : null;
    field('estimate-extras').hidden = false;
    field('estimate-starter').hidden = false;

    function appendLine(item) {
      const row = field('estimate-line-template').content.firstElementChild.cloneNode(true);
      if (item) {
        if (item.rate === undefined) row.setAttribute('data-template-line','');
        row.querySelector('[data-estimate-name]').value = item.name;
        row.querySelector('[data-estimate-type]').value = item.kind;
        const [quantity,rate] = row.querySelectorAll('[data-value]');
        quantity.value = item.quantity ?? '1';
        rate.value = item.rate ?? '';
      }
      estimateLines.append(row);
      return row;
    }

    function prepareItemizedEstimate() {
      initialFields.forEach(([id]) => { field(id).value = id === 'tax' ? '' : '0'; });
      linesHeading.textContent = 'Line items';
      linesNote.textContent = 'Price each line. Remove any work or materials you do not need.';
    }

    function restoreWorkedEstimate() {
      prepareItemizedEstimate();
      exampleNote.textContent = estimatePreset.dataset.note;
      workedLines.forEach(appendLine);
    }

    function applyEstimateTemplate(option, focus) {
      const items = JSON.parse(option.dataset.items);
      const rows = estimateLineRows();
      const alreadyIncluded = new Set(rows.map(row => row.querySelector('[data-estimate-name]').value.trim().toLowerCase()));
      const additions = items.filter(item => !alreadyIncluded.has(item.name.toLowerCase()));
      if (additions.length === 0) {
        templateStatus.textContent = 'These template lines are already in your estimate.';
        return;
      }
      if (rows.length + additions.length > maximumEstimateLines) {
        templateStatus.textContent = 'Remove a line before adding this template. The limit is 20 lines.';
        return;
      }
      const untouchedExample = rows.length === 0 && initialFields.every(([id, value]) => field(id).value === value);
      if (untouchedExample) {
        prepareItemizedEstimate();
        exampleNote.textContent = option.textContent + ' estimate. Fill in your quantities and unit prices.';
      }
      const created = additions.map(appendLine);
      renumberEstimateLines();
      templateStatus.textContent = option.textContent + ' template added.';
      display();
      if (focus) created[0].querySelectorAll('[data-value]')[1].focus();
    }

    estimateTrade.addEventListener('change',() => {
      useEstimateTemplate.disabled = !estimateTrade.value;
      templateStatus.textContent = '';
    });
    useEstimateTemplate.addEventListener('click',() => {
      if (estimateTrade.value) applyEstimateTemplate(estimateTrade.selectedOptions[0],true);
    });
    if (workedLines) {
      field('result-heading').textContent = estimatePreset.dataset.title;
      const editLink = field('result').querySelector('.edit-inputs');
      editLink.href = '#estimate-lines-heading';
      editLink.textContent = 'Edit line items ↓';
      restoreWorkedEstimate();
      renumberEstimateLines();
    } else if (presets.length === 0 && trades.length === 1) {
      const requestedOption = Array.from(estimateTrade.options).find(option => option.value && option.value === trades[0]);
      if (requestedOption) {
        estimateTrade.value = requestedOption.value;
        useEstimateTemplate.disabled = false;
        applyEstimateTemplate(requestedOption,false);
      }
    }
    resetEstimate = () => {
      estimateTrade.value = '';
      useEstimateTemplate.disabled = true;
      templateStatus.textContent = '';
      estimateLines.replaceChildren();
      if (workedLines) {
        restoreWorkedEstimate();
      } else {
        linesHeading.textContent = originalHeading;
        linesNote.textContent = originalNote;
        exampleNote.textContent = initialExampleNote;
      }
      renumberEstimateLines();
    };
    addEstimateLine.addEventListener('click',() => {
      if (estimateLineRows().length >= maximumEstimateLines) return;
      const row = appendLine();
      renumberEstimateLines();
      display();
      row.querySelector('[data-estimate-name]').focus();
    });
    estimateLines.addEventListener('click',event => {
      const remove = event.target.closest('[data-estimate-remove]');
      if (!remove) return;
      const row = remove.closest('[data-estimate-line]');
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      renumberEstimateLines();
      display();
      (next?.querySelector('[data-estimate-name]') ?? addEstimateLine).focus();
    });
  }
  field('reset-example').addEventListener('click',() => {
    initialFields.forEach(([id,value]) => { field(id).value = value; });
    if (originalIngredients) {
      ingredients.replaceChildren(...Array.from(originalIngredients.children, row => row.cloneNode(true)));
      renumber();
    }
    resetEstimate?.();
    display();
  });
  display();
})();
