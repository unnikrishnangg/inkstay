import { useState } from 'react';
import { Choice } from './Choice';
import { checkPages, PagesField } from './PagesField';

/**
 * "All pages" or "Only these pages: …". Returns the chosen 0-based pages (null while the typed
 * pages aren't valid) and the controls to render.
 */
export function usePageScope(pageCount: number, legend = 'Which pages?') {
  const [scope, setScope] = useState<'all' | 'some'>('all');
  const [typed, setTyped] = useState('');
  const all = Array.from({ length: pageCount }, (_, i) => i);
  const parsed = checkPages(typed, pageCount);
  const pages = scope === 'all' ? all : parsed.ok ? [...parsed.pages] : null;

  const controls = (
    <>
      <Choice
        legend={legend}
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: `All ${pageCount} pages` },
          { value: 'some', label: 'Only some pages' },
        ]}
      />
      {scope === 'some' && (
        <PagesField label="Pages" value={typed} onChange={setTyped} pageCount={pageCount} />
      )}
    </>
  );
  return { pages, controls } as const;
}
