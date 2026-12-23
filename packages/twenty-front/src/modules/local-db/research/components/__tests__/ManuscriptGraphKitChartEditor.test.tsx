import 'fake-indexeddb/auto';

import { type XYChart } from '@ahzs645/graph-kit/report';
import { fireEvent, render, screen } from '@testing-library/react';

import { getBridgeDataSource } from '@/local-db/data-source/buildBridgeDataSource';
import { ManuscriptGraphKitChartEditor } from '@/local-db/research/components/ManuscriptGraphKitChartEditor';
import { createChartStyleStore } from '@/local-db/research/manuscript/chartStyleStore';

const chart: XYChart = {
  kind: 'xy',
  version: 1,
  series: [
    {
      name: 'Pairs',
      points: [
        [1, 1.2],
        [2, 1.9],
        [4, 4.3],
      ],
    },
  ],
  options: { view: 'line', legend: 'none', width: 900, height: 480 },
};

const renderEditor = (figureStyle?: string) => {
  const onApply = jest.fn();
  const onFigureStyleChange = jest.fn();
  render(
    <ManuscriptGraphKitChartEditor
      source={JSON.stringify(chart)}
      style={{
        name: 'Copernicus',
        citationStyleId: 'copernicus-publications',
        figureStyle,
      }}
      fileName="figure"
      applyLabel="Save figure"
      onApply={onApply}
      onFigureStyleChange={onFigureStyleChange}
    />,
  );
  const click = (name: string) =>
    fireEvent.click(
      // The app's buttons add their tooltip to the accessible name.
      screen.getAllByRole('button', {
        name: (accessibleName) => accessibleName.startsWith(name),
      })[0],
    );
  const saved = () => JSON.parse(onApply.mock.calls.at(-1)?.[0]);
  return { click, saved, onFigureStyleChange };
};

describe('ManuscriptGraphKitChartEditor', () => {
  it('makes a one-column 1:1 cross plot and saves it in the spec', async () => {
    const { click, saved } = renderEditor();
    click('1:1 cross plot');
    click('One column · 83 mm');
    expect(screen.getByText(/Prints at 83 × /)).toBeInTheDocument();
    click('Save figure');
    await screen.findByRole('button', { name: 'Save figure' });
    expect(saved().options.view).toBe('scatter');
    expect(saved().publication).toMatchObject({
      preset: 'journal',
      widthMm: 83,
      aspect: { mode: 'equal' },
      referenceLines: [{ slope: 1 }],
    });
  });

  it('shares the look of one chart, without its shape', () => {
    const { click, onFigureStyleChange } = renderEditor();
    click('1:1 cross plot');
    click('Two columns · 120 mm');
    click('Use this style for all charts');
    expect(onFigureStyleChange).toHaveBeenCalledWith({
      preset: 'journal',
      widthMm: 120,
    });
  });

  it('opens a chart in the shared style and keeps only its own changes', async () => {
    const { click, saved } = renderEditor(
      JSON.stringify({ preset: 'journal', widthMm: 83, fontSizePt: 7 }),
    );
    expect(screen.getByText(/Prints at 83 × /)).toBeInTheDocument();
    click('Two columns · 120 mm');
    click('Save figure');
    await screen.findByRole('button', { name: 'Save figure' });
    expect(saved().publication).toEqual({ widthMm: 120 });
  });

  it('asks what kind of chart a new one is, and marks its example data', async () => {
    const onApply = jest.fn();
    render(
      <ManuscriptGraphKitChartEditor
        source=""
        style={{ citationStyleId: 'elsevier-harvard' }}
        fileName="figure"
        applyLabel="Add chart"
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Box plots/ }));
    expect(screen.getByText(/shows made-up data/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add chart' }));
    await screen.findByRole('button', { name: 'Add chart' });
    expect(JSON.parse(onApply.mock.calls[0][0])).toMatchObject({
      kind: 'box',
      // One column of the journal.
      publication: { widthMm: 90 },
    });
  });

  it('saves the look of a chart as a style of the workspace', async () => {
    const { click } = renderEditor();
    click('One column · 83 mm');
    fireEvent.click(screen.getByRole('tab', { name: /^Style/ }));
    fireEvent.change(screen.getByLabelText('Name of the new style'), {
      target: { value: 'My paper' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save style' }));
    await screen.findByRole('option', { name: 'My paper · saved' });
    expect(
      await createChartStyleStore(getBridgeDataSource().db).list(),
    ).toEqual([
      {
        id: expect.any(String),
        style: expect.objectContaining({
          name: 'My paper',
          publication: expect.objectContaining({ widthMm: 83 }),
        }),
      },
    ]);
  });
});
