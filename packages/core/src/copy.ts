import { FieldRegistry } from './fields';
import { PDFDocument } from './pdf-lib';
import { dropUnusedObjects } from './prune';

/**
 * A new document made of the given pages of `source`, in the given order, with form fields
 * still fillable and nothing from the other pages left inside. Document properties (title,
 * author…) carry over. Bookmarks don't, because they may point at pages that are gone.
 */
export async function copyPagesToNewDocument(
  source: PDFDocument,
  indices: readonly number[],
): Promise<PDFDocument> {
  const target = await PDFDocument.create({ updateMetadata: false });
  copyProperties(source, target);
  const fields = new FieldRegistry(target);
  const pages = await target.copyPages(source, [...indices]);
  for (const page of pages) {
    target.addPage(page);
    fields.adoptWidgetsOf(page, source, 0);
  }
  fields.attach();
  dropUnusedObjects(target);
  return target;
}

function copyProperties(source: PDFDocument, target: PDFDocument): void {
  const title = source.getTitle();
  const author = source.getAuthor();
  const subject = source.getSubject();
  const keywords = source.getKeywords();
  const creator = source.getCreator();
  const created = source.getCreationDate();
  if (title) target.setTitle(title);
  if (author) target.setAuthor(author);
  if (subject) target.setSubject(subject);
  if (keywords) target.setKeywords([keywords]);
  if (creator) target.setCreator(creator);
  if (created) target.setCreationDate(created);
  target.setProducer('Inkstay');
  target.setModificationDate(new Date());
}
