import { fireEvent, render, screen } from '@testing-library/react';

import { ManuscriptSubmissionReadinessPanel } from '@/local-db/research/components/ManuscriptSubmissionReadinessPanel';
import { type SubmissionReadiness } from '@/local-db/research/manuscript/manuscriptSubmission';

const READINESS: SubmissionReadiness = {
  ready: false,
  readyCount: 2,
  warningCount: 1,
  errorCount: 1,
  checks: [
    { id: 'title', label: 'Title', detail: 'Set', severity: 'READY' },
    {
      id: 'uncited',
      label: 'References',
      detail: 'One is never cited',
      severity: 'WARNING',
      target: 'references',
    },
    { id: 'authors', label: 'Authors', detail: 'Two', severity: 'READY' },
    {
      id: 'keywords',
      label: 'Keywords',
      detail: 'None yet',
      severity: 'ERROR',
      target: 'titlePage',
    },
  ],
};

describe('ManuscriptSubmissionReadinessPanel', () => {
  it('puts what stops a submission first and counts what passed', () => {
    render(<ManuscriptSubmissionReadinessPanel readiness={READINESS} />);
    const signs = () =>
      screen.getAllByRole('img').map((sign) => sign.getAttribute('aria-label'));
    expect(signs()).toEqual(['Required', 'Warning']);
    expect(screen.queryByText(/Authors: Two/)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Show 2 passed checks' }),
    );
    expect(signs()).toEqual(['Required', 'Warning', 'Passed', 'Passed']);
    expect(screen.getByText(/Authors: Two/)).toBeVisible();
  });

  it('says what each button fixes', () => {
    const onNavigate = jest.fn();
    render(
      <ManuscriptSubmissionReadinessPanel
        readiness={READINESS}
        onNavigate={onNavigate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go fix: Keywords' }));
    expect(onNavigate).toHaveBeenCalledWith('titlePage', undefined);
  });
});
