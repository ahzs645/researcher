import {
  forgetFailedUpdates,
  trackDataSourceUpdate,
} from '@/local-db/data-source/saveActivity';
import { createManuscriptSaveStatusStore } from '@/local-db/research/components/composer/manuscriptSaveStatusStore';

const fail = () => Promise.reject(new Error('no'));
const succeed = () => Promise.resolve();

describe('manuscriptSaveStatusStore', () => {
  afterEach(forgetFailedUpdates);

  it('does not let one form hide the failure or the text of another', async () => {
    const status = createManuscriptSaveStatusStore();
    await status.trackSave(fail, 'figure').catch(() => undefined);
    await status.trackSave(succeed, 'section');
    expect(status.getState()).toBe('failed');

    await status.trackSave(succeed, 'figure');
    status.markUnsaved('title');
    await status.trackSave(succeed, 'section');
    expect(status.getState()).toBe('unsaved');
  });

  it('keeps text unsaved that was typed while a save was running', async () => {
    const status = createManuscriptSaveStatusStore();
    status.markUnsaved('section');
    await status.trackSave(
      async () => status.markUnsaved('section'),
      'section',
    );
    expect(status.getState()).toBe('unsaved');
  });

  it('retries every failed save, not only the last', async () => {
    const status = createManuscriptSaveStatusStore();
    const first = jest.fn(succeed).mockImplementationOnce(fail);
    const second = jest.fn(succeed).mockImplementationOnce(fail);
    await status.trackSave(first, 'a').catch(() => undefined);
    await status.trackSave(second, 'b').catch(() => undefined);
    await status.retry();
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    expect(status.getState()).toBe('saved');
  });

  it('counts saves made anywhere, such as from a figure or a record page', async () => {
    const status = createManuscriptSaveStatusStore();
    const save = jest
      .fn<Promise<void>, [Record<string, unknown>]>()
      .mockRejectedValueOnce(new Error('full'))
      .mockResolvedValue(undefined);
    const saving = trackDataSourceUpdate(
      'figure/a',
      { caption: 'New', name: 'New' },
      save,
    );
    expect(status.getState()).toBe('saving');
    await saving.catch(() => undefined);
    expect(status.getState()).toBe('failed');

    // The caption was saved again since, so only the name is left to retry.
    await trackDataSourceUpdate('figure/a', { caption: 'Newer' }, save);
    expect(status.getState()).toBe('failed');
    await status.retry();
    expect(save).toHaveBeenLastCalledWith({ name: 'New' });
    expect(status.getState()).toBe('saved');
  });

  it('asks before leaving only for what cannot be saved without asking', () => {
    const status = createManuscriptSaveStatusStore();
    status.markUnsaved('section', succeed);
    expect(status.getBlocker()).toBeNull();
    status.markUnsaved('reference-form');
    expect(status.getBlocker()).toBe('unsaved');
    status.discard();
    expect(status.getState()).toBe('saved');
  });

  it('waits until what was just typed is stored', async () => {
    const status = createManuscriptSaveStatusStore();
    const stored: string[] = [];
    status.markUnsaved('section', () =>
      status.trackSave(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        stored.push('last words');
      }, 'section'),
    );
    await status.flushPendingEdits();
    expect(stored).toEqual(['last words']);
    expect(status.getState()).toBe('saved');
  });

  it('waits for a save an editor started while it was closing', async () => {
    const status = createManuscriptSaveStatusStore();
    let isStored = false;
    void status.trackSave(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      isStored = true;
    });
    await status.flushPendingEdits();
    expect(isStored).toBe(true);
  });

  it('refuses to go on while a save has failed, until a retry works', async () => {
    const status = createManuscriptSaveStatusStore();
    const save = jest.fn(succeed).mockImplementationOnce(fail);
    await status.trackSave(save, 'section').catch(() => undefined);
    await expect(status.flushPendingEdits()).rejects.toThrow(
      'could not be saved yet',
    );
    await status.retry();
    await expect(status.flushPendingEdits()).resolves.toBeUndefined();
  });

  it('does not wait for a form that has its own save button', async () => {
    const status = createManuscriptSaveStatusStore();
    status.markUnsaved('export-style');
    await expect(status.flushPendingEdits()).resolves.toBeUndefined();
    expect(status.getState()).toBe('unsaved');
  });
});
