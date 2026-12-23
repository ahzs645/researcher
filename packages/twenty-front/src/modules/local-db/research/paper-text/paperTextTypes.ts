import { type ValueState } from '@/local-db/research/linked-data/namedValues';

export type PaperTextProblem = {
  // Stops a submission package, or only asks to be looked at.
  severity: 'ERROR' | 'WARNING';
  message: string;
  // The composer tab where it is put right.
  target: 'write' | 'figures' | 'references' | 'data' | 'optional';
};

export type SwitchedOffPart = {
  objectName: 'manuscriptSection' | 'figure' | 'reference';
  id: string;
  name: string;
  // What the text would name it by: a figure's reference key, a citation key.
  key: string;
  // The key of the group that is off.
  group: string;
};

// What was filled in and left out to get the printed text.
export type PaperTextReport = {
  values: ReadonlyMap<string, ValueState>;
  // The names the printed text uses, the numbers those are worked out from
  // included.
  usedValueNames: string[];
  problems: PaperTextProblem[];
  switchedOffGroups: { key: string; name: string }[];
  switchedOffParts: SwitchedOffPart[];
  // `sec:key` of every section reference in the text whose target is off.
  switchedOffReferences: string[];
};
