type Attrs = Record<string, string | number | boolean | undefined | ((e: never) => void)>;

/** Tiny DOM builder: `on*` attributes are listeners; no innerHTML anywhere (documents never become markup). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.filter((x): x is Node | string => x !== null && x !== false));
  return el;
}
