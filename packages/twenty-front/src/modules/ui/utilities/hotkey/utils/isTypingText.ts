const INPUT_TYPES_WITHOUT_TEXT = [
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
];

// Whether a key press writes a character into the field it was pressed in.
export const isTypingText = ({
  altKey,
  ctrlKey,
  key,
  metaKey,
  target,
}: KeyboardEvent): boolean => {
  // Alt Graph, which some keyboards need for "@", reports both Ctrl and Alt.
  const isShortcut = metaKey || (ctrlKey && !altKey);
  if (isShortcut || key.length !== 1 || !(target instanceof Element)) {
    return false;
  }
  if (target instanceof HTMLInputElement) {
    return !INPUT_TYPES_WITHOUT_TEXT.includes(target.type);
  }
  return (
    target.closest(
      'textarea, select, [contenteditable=""], [contenteditable="true"]',
    ) !== null
  );
};
