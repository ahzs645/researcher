import { parseDataLinks } from '@/local-db/research/linked-data/chartLinkTypes';
import { parseNamedValues } from '@/local-db/research/linked-data/namedValueStore';
import { formatResult } from '@/local-db/research/linked-data/namedValues';
import { type NamedValue } from '@/local-db/research/linked-data/namedValueTypes';
import { parseOptionalGroups } from '@/local-db/research/optional-passages/optionalGroups';

import { canonicalJson } from './researchHistoryHash';

// Changes to a paper's numbers, chart links and optional groups, in words.

const compareByKey = <TItem>(
  before: TItem[],
  after: TItem[],
  keyOf: (item: TItem) => string,
  describe: (
    first: TItem | undefined,
    second: TItem | undefined,
  ) => string | undefined,
): string[] => {
  const first = new Map(before.map((item) => [keyOf(item), item]));
  const second = new Map(after.map((item) => [keyOf(item), item]));
  return [...new Set([...first.keys(), ...second.keys()])].flatMap((key) => {
    const description = describe(first.get(key), second.get(key));
    return description === undefined ? [] : [description];
  });
};

const printed = (value: NamedValue): string => {
  if (value.source.kind === 'TYPED') return value.source.text;
  if (value.source.kind === 'FORMULA') return `= ${value.source.expression}`;
  return value.result === undefined
    ? 'not worked out'
    : formatResult(value.result, value.format);
};

export const describeNamedValueChanges = (
  before: string,
  after: string,
): string[] =>
  compareByKey(
    parseNamedValues(before),
    parseNamedValues(after),
    ({ name }) => name,
    (first, second) => {
      if (first === undefined) {
        return second && `${second.name} added: ${printed(second)}`;
      }
      if (second === undefined) {
        return `${first.name} removed: ${printed(first)}`;
      }
      if (printed(first) !== printed(second)) {
        return `${first.name}: ${printed(first)} → ${printed(second)}`;
      }
      const definition = ({ source, format, note }: NamedValue) =>
        canonicalJson({ source, format, note: note ?? null });
      return definition(first) === definition(second)
        ? undefined
        : `${first.name}: defined another way, with the same value`;
    },
  );

export const describeGroupChanges = (before: string, after: string): string[] =>
  compareByKey(
    parseOptionalGroups(before),
    parseOptionalGroups(after),
    ({ key }) => key,
    (first, second) => {
      const state = (group: { isOn: boolean }) => (group.isOn ? 'on' : 'off');
      if (first === undefined) {
        return second && `${second.name} added, ${state(second)}`;
      }
      if (second === undefined) return `${first.name} removed`;
      if (first.isOn !== second.isOn) {
        return `${second.name}: ${state(first)} → ${state(second)}`;
      }
      return first.name === second.name
        ? undefined
        : `${first.name} renamed to ${second.name}`;
    },
  );

export const describeLinkChanges = (before: string, after: string): string[] =>
  compareByKey(
    parseDataLinks(before),
    parseDataLinks(after),
    ({ panel, series }) => `${panel}/${series}`,
    (first, second) => {
      const label = (link: { seriesName: string; series: number }) =>
        `“${link.seriesName || `Series ${link.series + 1}`}”`;
      if (first === undefined) {
        return (
          second && `${label(second)} linked to ${second.x} and ${second.y}`
        );
      }
      if (second === undefined) return `${label(first)} no longer linked`;
      const columns = ({
        input: _input,
        drawn: _drawn,
        ...link
      }: typeof first) => canonicalJson(link);
      if (columns(first) !== columns(second)) {
        return `${label(second)} linked another way, to ${second.x} and ${second.y}`;
      }
      return first.input === second.input
        ? undefined
        : `${label(second)} drawn from newer data`;
    },
  );
