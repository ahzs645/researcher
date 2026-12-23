import 'fake-indexeddb/auto';

import { builtInStyles } from '@ahzs645/graph-kit/chart-style';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Dexie from 'dexie';
import { type ReactNode } from 'react';

import {
  closeBridgeDataSourceForReset,
  getBridgeDataSource,
} from '@/local-db/data-source/buildBridgeDataSource';
import { ManuscriptChartStyleDialog } from '@/local-db/research/components/ManuscriptChartStyleDialog';
import { createChartStyleStore } from '@/local-db/research/manuscript/chartStyleStore';

const enqueueSuccessSnackBar = jest.fn();
const enqueueErrorSnackBar = jest.fn();

jest.mock('@/ui/feedback/snack-bar-manager/hooks/useSnackBar', () => ({
  useSnackBar: () => ({ enqueueSuccessSnackBar, enqueueErrorSnackBar }),
}));
jest.mock('@/ui/layout/modal/hooks/useModal', () => ({
  useModal: () => ({ openModal: jest.fn(), closeModal: jest.fn() }),
}));
jest.mock('@/ui/layout/modal/components/ModalStatefulWrapper', () => ({
  ModalStatefulWrapper: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
}));

const sourceOf = (name: string) =>
  JSON.stringify({
    kind: 'xy',
    version: 1,
    series: [
      {
        name,
        points: [
          [1, 1],
          [2, 3],
        ],
      },
    ],
    options: { view: 'line', legend: 'none', width: 900, height: 480 },
  });
const CHARTS = ['one', 'two'].map((id) => ({
  id,
  name: `Figure ${id}`,
  source: sourceOf(id),
}));

const publicationOf = async (id: string) =>
  JSON.parse(
    (await getBridgeDataSource().db.table('figure').get(id)).diagramSource,
  ).publication;

const renderDialog = (charts = CHARTS) => {
  const onClose = jest.fn();
  const onChanged = jest.fn();
  render(
    <ManuscriptChartStyleDialog
      dialogId="dialog"
      charts={charts}
      figureStyle={null}
      onChanged={onChanged}
      onClose={onClose}
    />,
  );
  const button = (name: string) =>
    screen.getByRole('button', {
      // The app's buttons add their tooltip to the accessible name.
      name: (accessibleName) => accessibleName.startsWith(name),
    });
  const choose = (value: string) =>
    fireEvent.change(screen.getByLabelText(/^Style/), { target: { value } });
  return { button, choose, onChanged, onClose };
};

describe('ManuscriptChartStyleDialog', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    closeBridgeDataSourceForReset();
    await Dexie.delete(getBridgeDataSource().db.name);
    closeBridgeDataSourceForReset();
    await getBridgeDataSource()
      .db.table('figure')
      .bulkPut(CHARTS.map(({ id, source }) => ({ id, diagramSource: source })));
  });

  it('puts a ready-made style on every chart, and takes it back', async () => {
    const { button, choose, onChanged, onClose } = renderDialog();
    expect(button('Apply style')).toBeDisabled();
    const [{ id, style }] = builtInStyles;
    choose(id);
    fireEvent.click(button('Apply style to 2 charts'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onChanged).toHaveBeenCalledTimes(1);
    for (const chart of CHARTS) {
      expect(await publicationOf(chart.id)).toMatchObject({
        fontSizePt: style.publication.fontSizePt,
      });
    }

    const [{ message, options }] = enqueueSuccessSnackBar.mock.calls[0];
    expect(message).toBe(`2 charts now have the style “${style.name}”`);
    options.buttonOnClick();
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
    expect(await publicationOf('one')).toBeUndefined();
  });

  it('offers a saved style, and leaves out a chart that is not ticked', async () => {
    const id = await createChartStyleStore(getBridgeDataSource().db).save({
      kind: 'graph-kit-style',
      version: 1,
      name: 'Mine',
      publication: { widthMm: 77 },
    });
    const { button, choose, onClose } = renderDialog();
    await screen.findByRole('option', { name: 'Mine' });
    choose(id);
    fireEvent.click(screen.getByRole('checkbox', { name: /Figure two/ }));
    fireEvent.click(button('Apply style to 1 chart'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await publicationOf('one')).toMatchObject({ widthMm: 77 });
    expect(await publicationOf('two')).toBeUndefined();
  });

  it('stays open and says so when a chart was changed in the meantime', async () => {
    const { button, choose, onClose } = renderDialog();
    await getBridgeDataSource()
      .db.table('figure')
      .update('two', { diagramSource: sourceOf('edited') });
    choose(builtInStyles[0].id);
    fireEvent.click(button('Apply style to 2 charts'));
    await waitFor(() => expect(enqueueErrorSnackBar).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(await publicationOf('one')).toBeUndefined();
  });

  it('says why a chart cannot take a style', async () => {
    const { button, choose } = renderDialog([
      CHARTS[0],
      { id: 'two', name: 'Figure two', source: '{"kind":"xy"}' },
    ]);
    choose(builtInStyles[0].id);
    expect(screen.getByText(/This chart stays as it is/)).toBeInTheDocument();
    await waitFor(() => expect(button('Apply style to 1 chart')).toBeEnabled());
  });
});
