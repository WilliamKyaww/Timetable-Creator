// Tiny HTML templating helper.
//
//   el.innerHTML = html`<h1>${title}</h1>`;
//
// Every interpolated value is escaped unless it is itself the result of `html`
// or explicitly wrapped with `raw()`. Arrays are joined, and null/undefined/false
// render as nothing, which keeps conditional markup terse:
//
//   html`${isDone && html`<span>Done</span>`}`

class SafeHtml {
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

export function raw(value) {
  return new SafeHtml(String(value ?? ''));
}

function renderValue(value) {
  if (value == null || value === false || value === true) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(renderValue).join('');
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i += 1) {
    out += renderValue(values[i]) + strings[i + 1];
  }
  return new SafeHtml(out);
}

/** Builds a class attribute value from a mix of strings and {className: condition} objects. */
export function classNames(...parts) {
  const names = [];
  for (const part of parts) {
    if (!part) continue;
    if (typeof part === 'string') names.push(part);
    else Object.entries(part).forEach(([name, on]) => on && names.push(name));
  }
  return names.join(' ');
}
