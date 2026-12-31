/** el('div.card', { onclick }, child, 'text') */
export function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('aria') || k === 'role') node.setAttribute(k.replace(/^aria([A-Z])/, (_, c) => `aria-${c.toLowerCase()}`), v);
    else if (k === 'style') node.style.cssText = v;
    else if (k === 'key') node.dataset.key = v; // see morph()
    else node[k] = v;
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

const HANDLERS = ['onclick', 'oninput', 'onchange', 'onpointerenter', 'onpointerleave', 'order'];
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && a.dataset?.key === b.dataset?.key;

/** Make `old` look like `next` by changing only what differs, so focus, scrolling and the button under a finger survive a redraw. Returns the node that ends up on the page. */
export function morph(old, next) {
  if (!same(old, next)) { old.replaceWith(next); return next; }
  if (old.nodeType !== 1) { if (old.data !== next.data) old.data = next.data; return old; }
  for (const { name } of [...old.attributes]) if (!next.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  for (const h of HANDLERS) if (old[h] !== next[h]) old[h] = next[h];
  const kids = [...next.childNodes];
  while (old.childNodes.length > kids.length) old.lastChild.remove();
  kids.forEach((k, i) => { const was = old.childNodes[i]; if (was) morph(was, k); else old.append(k); });
  return old;
}
