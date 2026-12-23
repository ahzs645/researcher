import { isTypingText } from '@/ui/utilities/hotkey/utils/isTypingText';

const press = (html: string, init: KeyboardEventInit): boolean => {
  document.body.innerHTML = html;
  const target = document.querySelector('[data-target]') ?? document.body;
  let result = false;
  target.addEventListener('keydown', (event) => {
    result = isTypingText(event as KeyboardEvent);
  });
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  return result;
};

describe('isTypingText', () => {
  it.each([
    '<input data-target />',
    '<input type="search" data-target />',
    '<textarea data-target></textarea>',
    '<div contenteditable="true"><p data-target></p></div>',
  ])('sees a letter typed into %s', (html) => {
    expect(press(html, { key: 'g' })).toBe(true);
    expect(press(html, { key: '@', ctrlKey: true, altKey: true })).toBe(true);
    expect(press(html, { key: 'k', ctrlKey: true })).toBe(false);
    expect(press(html, { key: 'k', metaKey: true })).toBe(false);
    expect(press(html, { key: 'Escape' })).toBe(false);
  });

  it.each([
    '<div data-target></div>',
    '<button data-target></button>',
    '<input type="checkbox" data-target />',
    '<div contenteditable="false" data-target></div>',
  ])('leaves a letter pressed on %s to the shortcuts', (html) => {
    expect(press(html, { key: 'g' })).toBe(false);
  });
});
