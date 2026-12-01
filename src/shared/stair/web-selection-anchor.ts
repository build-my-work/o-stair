export const WEB_ANCHOR_LIMIT = 72

export type WebSelectionAnchor = { prefix: string; suffix: string }

/** Evaluated inside the browser frame that owns the selection. */
export const webSelectionAnchorScript = String.raw`(range) => {
  const editable = (node) => node.parentElement?.isContentEditable || node.parentElement?.closest("input, textarea, select");
  if (editable(range.startContainer) || editable(range.endContainer)) return undefined;
  const isInline = (element) => {
    const { display, visibility } = getComputedStyle(element);
    return element.localName !== "br" &&
      visibility === "visible" &&
      (display === "inline" || display === "contents");
  };
  const adjacent = (node, offset, before) => {
    if (node.nodeType !== Node.TEXT_NODE) return "";
    const limit = ${WEB_ANCHOR_LIMIT} + 1;
    const maxVisitedNodes = 64;
    let text = before
      ? node.data.slice(Math.max(0, offset - limit), offset)
      : node.data.slice(offset, offset + limit);
    let current = node;
    let visited = 0;
    // A context term has to match within one block, even when it spans inline markup.
    for (; current && text.length < limit && visited < maxVisitedNodes; visited++) {
      const sibling = before ? current.previousSibling : current.nextSibling;
      if (!sibling) {
        current = current.parentElement;
        if (!current || !isInline(current)) break;
        continue;
      }
      current = sibling;
      while (current.nodeType === Node.ELEMENT_NODE) {
        if (!isInline(current) || ++visited >= maxVisitedNodes) {
          current = null;
          break;
        }
        const child = before ? current.lastChild : current.firstChild;
        if (!child) break;
        current = child;
      }
      if (current?.nodeType === Node.TEXT_NODE) {
        const remaining = limit - text.length;
        text = before ? current.data.slice(-remaining) + text : text + current.data.slice(0, remaining);
      }
    }
    if (text.length > 0 && (text.length === limit || visited >= maxVisitedNodes)) {
      const words = new Intl.Segmenter(undefined, { granularity: "word" }).segment(text);
      const edge = words.containing(before ? 0 : text.length - 1);
      if (edge) text = before ? text.slice(edge.segment.length) : text.slice(0, edge.index);
    }
    return text.trim().replace(/\s+/gu, " ");
  };
  const prefix = adjacent(range.startContainer, range.startOffset, true);
  const suffix = adjacent(range.endContainer, range.endOffset, false);
  return prefix || suffix ? { prefix, suffix } : undefined;
}`

export function readWebSelectionAnchor(value: unknown): WebSelectionAnchor | undefined {
  if (
    typeof value === 'object' &&
    value !== null &&
    Object.keys(value).length === 2 &&
    'prefix' in value &&
    typeof value.prefix === 'string' &&
    value.prefix.length <= WEB_ANCHOR_LIMIT &&
    'suffix' in value &&
    typeof value.suffix === 'string' &&
    value.suffix.length <= WEB_ANCHOR_LIMIT &&
    (value.prefix || value.suffix)
  ) {
    return { prefix: value.prefix, suffix: value.suffix }
  }
  return undefined
}
