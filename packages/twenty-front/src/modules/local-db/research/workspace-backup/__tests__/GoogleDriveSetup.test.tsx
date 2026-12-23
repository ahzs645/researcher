import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'jotai';

import { GoogleDriveSetup } from '@/local-db/research/workspace-backup/components/GoogleDriveSetup';

const CLIENT_ID = '123456789-abc.apps.googleusercontent.com';

const useText = (text: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /Use this client ID/ }));
};

describe('GoogleDriveSetup', () => {
  it('takes a client ID, and refuses a client secret with the reason', () => {
    const onUseClientId = jest.fn();
    render(
      <Provider>
        <GoogleDriveSetup onUseClientId={onUseClientId} />
      </Provider>,
    );

    useText('GOCSPX-something');
    expect(screen.getByRole('alert').textContent).toMatch(/client secret/);
    useText('my project');
    expect(screen.getByRole('alert').textContent).toMatch(/not a client ID/);
    expect(onUseClientId).not.toHaveBeenCalled();

    useText(` ${CLIENT_ID} `);
    expect(onUseClientId).toHaveBeenCalledWith(CLIENT_ID);
  });

  it('names the way that needs no setup, and the address Google must know', () => {
    render(
      <Provider>
        <GoogleDriveSetup onUseClientId={jest.fn()} />
      </Provider>,
    );

    expect(screen.getByText('Google Drive for desktop')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'How to make a client ID…' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Make a client ID for yourself' })
        .textContent,
    ).toContain(window.location.origin);
  });
});
