import {
  listIdElements,
  OFFICE_RELATIONSHIPS_NAMESPACE,
  setListId,
} from './wordPackage';

// Names and descriptions of a picture for screen readers repeat its caption.
// Word cannot track a change in them, and the caption itself is compared.
const DESCRIPTIVE_ATTRIBUTES = ['id', 'name', 'descr', 'title'];

// One piece of a Word file as text, the same for two pieces that look the same
// on paper, whatever numbers the file gave their pictures and lists.
export const canonicalWordXml = (
  element: Element,
  relationshipTargets: ReadonlyMap<string, string>,
): string => {
  const copy = element.cloneNode(true) as Element;
  for (const node of [copy, ...Array.from(copy.querySelectorAll('*'))]) {
    if (node.localName === 'docPr' || node.localName === 'cNvPr') {
      for (const name of DESCRIPTIVE_ATTRIBUTES) node.removeAttribute(name);
    }
    for (const attribute of Array.from(node.attributes)) {
      if (attribute.namespaceURI === OFFICE_RELATIONSHIPS_NAMESPACE) {
        attribute.value =
          relationshipTargets.get(attribute.value) ?? attribute.value;
      }
    }
  }
  for (const listId of listIdElements(copy)) setListId(listId, 'list');
  return new XMLSerializer().serializeToString(copy);
};
