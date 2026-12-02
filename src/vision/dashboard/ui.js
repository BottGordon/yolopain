export const $ = (id) => document.getElementById(id);
export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function saveBlob(value, name, type = 'application/json') {
  const a = document.createElement('a'),
    url = URL.createObjectURL(
      value instanceof Blob
        ? value
        : new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type }),
    );
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export function shortDate(value) {
  return value
    ? new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Unknown date';
}
export function setText(id, value) {
  const node = $(id);
  if (node && node.textContent !== String(value)) node.textContent = String(value);
}
export function details(label, ...nodes) {
  const d = el('details', null, 'workspaceDetails');
  d.append(el('summary', label), ...nodes);
  return d;
}
