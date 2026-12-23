import katex from 'katex';

export const equationSource = (markdown: string): string =>
  markdown.trim().replace(/^\$\$/, '').replace(/\$\$$/, '').trim();

export const hasInvalidLatex = (markdown: string): boolean => {
  try {
    return (
      katex
        // A numbered equation carries `\tag`, which only a display equation may.
        .renderToString(equationSource(markdown), {
          displayMode: true,
          throwOnError: false,
        })
        .includes('katex-error')
    );
  } catch {
    return true;
  }
};
