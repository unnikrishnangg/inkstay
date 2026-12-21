import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFObjectCopier,
  PDFRef,
  PDFString,
  type PDFPage,
} from './pdf-lib';

/**
 * Keeps form fields fillable when pages are copied into a new document.
 *
 * Copying pages brings the field widgets along, but not their entries in the document's form,
 * so a plain page copy leaves fields that look right and can't be filled. This re-registers
 * the fields, and renames a field when its name is already taken, because fields with the same
 * name share one value.
 */
export class FieldRegistry {
  private readonly roots: PDFRef[] = [];
  private readonly seenRoots = new Set<string>();
  private readonly takenNames = new Set<string>();
  private readonly fontResources = new Map<string, PDFRef | PDFDict>();
  private defaultAppearance: string | undefined;

  constructor(private readonly target: PDFDocument) {}

  /** Find the fields behind the widgets on a copied page and register them. */
  adoptWidgetsOf(page: PDFPage, source: PDFDocument, fileIndex: number): void {
    const annotations = page.node.Annots();
    if (!annotations) return;

    const sourceForm = source.catalog.getAcroForm()?.dict;
    const sourceAppearance = sourceForm ? readText(sourceForm.get(PDFName.of('DA'))) : undefined;
    let foundField = false;

    for (let i = 0; i < annotations.size(); i++) {
      const ref = annotations.get(i);
      if (!(ref instanceof PDFRef)) continue;
      const widget = this.target.context.lookup(ref);
      if (!(widget instanceof PDFDict) || !isWidget(widget)) continue;

      const rootRef = this.rootFieldOf(ref);
      const key = rootRef.toString();
      if (this.seenRoots.has(key)) continue;
      this.seenRoots.add(key);
      foundField = true;

      const root = this.target.context.lookup(rootRef, PDFDict);
      this.giveUniqueName(root, fileIndex);
      // Fields that rely on the form-wide default appearance need it on themselves now,
      // because the merged file's form-wide default may differ.
      if (sourceAppearance && !root.has(PDFName.of('DA'))) {
        root.set(PDFName.of('DA'), PDFString.of(sourceAppearance));
      }
      this.roots.push(rootRef);
    }

    if (foundField && sourceForm) {
      this.defaultAppearance ??= sourceAppearance;
      this.copyFontResources(sourceForm, source);
    }
  }

  /** Add the collected fields and their fonts to the merged document's form. */
  attach(): void {
    if (this.roots.length === 0) return;

    const form = this.target.getForm().acroForm.dict;
    form.set(PDFName.of('Fields'), this.target.context.obj(this.roots));
    if (this.defaultAppearance) {
      form.set(PDFName.of('DA'), PDFString.of(this.defaultAppearance));
    }
    if (this.fontResources.size > 0) {
      const fonts = this.target.context.obj({}) as PDFDict;
      for (const [name, font] of this.fontResources) fonts.set(PDFName.of(name), font);
      form.set(PDFName.of('DR'), this.target.context.obj({ Font: fonts }));
    }
  }

  private rootFieldOf(ref: PDFRef): PDFRef {
    let current = ref;
    for (let depth = 0; depth < 32; depth++) {
      const parent = this.target.context.lookup(current, PDFDict).get(PDFName.of('Parent'));
      if (!(parent instanceof PDFRef)) return current;
      current = parent;
    }
    return current; // Malformed cycle: stop rather than loop forever.
  }

  private giveUniqueName(field: PDFDict, fileIndex: number): void {
    const name = readText(field.get(PDFName.of('T')));
    if (name === undefined) return;
    let unique = name;
    if (this.takenNames.has(unique)) {
      unique = `${name}_${fileIndex + 1}`;
      for (let n = 2; this.takenNames.has(unique); n++) unique = `${name}_${fileIndex + 1}_${n}`;
      field.set(PDFName.of('T'), PDFHexString.fromText(unique));
    }
    this.takenNames.add(unique);
  }

  private copyFontResources(sourceForm: PDFDict, source: PDFDocument): void {
    const resources = sourceForm.lookupMaybe(PDFName.of('DR'), PDFDict);
    const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fonts) return;
    const copier = PDFObjectCopier.for(source.context, this.target.context);
    for (const [key, value] of fonts.entries()) {
      const name = key.decodeText();
      if (this.fontResources.has(name)) continue; // Keep the first file's font for a shared name.
      const copied = value instanceof PDFRef ? copier.copy(value) : value;
      if (copied instanceof PDFRef || copied instanceof PDFDict)
        this.fontResources.set(name, copied);
    }
  }
}

function isWidget(annotation: PDFDict): boolean {
  return annotation.get(PDFName.of('Subtype')) === PDFName.of('Widget');
}

export function readText(value: unknown): string | undefined {
  return value instanceof PDFString || value instanceof PDFHexString
    ? value.decodeText()
    : undefined;
}
