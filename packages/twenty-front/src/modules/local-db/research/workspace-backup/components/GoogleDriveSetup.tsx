import { styled } from '@linaria/react';
import { type ReactNode, useState } from 'react';
import { Button } from 'twenty-ui/input';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { ResearchButton } from '@/local-db/research/components/interface/ResearchButton';
import { ResearchDialog } from '@/local-db/research/components/interface/ResearchDialog';
import {
  checkGoogleClientId,
  type GoogleClientIdCheck,
} from '@/local-db/research/workspace-archive/cloud/google-drive/googleClientId';
import {
  StyledCloudError,
  StyledCloudNote,
  StyledCloudSection,
  StyledCloudText,
} from '@/local-db/research/workspace-backup/components/CloudBackupStyles';
import { canUseFolders } from '@/local-db/research/workspace-backup/utils/backupFolderAccess';
import { SettingsTextInput } from '@/ui/input/components/SettingsTextInput';
import { useModal } from '@/ui/layout/modal/hooks/useModal';

const STEPS_DIALOG_ID = 'google-client-id-steps';

type GoogleDriveSetupProps = {
  onUseClientId: (clientId: string) => void;
};

const PROBLEMS: Record<
  Extract<GoogleClientIdCheck, { problem: string }>['problem'],
  string
> = {
  EMPTY: 'Paste the client ID first.',
  SECRET:
    'This is the client secret. Keep it to yourself: Researcher never needs it. Paste the client ID, which ends in .apps.googleusercontent.com.',
  NOT_A_CLIENT_ID:
    'This is not a client ID. It ends in .apps.googleusercontent.com.',
};

const StyledSteps = styled.ol`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: ${themeCssVariables.font.size.sm};
  gap: ${themeCssVariables.spacing[2]};
  margin: 0;
  padding-left: ${themeCssVariables.spacing[5]};

  & li {
    overflow-wrap: anywhere;
  }

  & code {
    color: ${themeCssVariables.font.color.primary};
    user-select: all;
  }
`;

const StyledInputRow = styled.div`
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
`;

const StyledInput = styled.div`
  flex: 1 1 280px;
  min-width: 0;
`;

const ExternalLink = ({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

export const GoogleDriveSetup = ({ onUseClientId }: GoogleDriveSetupProps) => {
  const { openModal } = useModal();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const useTypedClientId = () => {
    const check = checkGoogleClientId(text);
    if ('problem' in check) {
      setProblem(PROBLEMS[check.problem]);
      return;
    }
    onUseClientId(check.clientId);
  };

  return (
    <>
      <StyledCloudSection>
        <h3>The simple way, without setup</h3>
        <StyledCloudText>
          Install{' '}
          <ExternalLink href="https://support.google.com/drive/answer/10838124">
            Google Drive for desktop
          </ExternalLink>
          . Then press “Save to a folder…” above and choose a new folder inside
          “My Drive”. Drive sends every save on by itself.
        </StyledCloudText>
        {canUseFolders() ? null : (
          <StyledCloudNote>
            This browser cannot save to a folder. Chrome and Edge on a computer
            can.
          </StyledCloudNote>
        )}
      </StyledCloudSection>
      <StyledCloudSection>
        <h3>With a button on this page</h3>
        <StyledCloudText>
          Google wants to know which site is asking, so it needs a client ID.
          You make one once, at no cost. It is not a password.
        </StyledCloudText>
        <div>
          <ResearchButton
            title="How to make a client ID…"
            onClick={() => openModal(STEPS_DIALOG_ID)}
          />
        </div>
        <ResearchDialog
          dialogId={STEPS_DIALOG_ID}
          title="Make a client ID for yourself"
        >
          <StyledSteps>
            <li>
              Open Google’s{' '}
              <ExternalLink href="https://console.cloud.google.com/auth/overview/personal">
                page for personal use
              </ExternalLink>
              , signed in to the account whose Drive you want to use. Only that
              account will be able to connect. Let it make a new project.
            </li>
            <li>
              Under “Application type” choose “Web application”. Under
              “Authorized JavaScript origins” add{' '}
              <code>{window.location.origin}</code>
              {window.location.hostname === 'localhost' ? (
                <>
                  {' '}
                  and <code>http://localhost</code>
                </>
              ) : null}
              . Leave “Authorized redirect URIs” empty. If the page does not ask
              for origins, add them after step 3: open the client on the{' '}
              <ExternalLink href="https://console.developers.google.com/auth/clients">
                Clients page
              </ExternalLink>
              .
            </li>
            <li>
              Agree to the terms, press “Continue” and copy the client ID. You
              do not need the client secret.
            </li>
            <li>
              <ExternalLink href="https://console.cloud.google.com/apis/enableflow;apiid=drive.googleapis.com">
                Switch on the Google Drive API
              </ExternalLink>{' '}
              for the same project.
            </li>
            <li>
              Paste the client ID on the page behind this. Google can take from
              five minutes to a few hours to accept a new origin.
            </li>
          </StyledSteps>
        </ResearchDialog>
        <StyledInputRow>
          <StyledInput>
            <SettingsTextInput
              instanceId="google-client-id"
              value={text}
              onChange={(value) => {
                setText(value);
                setProblem(null);
              }}
              onInputEnter={useTypedClientId}
              placeholder="1234567890-abc123.apps.googleusercontent.com"
              label="Client ID"
              fullWidth
            />
          </StyledInput>
          <Button
            title="Use this client ID"
            variant="secondary"
            size="medium"
            onClick={useTypedClientId}
          />
        </StyledInputRow>
        {problem !== null ? (
          <StyledCloudError role="alert">{problem}</StyledCloudError>
        ) : null}
        <StyledCloudNote>
          Kept in this browser. On another computer use the same client ID: with
          a different one, Google does not show these backups to the app.
        </StyledCloudNote>
      </StyledCloudSection>
    </>
  );
};
