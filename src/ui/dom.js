/** el('div.card', { onclick }, child, 'text') */
export function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('aria') || k === 'role') node.setAttribute(k.replace(/^aria([A-Z])/, (_, c) => `aria-${c.toLowerCase()}`), v);
    else if (k === 'style') node.style.cssText = v;
    else node[k] = v;
  }
  node.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}
