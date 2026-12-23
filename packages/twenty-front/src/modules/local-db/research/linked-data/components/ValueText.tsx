import { type ValueState } from '@/local-db/research/linked-data/namedValues';

// Very large and small numbers carry a power of ten.
export const PrintedValue = ({ text }: { text: string }) => (
  <>
    {text
      .split(/<sup>(.*?)<\/sup>/)
      .map((part, index) =>
        index % 2 === 1 ? <sup key={index}>{part}</sup> : part,
      )}
  </>
);

export const ValueStateText = ({ state }: { state: ValueState | undefined }) =>
  state === undefined || state.status === 'MISSING' ? (
    <>no value</>
  ) : (
    <PrintedValue text={state.text} />
  );
