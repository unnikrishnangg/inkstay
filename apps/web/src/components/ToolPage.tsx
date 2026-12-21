import { Suspense, useEffect, useRef } from 'react';
import type { ToolInfo } from '../tools/registry';

/** The frame around every tool: way back, title, and the tool's own page, loaded on demand. */
export function ToolPage({ tool }: { readonly tool: ToolInfo }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const Tool = tool.page;

  useEffect(() => {
    document.title = `${tool.name}: Inkstay`;
    // Move focus to the new page's title, so screen readers announce where the user is.
    heading.current?.focus();
    return () => {
      document.title = 'Inkstay: PDF tools that never upload your file';
    };
  }, [tool]);

  return (
    <section className="tool" aria-labelledby="tool-title">
      <a className="tool__back" href="#/">
        All tools
      </a>
      <h1 id="tool-title" className="tool__title" ref={heading} tabIndex={-1}>
        {tool.name}
      </h1>
      <p className="tool__lede">{tool.summary}</p>
      {Tool ? (
        <Suspense fallback={<p className="reading">Loading…</p>}>
          <Tool />
        </Suspense>
      ) : (
        <p className="tool__lede">This tool is coming in {tool.release}.</p>
      )}
    </section>
  );
}
