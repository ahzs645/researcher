// A client ID is public: it is in every page that uses it. A client secret is
// not, and a site without a server has no use for one.
const CLIENT_ID_PATTERN =
  /^[0-9]+(?:-[a-z0-9]+)?\.apps\.googleusercontent\.com$/i;
const CLIENT_SECRET_PATTERN = /GOCSPX-/i;

// Set when the site is built, with REACT_APP_GOOGLE_CLIENT_ID. Undefined when
// it is not.
export const getBuiltInGoogleClientId = (): string | undefined => {
  const clientId = window._env_?.REACT_APP_GOOGLE_CLIENT_ID?.trim();
  return clientId !== undefined && CLIENT_ID_PATTERN.test(clientId)
    ? clientId
    : undefined;
};

export type GoogleClientIdCheck =
  | { clientId: string }
  | { problem: 'EMPTY' | 'SECRET' | 'NOT_A_CLIENT_ID' };

export const checkGoogleClientId = (text: string): GoogleClientIdCheck => {
  const clientId = text.trim();
  if (clientId.length === 0) return { problem: 'EMPTY' };
  if (CLIENT_SECRET_PATTERN.test(clientId)) return { problem: 'SECRET' };
  return CLIENT_ID_PATTERN.test(clientId)
    ? { clientId }
    : { problem: 'NOT_A_CLIENT_ID' };
};
