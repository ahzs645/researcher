// Runs the operation unless another tab is running one of the same name. False
// when it is. The browser frees the name by itself when a tab closes.
export const runInOneTab = async (
  name: string,
  operation: () => Promise<void>,
): Promise<boolean> => {
  if (navigator.locks === undefined) {
    await operation();
    return true;
  }
  return navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock === null) return false;
    await operation();
    return true;
  });
};
