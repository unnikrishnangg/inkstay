import { savePdf } from './clean';
import { loadForEditing } from './load';
import { PDFDict, PDFName } from './pdf-lib';

export interface DocumentProperties {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  readonly keywords: string;
  readonly creator: string;
  readonly producer: string;
}

export async function readProperties(bytes: Uint8Array): Promise<DocumentProperties> {
  const doc = await loadForEditing(bytes);
  return {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
  };
}

/**
 * Replace the document's properties. An empty value removes the property. Values are saved as
 * Unicode, so any script works here.
 */
export async function writeProperties(
  bytes: Uint8Array,
  properties: DocumentProperties,
): Promise<Uint8Array> {
  const doc = await loadForEditing(bytes);
  doc.setModificationDate(new Date()); // Also makes sure the document has an Info dictionary.
  const info = doc.context.lookup(doc.context.trailerInfo.Info, PDFDict);
  const set = (key: string, value: string, write: (v: string) => void) => {
    const trimmed = value.trim();
    if (trimmed === '') info.delete(PDFName.of(key));
    else write(trimmed);
  };
  set('Title', properties.title, (v) => doc.setTitle(v));
  set('Author', properties.author, (v) => doc.setAuthor(v));
  set('Subject', properties.subject, (v) => doc.setSubject(v));
  set('Keywords', properties.keywords, (v) => doc.setKeywords([v]));
  set('Creator', properties.creator, (v) => doc.setCreator(v));
  set('Producer', properties.producer, (v) => doc.setProducer(v));
  return savePdf(doc);
}
