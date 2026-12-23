import { createContext, useContext } from 'react';

// Lets the formatting toolbar, which the editor draws itself, ask the section
// editor for the form that makes the selected words optional.
const OptionalPassageRequestContext = createContext<(() => void) | null>(null);

export const OptionalPassageRequestProvider =
  OptionalPassageRequestContext.Provider;

export const useOptionalPassageRequest = () =>
  useContext(OptionalPassageRequestContext);
