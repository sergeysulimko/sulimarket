import valueParser from 'postcss-value-parser';

export const viewportMessage = '10.18: use svh, dvh or lvh for viewport height.';
export const opacityMessage = '1.19: use a semantic color for the state or opacity 0 or 1 for visibility.';
export const strokeMessage = '5.9: use --hairline, --icon-stroke, --chart-stroke or the product icon adapter.';

export function hasViewportHeight(value) {
  let found = false;
  valueParser(value).walk(node => {
    if (node.type === 'word' && valueParser.unit(node.value)?.unit?.toLowerCase() === 'vh') found = true;
    if (node.type === 'function' && node.value.toLowerCase() === 'url') return false;
  });
  return found;
}

export function isAllowedOpacity(value) {
  if (typeof value === 'number') return value === 0 || value === 1;
  const nodes = valueParser(value).nodes.filter(node => node.type !== 'space' && node.type !== 'comment');
  if (nodes.length !== 1) return false;
  const [node] = nodes;
  if (node.type === 'function') return node.value.toLowerCase() === 'var' && !node.unclosed;
  if (node.type !== 'word') return false;
  const parsed = valueParser.unit(node.value);
  return parsed && parsed.unit === '' && [0, 1].includes(Number(parsed.number));
}

// 3.7: the language's scroll windows (design-language/base/scroll.css). A rule on one of these classes is the window
// itself; a product names its own door to the window with the `scrollWindows` option.
export const scrollWindowClasses = [
  'ed-scroll', 'ed-table-scroll', 'xs-bscroll', 'ed-page-scroll', 'ed-side-pane-body', 'ed-app-sidebar-nav',
  'ed-nav-pane-list', 'ed-table-column-list', 'ed-tab-overflow-menu', 'page-frame-body', 'ed-dialog-body',
];
export const scrollBlockMessage = '3.7: hold the bar\'s place before it comes (scrollbar-gutter: stable) or use the language window (.ed-scroll, ScrollWindow).';
export const scrollInlineMessage = '3.7: a sideways bar takes no height - use the language window (.ed-scroll data-ed-scroll="inline" or "both", ScrollWindow axis).';
const scrolling = /^(?:auto|scroll)$/i;

/**
 * Axes a declaration block makes scrollable, from its overflow declarations in source order (a later one wins).
 * An axis no declaration names counts as not declared: "overflow-x: auto" alone declares a sideways window.
 * @param {Array<[string, string]>} declarations lower-case property and value
 */
export function scrollAxes(declarations) {
  let inline = '';
  let block = '';
  for (const [prop, value] of declarations) {
    if (prop === 'overflow') {
      const [first, second = first] = value.trim().split(/\s+/);
      [inline, block] = [first, second];
    } else if (prop === 'overflow-x' || prop === 'overflow-inline') inline = value.trim();
    else if (prop === 'overflow-y' || prop === 'overflow-block') block = value.trim();
  }
  return { inline: scrolling.test(inline), block: scrolling.test(block) };
}
