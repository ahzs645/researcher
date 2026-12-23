// A listener for keydown that lets Tab go round the buttons of a dialog.
export const keepFocusInside =
  (dialog: HTMLElement) => (event: KeyboardEvent) => {
    const buttons = [...dialog.querySelectorAll<HTMLElement>('button')];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    // The dialog answers Enter with its main action, even on Cancel. On a button,
    // Enter means that button.
    if (event.key === 'Enter' && index !== -1) event.stopPropagation();
    if (event.key !== 'Tab' || buttons.length === 0) return;
    event.preventDefault();
    const step = event.shiftKey ? -1 : 1;
    const next =
      index === -1 && event.shiftKey ? buttons.length - 1 : index + step;
    buttons[(next + buttons.length) % buttons.length]?.focus();
  };
