// Updates a section in place instead of rebuilding it, so transitions run and focus stays put.
function attrs(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === 'style' && a.matches('.card'))) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
}

function node(a, b) {
  const typed = a.tagName === 'INPUT' && a.type !== 'checkbox' && a === document.activeElement && a.value !== a.defaultValue;
  const sameValue = a.tagName === 'INPUT' && a.getAttribute('value') === b.getAttribute('value');
  attrs(a, b);
  if (a.closest('form')) { kids(a, b); return; } // half-filled forms keep what was typed
  if (a.tagName === 'INPUT') {
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked');
    else if (!(typed && sameValue)) a.value = b.getAttribute('value') ?? '';
  }
  kids(a, b);
  if (a.tagName === 'OPTION') a.selected = b.hasAttribute('selected');
  if (a.tagName === 'TEXTAREA' && a.readOnly) a.value = b.defaultValue;
}

function kids(a, b) {
  const next = [...b.childNodes];
  next.forEach((y, i) => {
    const x = a.childNodes[i];
    if (!x) a.append(y);
    else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.id ?? '') !== (y.id ?? '')) x.replaceWith(y);
    else if (x.nodeType === 1) node(x, y);
    else if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
  });
  while (a.childNodes.length > next.length) a.lastChild.remove();
}

export function morph(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  kids(el, t.content);
}
