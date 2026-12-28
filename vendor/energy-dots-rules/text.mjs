import { lintText } from '@vale-cli/vale';
import { glob, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dictionaryEntries, sourceLocale } from './text-source.mjs';
import ruleMap from './rule-map.json' with { type: 'json' };

const { textRules, valeRules } = ruleMap;
const valeConfig = fileURLToPath(new URL('./vale/interface.ini', import.meta.url));
const dictionaryFiles = [
  '**/{i18n,messages,locales,dictionaries}/**/*.{json,ts,js,mjs}',
  '**/{messages,translations}.{json,ts,js,mjs}',
];
const dictionaryIgnores = ['**/node_modules/**', '**/.*/**', '**/{dist,out,build,coverage,vendor,generated}/**',
  '**/*.{test,spec,generated,d}.ts', '**/{test,tests,fixtures}/**'];
const budget = { button: 3, menuItem: 3, tableHeader: 2, dataTag: 2 };
const shortLabel = new Set([...Object.keys(budget), 'badge', 'tab', 'emptyTitle']);
const dataRoles = new Set(['cell', 'tableHeader', 'badge', 'dataTag', 'tab', 'menuItem', 'data']);
const nonbreaking = ['\u00a0', '\u202f'];
const placeholder = /\{[\w.-]+\}/g;
const cyrillic = /\p{Script=Cyrillic}/u;
const russianUnits = ['м', 'мм', 'см', 'км', 'км/ч', 'м/с', 'м²', 'м³', 'г', 'кг', 'мг', 'т', 'л', 'мл',
  'с', 'мс', 'мин', 'ч', 'дн', 'руб', 'р', '₽', 'млн', 'млрд', 'тыс', 'шт', 'Вт', 'кВт', 'кВт·ч',
  'кВт⋅ч', 'В', 'А', 'Гц', 'МГц', 'ГГц', 'Б', 'КБ', 'МБ', 'ГБ', 'ТБ', 'ГБ/с', '°C', '°С', 'л. с.',
  'Мбит/с', 'Кбит/с', 'Гбит/с', 'ms', 's', 'Hz', 'kHz', 'MHz', 'GHz', 'W', 'kW', 'Wh', 'kWh', 'km', 'km/h',
  'kg', 'GB', 'MB', 'TB', 'px'];
const segmenters = new Map();
const insert = '\uE000';

function wordCount(value, locale) {
  const text = value.replace(placeholder, ' 0 ');
  if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(text)) {
    // Whitespace separates words in these scripts. A number, hyphenated word or technical abbreviation is one.
    return text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
  }
  const key = locale ?? 'und';
  if (!segmenters.has(key)) segmenters.set(key, new Intl.Segmenter(key, { granularity: 'word' }));
  return [...segmenters.get(key).segment(text)].filter(word => word.isWordLike).length;
}

function formatRules({ decimal = ',', groupSpaces = ['\u202f'], unitSpaces = nonbreaking,
  percentSpace = '', shortWordSpaces = nonbreaking, units = russianUnits } = {}) {
  const alternation = units.map(unit => RegExp.escape(unit)).join('|');
  const number = String.raw`\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?`;
  const quantity = String.raw`(?<![\p{L}\p{N}._/-])(?:[+−-])?(?:${number}(?:[-–−]${number})?|${insert})`;
  const unitAfterNumber = new RegExp(String.raw`${quantity}([ \t\u00a0\u202f]*)(${alternation})(?![\p{L}\p{N}/-])`, 'gu');
  const ratio = new RegExp(String.raw`${quantity}([ \t\u00a0\u202f]*)(?:%|×(?![ \u00a0\u202f]*[\p{L}\p{N}${insert}]))`, 'gu');
  const unitAfterMillions = /(?<=[\d\uE000][ \u00a0\u202f](?:тыс|млн|млрд)\.?)([ \t\u00a0\u202f]+)(?:руб|р|₽)(?![\p{L}\p{N}])/gu;
  const shortWord = /(?<![\p{L}\p{N}.-])(?:в|к|с|у|о|и|а)([ \t\u00a0\u202f]+)(?=[«"„“]?[\p{L}\p{N}\uE000])/giu;
  const group = /(?<=\d)([ \t\u00a0\u202f])(?=\d{3}(?![\p{L}\p{N}/:-]))/gu;
  const acceptedGroup = new Set(groupSpaces);
  const acceptedUnit = new Set(unitSpaces);
  const acceptedShort = new Set(shortWordSpaces);
  const acceptedRatio = new Set([percentSpace]);
  const wrongDecimal = decimal === ',' ? '.' : ',';
  const wrongDecimalPattern = new RegExp(`\\d${RegExp.escape(wrongDecimal)}\\d`);
  const hasSpace = (text, regex, spaces, skip = () => false) =>
    [...text.matchAll(regex)].some(match => !spaces.has(match[1]) && !skip(match));
  return (value, russian) => {
    const text = value.replace(placeholder, insert);
    const plainNumber = text.match(/^[+−-]?(\d+(?:[.,]\d+)?)\s*(?:%|×)?$/u)?.[1];
    const decimalWithUnit = [...text.matchAll(unitAfterNumber), ...text.matchAll(ratio)].some(match =>
      wrongDecimalPattern.test(match[0]));
    return {
      format: russian && ((plainNumber && /^\d{5,}(?:[.,]\d+)?$/u.test(plainNumber)) ||
        hasSpace(text, group, acceptedGroup) || plainNumber?.includes(wrongDecimal) || decimalWithUnit ||
        hasSpace(text, ratio, acceptedRatio) || /^\d+(?:[.,]\d+)?[ \t\u00a0\u202f]*[xх]$/iu.test(text)),
      unit: russian && (hasSpace(text, unitAfterNumber, acceptedUnit, match =>
        match[2] === 'с' && /^[ \u00a0\u202f]+[\p{L}\uE000]/u.test(text.slice(match.index + match[0].length))) ||
        hasSpace(text, unitAfterMillions, acceptedUnit)),
      short: russian && hasSpace(text, shortWord, acceptedShort, match =>
        /^[АВс]/u.test(match[0]) && /\d[ \u00a0\u202f]+$/u.test(text.slice(0, match.index))),
    };
  };
}

function literalFindings(entry, format, headerUnits) {
  const { text, file, line, role, locale, multiline } = entry;
  const findings = [];
  const add = (name, message) => {
    const rule = `energy-dots/${name}`;
    findings.push({ file, line, rule, message: `${textRules[rule].join(', ')}: ${message} (${rule})` });
  };
  const maximum = budget[role];
  // An ICU select/plural or markup branch can render different labels. Its total is resolved by the caller.
  const canCount = !/[{}<>]/u.test(text.replace(placeholder, ''));
  if (maximum && canCount) {
    // INTERFACE-TEXT explicitly allows a unit after the header, e.g. "Цена, млн руб.".
    const comma = text.indexOf(',');
    const measure = comma === -1 ? [] : text.slice(comma + 1).trim().split(/\s+/u);
    const hasMeasure = measure.length && measure.every(unit => headerUnits.has(unit.replace(/\.$/u, '')));
    const title = role === 'tableHeader' && hasMeasure ? text.slice(0, comma) : text;
    const count = wordCount(title, locale);
    if (count > maximum) add('text-budget', `Use at most ${maximum} words for ${role}, found ${count}.`);
  }
  if (shortLabel.has(role) && !multiline && /\r|\n/u.test(text)) {
    add('text-line-break', `Keep ${role} on one line.`);
  }
  if (role === 'emptyTitle' && /[.。]$/u.test(text)) {
    add('empty-title', 'Omit the final period in the empty-state title.');
  }
  const russian = locale ? /^ru(?:-|$)/i.test(locale) : cyrillic.test(text);
  const checks = format(text, russian);
  if (checks.format) add('ru-number', 'Use the Russian number format for decimal, grouping, percent and multiplication.');
  if (checks.unit) add('ru-unit-space', 'Use a nonbreaking space between the number and its unit.');
  // An accessible name has no visible line break.
  if (checks.short && entry.attribute !== 'aria-label') {
    add('ru-short-word', 'Use a nonbreaking space after a one-letter Russian preposition or conjunction.');
  }
  if (role !== 'fragment' && /(?:^|\r?\n)\s*·|·\s*(?:$|\r?\n)/u.test(text)) {
    add('middle-dot-edge', 'Keep the middle dot between values on the same line.');
  }
  return findings;
}

export async function collectDictionaries(options = {}) {
  const entries = [];
  const explicitFiles = options.dictionaries;
  const exclude = [...dictionaryIgnores, ...(options.exclude ?? [])];
  for await (const entry of glob(explicitFiles ?? dictionaryFiles, { withFileTypes: true, exclude })) {
    if (!entry.isFile()) continue;
    const file = relative('.', resolve(entry.parentPath, entry.name));
    const locale = sourceLocale(file) ?? options.locale;
    if (!explicitFiles && !locale) continue;
    entries.push(...dictionaryEntries(await readFile(file, 'utf8'), file, { locale, fields: options.fields }));
  }
  return entries;
}

export async function interfaceTextFindings(entries, options = {}) {
  const format = formatRules(options.typography);
  const headerUnits = new Set([...(options.typography?.units ?? russianUnits), '%', 'USD', 'EUR', 'RUB', 'CNY']);
  const findings = entries.flatMap(entry => literalFindings(entry, format, headerUnits));
  const groups = { button: [], link: [], data: [], copy: [] };
  for (const entry of entries) {
    const role = entry.role === 'buttonName' ? 'button' : entry.role === 'linkName' ? 'link' : entry.role;
    const group = role === 'button' || role === 'link' ? role : dataRoles.has(role) ? 'data' : 'copy';
    groups[group].push(entry);
  }
  const alerts = await Promise.all(Object.entries(groups).map(async ([group, items]) => {
    if (!items.length) return [];
    const input = items.map(({ text }) => text.replace(/\s+/gu, ' ')).join('\n');
    const results = await lintText(input, { ext: '.txt', config: valeConfig, args: ['--no-global', `--path=${group}.txt`] });
    return results.map(({ Check, Line, Message }) => {
      const { file, line } = items[Line - 1];
      return { file, line, rule: Check, message: `${valeRules[Check].join(', ')}: ${Message} (${Check})` };
    });
  }));
  return findings.concat(alerts.flat());
}
