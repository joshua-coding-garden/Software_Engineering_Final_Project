(() => {
  const dialog = document.getElementById('reservation-wheel');
  if (typeof dialog?.showModal !== 'function') return;

  const title = dialog.querySelector('h2');
  const columns = dialog.querySelector('.reservation-wheel-columns');
  const pad = number => String(number).padStart(2, '0');
  const range = (first, last) => Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  });
  let current;
  let wheels = [];

  function dateParts() {
    return Object.fromEntries(formatter.formatToParts(new Date()).map(part => [part.type, Number(part.value)]));
  }

  function monthDays(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function setOptions(wheel, values, value) {
    wheel.values = values;
    wheel.rows = values.map((number, index) => {
      const option = document.createElement('span');
      option.id = `${wheel.list.id}-${number}`;
      option.dataset.index = index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = pad(number);
      return option;
    });
    wheel.list.replaceChildren(...wheel.rows);
    wheel.index = -1;
    scrollToIndex(wheel, values.indexOf(value));
  }

  function scrollToIndex(wheel, index) {
    const next = Math.max(0, Math.min(index, wheel.rows.length - 1));
    wheel.list.scrollTop = next * wheel.rows[0].offsetHeight;
    highlight(wheel, next);
  }

  function highlight(wheel, index) {
    wheel.rows[wheel.index]?.setAttribute('aria-selected', 'false');
    wheel.rows[index].setAttribute('aria-selected', 'true');
    wheel.list.setAttribute('aria-activedescendant', wheel.rows[index].id);
    wheel.index = index;
  }

  function currentIndex(wheel) {
    return Math.max(0, Math.min(wheel.rows.length - 1,
      Math.round(wheel.list.scrollTop / wheel.rows[0].offsetHeight)));
  }

  function selected(wheel) {
    return wheel.values[currentIndex(wheel)];
  }

  function updateDays() {
    if (wheels.length !== 3) return;
    const [year, month, day] = wheels;
    const count = monthDays(selected(year), selected(month));
    if (day.values.length !== count) setOptions(day, range(1, count), Math.min(selected(day), count));
  }

  function createWheel(labels) {
    const section = document.createElement('div');
    const caption = document.createElement('div');
    caption.className = 'reservation-wheel-caption';
    caption.innerHTML = bi(...labels);

    const list = document.createElement('div');
    list.id = `reservation-wheel-list-${labels[1].toLowerCase()}`;
    list.className = 'reservation-wheel-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', labels.join(' / '));
    list.tabIndex = 0;

    const frame = document.createElement('div');
    frame.className = 'reservation-wheel-frame';
    frame.append(list);
    section.append(caption, frame);
    columns.append(section);

    const wheel = { list };
    list.addEventListener('scroll', () => {
      if (!dialog.open) return;
      const index = currentIndex(wheel);
      if (index === wheel.index) return;
      highlight(wheel, index);
      updateDays();
    });
    list.addEventListener('click', event => {
      const row = event.target.closest('[data-index]');
      if (!row) return;
      scrollToIndex(wheel, Number(row.dataset.index));
      updateDays();
    });
    list.addEventListener('keydown', event => {
      const index = currentIndex(wheel);
      const next = { ArrowUp: index - 1, ArrowDown: index + 1, PageUp: index - 5,
        PageDown: index + 5, Home: 0, End: wheel.rows.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      scrollToIndex(wheel, next);
      updateDays();
    });
    return wheel;
  }

  function open(input, label) {
    const now = dateParts();
    const date = input.type === 'date';
    current = input;
    title.innerHTML = label.innerHTML;
    columns.replaceChildren();
    wheels = (date ? [['年', 'Year'], ['月', 'Month'], ['日', 'Day']] : [['小時', 'Hour'], ['分鐘', 'Minute']])
      .map(createWheel);
    dialog.showModal();
    if (date) {
      const [year, month, day] = input.value ? input.value.split('-').map(Number) : [now.year, now.month, now.day];
      const firstYear = Math.max(1, Math.min(now.year, year) - 1, year - 100);
      setOptions(wheels[0], range(firstYear, Math.min(9999, firstYear + 101)), year);
      setOptions(wheels[1], range(1, 12), month);
      setOptions(wheels[2], range(1, monthDays(year, month)), day);
    } else {
      const start = document.getElementById('start_time').value;
      const [hour, minute] = (input.value || start || `${now.hour}:${now.minute}`).split(':').map(Number);
      const defaultEnd = input.id === 'end_time' && !input.value && start;
      setOptions(wheels[0], range(0, 23), defaultEnd ? Math.min(hour + 1, 23) : hour);
      setOptions(wheels[1], range(0, 59), minute);
    }
    wheels[0].list.focus({ preventScroll: true });
  }

  dialog.querySelector('form').addEventListener('submit', event => {
    if (event.submitter?.value !== 'confirm' || !current) return;
    updateDays();
    const separator = current.type === 'date' ? '-' : ':';
    const values = wheels.map(wheel => pad(selected(wheel)));
    if (current.type === 'date') values[0] = values[0].padStart(4, '0');
    current.value = values.join(separator);
    current.dispatchEvent(new Event('input', { bubbles: true }));
    current.dispatchEvent(new Event('change', { bubbles: true }));
  });

  document.querySelectorAll('[data-reservation-wheel]').forEach(input => {
    const label = input.labels[0];
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.id = `${input.id}-wheel-trigger`;
    trigger.className = 'reservation-wheel-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    label.id = `${input.id}-wheel-label`;
    label.htmlFor = trigger.id;
    const value = document.createElement('span');
    value.id = `${input.id}-wheel-value`;
    const arrow = document.createElement('span');
    arrow.className = 'site-chevron';
    arrow.setAttribute('aria-hidden', 'true');
    trigger.append(value, arrow);
    trigger.setAttribute('aria-labelledby', `${label.id} ${value.id}`);

    function update() {
      value.innerHTML = input.value ? '' : input.type === 'date' ? bi('選擇日期', 'Select date') : bi('選擇時間', 'Select time');
      if (input.value) {
        value.textContent = input.type === 'time' ? input.value.slice(0, 5) : input.value;
        trigger.removeAttribute('aria-invalid');
      }
    }

    input.hidden = true;
    input.after(trigger);
    trigger.addEventListener('click', () => open(input, label));
    input.addEventListener('input', update);
    input.addEventListener('invalid', event => {
      event.preventDefault();
      trigger.setAttribute('aria-invalid', 'true');
      const firstInvalid = Array.from(input.form.elements).find(field => field.validity && !field.validity.valid);
      if (firstInvalid === input && !dialog.open) open(input, label);
    });
    update();
  });
})();
