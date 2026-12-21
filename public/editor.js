const byId = (id) => document.getElementById(id);
const form = document.querySelector('form');
const rows = byId('rows');
const statusBox = byId('status');
const currency = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
});
const euros = (cents) => currency.format(cents / 100);
let pending;
const preview = document.querySelector('dialog');
let previewUrl;
function busy(state) {
  for (const button of form.querySelectorAll('aside button'))
    button.disabled = state;
}
byId('close').onclick = () => preview.close();
preview.onclose = () => {
  preview.querySelector('iframe').removeAttribute('src');
  byId('download').removeAttribute('href');
  URL.revokeObjectURL(previewUrl);
};
async function generatePdf(body, controller) {
  const response = await fetch(byId('generate').dataset.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: controller.signal,
  });
  if (!response.ok) {
    const data = await response.json();
    if (data.issues) {
      showErrors(data.issues);
      return;
    }
    throw Error(data.error || 'Unable to create the PDF.');
  }
  const blob = await response.blob();
  if (controller.signal.aborted) return;
  previewUrl = URL.createObjectURL(blob);
  byId('download').href = previewUrl;
  preview.querySelector('iframe').src =
    '/preview.html#' + encodeURIComponent(previewUrl);
  preview.showModal();
  statusBox.textContent = 'PDF ready';
}
byId('original').onclick = async () => {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  busy(true);
  statusBox.textContent = 'Loading original…';
  try {
    await generatePdf({}, controller);
  } catch (error) {
    if (!controller.signal.aborted) statusBox.textContent = error.message;
  } finally {
    if (pending === controller) busy(false);
  }
};

function resetResults() {
  pending?.abort();
  byId('count').textContent = String(rows.childElementCount);
  statusBox.className = '';
  busy(false);
  form.querySelectorAll('small').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid]').forEach((el) => {
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
  });
  ['income', 'expense', 'closing'].forEach(
    (id) => (byId(id).textContent = '—'),
  );
  Array.from(rows.children).forEach((row, i) => {
    const [date, name, amount] = row.querySelectorAll('input');
    row.querySelector('strong').textContent = [
      i + 1,
      date.value,
      name.value || 'New transaction',
      amount.value ? currency.format(amount.valueAsNumber) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    row.querySelector('output').textContent = '';
    row
      .querySelector('button:not(.toggle)')
      .setAttribute('aria-label', 'Remove transaction ' + (i + 1));
  });
  statusBox.textContent = 'Calculate to update the balances.';
}
function addRow(values = {}, bulk = false) {
  const row = byId('row').content.firstElementChild.cloneNode(true);
  for (const field of row.querySelectorAll('input'))
    field.value = values[field.name] ?? '';
  const toggle = row.querySelector('.toggle');
  const expand = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    row.querySelector('.grid').hidden = !open;
  };
  expand(!bulk);
  toggle.onclick = () =>
    expand(toggle.getAttribute('aria-expanded') !== 'true');
  row.addEventListener('invalid', () => expand(true), true);
  row.querySelector('button:not(.toggle)').onclick = () => {
    row.remove();
    resetResults();
    byId('add').focus();
  };
  rows.append(row);
  if (!bulk) resetResults();
  return row;
}
byId('add').onclick = () => addRow().querySelector('input').focus();
const control = (name) => form.elements.namedItem(name);
function syncHeading() {
  const date = control('period.from').valueAsDate;
  control('monthHeading').value = date
    ? new Intl.DateTimeFormat('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date)
    : '';
}
form.oninput = (event) => {
  if (event.target === control('period.from')) syncHeading();
  resetResults();
};

function readStatement() {
  const field = (name) => form.elements.namedItem(name).value;
  return {
    monthHeading: control('monthHeading').value,
    holder: {
      prefix: field('holder.prefix'),
      firstName: field('holder.firstName'),
      lastName: field('holder.lastName'),
    },
    address: field('address')
      .split(/\r?\n/)
      .filter((line) => line.trim()),
    period: { from: field('period.from'), to: field('period.to') },
    iban: field('iban'),
    bic: field('bic'),
    statementNo: field('statementNo'),
    openingBalance: Number(field('openingBalance')),
    transactions: Array.from(rows.children, (row) =>
      Object.fromEntries(
        Array.from(row.querySelectorAll('input'), (el) => [
          el.name,
          el.type === 'number' ? el.valueAsNumber : el.value,
        ]),
      ),
    ),
  };
}

function showErrors(issues) {
  let first;
  for (const { path, message } of issues) {
    const [group, index, name] = path;
    const field =
      group === 'transactions'
        ? Array.from(
            rows.children[index]?.querySelectorAll('input') ?? [],
          ).find((el) => el.name === name)
        : form.elements.namedItem(
            group === 'address' ? 'address' : path.join('.'),
          );
    if (!field) {
      statusBox.textContent = message;
      continue;
    }
    const toggle = field.closest('article')?.querySelector('.toggle');
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
    if (field.hasAttribute('aria-invalid')) continue;
    const hint = document.createElement('small');
    hint.textContent = message;
    hint.id = 'error-' + path.join('-');
    field.after(hint);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', hint.id);
    first ??= field;
  }
  if (first) {
    statusBox.textContent = 'Check the highlighted fields.';
    first.focus();
  }
}

form.onsubmit = async (event) => {
  event.preventDefault();
  resetResults();
  const controller = new AbortController();
  pending = controller;
  busy(true);
  statusBox.textContent = 'Calculating…';
  try {
    const body = readStatement();
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (data.issues) {
      showErrors(data.issues);
      return;
    }
    if (!response.ok)
      throw Error(data.error || 'Unable to calculate balances.');
    byId('income').textContent = euros(data.totalInCents);
    byId('expense').textContent = euros(data.totalOutCents);
    byId('closing').textContent = euros(data.closingBalanceCents);
    data.runningBalancesCents.forEach(
      (value, i) =>
        (rows.children[i].querySelector('output').textContent =
          'Balance ' + euros(value)),
    );
    statusBox.className = 'success';
    statusBox.textContent = 'Balances updated';
    if (event.submitter === byId('generate')) {
      statusBox.className = '';
      statusBox.textContent = 'Generating PDF…';
      await generatePdf(body, controller);
    }
  } catch (error) {
    if (!controller.signal.aborted) statusBox.textContent = error.message;
  } finally {
    if (pending === controller) busy(false);
  }
};

byId('clear').onclick = () => {
  if (
    !rows.childElementCount ||
    !confirm('Remove all transactions from this draft?')
  )
    return;
  rows.replaceChildren();
  resetResults();
  byId('add').focus();
};
async function restore(initial = false) {
  if (!initial && !confirm('Replace your edits with the original statement?'))
    return;
  pending?.abort();
  form.inert = true;
  byId('notice').textContent = 'Loading statement…';
  try {
    const response = await fetch('/api/statements/defaults', {
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(data.error || 'Unable to load original data.');
    for (const group of ['holder', 'period']) {
      for (const [key, value] of Object.entries(data[group]))
        control(group + '.' + key).value = value;
    }
    for (const key of ['iban', 'bic', 'statementNo', 'openingBalance'])
      control(key).value = data[key];
    control('address').value = data.address.join('\n');
    syncHeading();
    rows.replaceChildren();
    data.transactions.forEach((tx) => addRow(tx, true));
    byId('notice').textContent = '';
  } catch (error) {
    byId('notice').textContent =
      'Original unavailable. ' +
      error.message +
      ' Use Restore original to retry.';
    if (!initial) return;
  } finally {
    form.inert = false;
  }
  form.requestSubmit();
}
byId('restore').onclick = () => restore();
restore(true);
