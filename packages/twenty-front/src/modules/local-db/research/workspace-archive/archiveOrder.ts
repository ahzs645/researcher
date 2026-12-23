// One order for everything written, so equal content gives equal files.
export const compareText = (first: string, second: string): number =>
  first < second ? -1 : first > second ? 1 : 0;

export const sortedByKey = <TValue>(
  record: Record<string, TValue>,
): Record<string, TValue> =>
  Object.fromEntries(
    Object.entries(record).sort(([first], [second]) =>
      compareText(first, second),
    ),
  );
