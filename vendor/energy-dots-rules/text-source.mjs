import parser from '@typescript-eslint/parser';
import ts from 'typescript';

const controls = {
  button: ['button', 'ed-button', 'Button', 'IconButton', 'AlertDialogAction', 'AlertDialogCancel'],
  badge: ['Badge', 'Chip', 'Tag', 'StatusLabel', 'FilterTag'],
  tab: ['TabsTrigger', 'SegmentedControlItem', 'ToggleGroupItem', 'NavTab'],
  menuItem: ['DropdownMenuItem', 'DropdownMenuCheckboxItem', 'DropdownMenuRadioItem',
    'DropdownMenuSubTrigger', 'ContextMenuItem', 'ContextMenuCheckboxItem', 'ContextMenuRadioItem',
    'ContextMenuSubTrigger', 'CommandItem'],
  tableHeader: ['th', 'TableHead', 'TableHeadCell'],
  cell: ['td', 'TableCell'],
  link: ['a', 'Link', 'TextLink', 'RegistryLink', 'BreadcrumbLink'],
};
const roles = { button: 'button', tab: 'tab', menuitem: 'menuItem', menuitemcheckbox: 'menuItem',
  menuitemradio: 'menuItem', columnheader: 'tableHeader', cell: 'cell', link: 'link' };
const inlineTags = new Set(['span', 'strong', 'b', 'em', 'i', 'small', 'sub', 'sup', 'abbr', 'mark', 'bdi']);
const nonProse = new Set(['code', 'kbd', 'samp', 'pre', 'script', 'style', 'svg', 'textarea']);
const textProps = new Set(['aria-label', 'aria-description', 'alt', 'title', 'placeholder']);
const controlProps = new Set(['label', 'text', 'children']);
const localePart = /^[a-z]{2}(?:-[a-zA-Z0-9]{2,8})*$/;

export function sourceLocale(file) {
  const parts = file.split(/[/.\\]/);
  const name = parts.at(-2);
  if (localePart.test(name) && name !== 'ui') return name;
  const folder = parts.at(-3);
  if (localePart.test(folder) && folder !== 'ui') return folder;
}

function visit(node, keys, enter) {
  if (!node || enter(node) === false) return;
  for (const key of keys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) visit(item, keys, enter);
    } else {
      visit(child, keys, enter);
    }
  }
}

const jsxName = node => node?.name ?? node?.property?.name;
const staticString = node => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'JSXExpressionContainer') return staticString(node.expression);
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
};
const jsxText = value => {
  // JSX folds source indentation and line ends, while preserving spaces within a rendered line.
  const lines = value.replace(/\r\n?/g, '\n').split('\n').map(line => line.replace(/\t/g, ' '));
  return lines.map((line, index) => {
    if (index > 0) line = line.replace(/^ +/, '');
    if (index < lines.length - 1) line = line.replace(/ +$/, '');
    return line;
  }).filter(Boolean).join(' ');
};
const attr = (node, name) => node.openingElement?.attributes.find(prop => prop.name?.name === name);
const attrText = (node, name) => staticString(attr(node, name)?.value);
const enabled = (node, name) => {
  const prop = attr(node, name);
  return Boolean(prop && (!prop.value || prop.value.expression?.value === true || prop.value.value === 'true'));
};
const screenReaderOnly = node => (attrText(node, 'className') ?? '').split(/\s+/).includes('sr-only');

function jsxEntry(children, consumed) {
  const pieces = [];
  for (const child of children) {
    if (child.type === 'JSXText') {
      pieces.push(jsxText(child.value));
    } else if (child.type === 'JSXExpressionContainer' && child.expression.type === 'JSXEmptyExpression') {
      continue;
    } else if (child.type === 'JSXElement' && enabled(child, 'aria-hidden')) {
      consumed.add(child);
    } else if (child.type === 'JSXElement' && screenReaderOnly(child)) {
      // The accessible side note is its own text, outside the visible label.
      continue;
    } else if (child.type === 'JSXElement' && jsxName(child.openingElement.name) === 'br') {
      pieces.push('\n');
    } else if (child.type === 'JSXFragment' ||
      (child.type === 'JSXElement' && inlineTags.has(jsxName(child.openingElement.name)) &&
        !attr(child, 'lang') && !attr(child, 'role'))) {
      const nested = jsxEntry(child.children, consumed);
      if (nested === undefined) return;
      consumed.add(child);
      pieces.push(nested);
    } else {
      const value = staticString(child);
      if (value === undefined) return;
      pieces.push(value);
    }
  }
  return pieces.join('');
}

export function jsxEntries(source, file, { locale, components = {} } = {}, parsed) {
  const { ast, visitorKeys } = parsed ?? parser.parseForESLint(source, { filePath: file, jsx: true });
  const byComponent = new Map([
    ...Object.entries(controls).flatMap(([role, names]) => names.map(name => [name, role])),
    ...Object.entries(components).flatMap(([role, names]) => names.map(name => [name, role])),
  ]);
  const entries = [];
  const consumed = new Set();
  const parents = [];
  function walk(node, lang) {
    if (node.type !== 'JSXElement' && node.type !== 'JSXFragment') return;
    const name = jsxName(node.openingElement?.name);
    if (nonProse.has(name) || enabled(node, 'aria-hidden')) return false;
    const language = attrText(node, 'lang') ?? lang;
    const role = roles[attrText(node, 'role')] ?? byComponent.get(name);
    const multiline = enabled(node, 'wrap') || attrText(node, 'data-wrap') === 'true';
    const add = (value, at, place = role) => {
      const attribute = at.type === 'JSXAttribute' ? at.name.name : undefined;
      if (value?.trim()) entries.push({ text: value.trim(), file, line: at.loc.start.line,
        role: place, locale: language, multiline, attribute });
    };
    if (!consumed.has(node)) {
      const group = new Set();
      const value = jsxEntry(node.children, group);
      if (value !== undefined) {
        add(value, node, role);
        for (const child of group) consumed.add(child);
      } else {
        for (const child of node.children) {
          // A dynamic label has no known total length or line edge. Its literal fragments still get prose checks.
          const text = child.type === 'JSXText' ? jsxText(child.value) : staticString(child);
          add(text, child, 'fragment');
        }
      }
    }
    for (const prop of node.openingElement?.attributes ?? []) {
      const key = prop.name?.name;
      if (name === 'EmptyState' && key === 'title') {
        add(staticString(prop.value), prop, attr(node, 'error') ? 'copy' : 'emptyTitle');
      } else if (name === 'EmptyState' && key === 'description') add(staticString(prop.value), prop, 'data');
      else if (role === 'cell' && key === 'label') add(staticString(prop.value), prop, 'tableHeader');
      else if ((role === 'button' || role === 'link') && key === 'aria-label') {
        add(staticString(prop.value), prop, role === 'button' ? 'buttonName' : 'linkName');
      }
      else if (role && controlProps.has(key)) add(staticString(prop.value), prop, role);
      else if (textProps.has(key)) add(staticString(prop.value), prop, 'copy');
    }
    parents.push({ end: node.range[1], language });
  }
  visit(ast, visitorKeys, node => {
    while (parents.length && parents.at(-1).end <= node.range[0]) parents.pop();
    return walk(node, parents.at(-1)?.language ?? locale ?? sourceLocale(file));
  });
  return entries;
}

function dictionaryRole(parts, fields) {
  const key = parts.join('.');
  if (Object.hasOwn(fields, key)) return fields[key];
  if (/(?:^|[._-])(?:expand|disclosure)(?:[._-]|$)/i.test(key)) return;
  const segments = parts.flatMap(part => part.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[._-]/));
  const end = segments.at(-1);
  if (['note', 'description', 'body', 'hint', 'help', 'tooltip', 'url', 'href'].includes(end)) return;
  if (end === 'title' && segments.includes('empty')) return 'emptyTitle';
  if (segments.includes('button') || segments.includes('buttons') || segments.includes('btn') || segments.includes('cta') ||
    (end === 'action' && segments.includes('feedback'))) return 'button';
  if (end === 'label' || end === 'title' || segments.length === 1 ||
    ['link', 'anchor', 'badge', 'chip', 'tab', 'header', 'item'].includes(end)) {
    if (segments.some(part => part === 'link' || part === 'anchor')) return 'link';
    if (segments.includes('badge') || segments.includes('chip')) return 'badge';
    if (segments.includes('tab')) return 'tab';
    if (segments.includes('header') && segments.some(part => part === 'table' || part === 'column')) return 'tableHeader';
    if (segments.includes('menu') && segments.includes('item')) return 'menuItem';
  }
}

export function dictionaryEntries(source, file, { locale = sourceLocale(file), fields = {} } = {}) {
  const entries = [];
  const add = (value, parts, line) => {
    if (!value?.trim()) return;
    entries.push({ text: value.trim(), file, line, locale, role: dictionaryRole(parts, fields) });
  };
  if (file.endsWith('.json')) {
    const ast = ts.parseJsonText(file, source);
    if (ast.parseDiagnostics.length) {
      throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(ast.parseDiagnostics[0].messageText, '\n')}`);
    }
    function read(node, parts) {
      if (ts.isStringLiteral(node)) {
        add(node.text, parts, ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1);
      } else if (ts.isObjectLiteralExpression(node)) {
        for (const property of node.properties) read(property.initializer, [...parts, property.name.text]);
      } else if (ts.isArrayLiteralExpression(node)) {
        node.elements.forEach((element, index) => read(element, [...parts, String(index)]));
      }
    }
    read(ast.statements[0].expression, []);
  } else {
    const { ast, visitorKeys } = parser.parseForESLint(source, { filePath: file });
    const paths = new WeakMap();
    visit(ast, visitorKeys, node => {
      if (node.type !== 'ObjectExpression' && node.type !== 'ArrayExpression') return;
      const parts = paths.get(node) ?? [];
      const members = node.properties ?? node.elements;
      members.forEach((member, index) => {
        if (!member || member.type === 'SpreadElement') return;
        const key = member.key ? staticString(member.key) ?? member.key.name : String(index);
        if (key === undefined) return;
        const value = member.key ? member.value : member;
        const next = [...parts, key];
        paths.set(value, next);
        add(staticString(value), next, value.loc.start.line);
      });
    });
  }
  return entries;
}
