import { Suspense, useEffect, useRef } from 'react';
import { HOME_HREF } from '../router';
import { HOME_TITLE, toolTitle } from '../tools/catalog';
import { groupOf, type ToolInfo } from '../tools/registry';
import { Icon, ToolIcon } from './Icon';

/** The frame around every tool: way back, title, and the tool's own page, loaded on demand. */
export function ToolPage({ tool }: { readonly tool: ToolInfo }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const Tool = tool.page;

  useEffect(() => {
    document.title = toolTitle(tool);
    // Move focus to the new page's title, so screen readers announce where the user is.
    heading.current?.focus();
    return () => {
      document.title = HOME_TITLE;
    };
  }, [tool]);

  return (
    <section className="tool" data-group={tool.group} aria-labelledby="tool-title">
      <div className="tool__crumbs">
        <a className="tool__back" href={HOME_HREF}>
          <Icon name="back" size={16} />
          All tools
        </a>
        <span className="tool__group">{groupOf(tool).name}</span>
      </div>
      <header className="tool__head">
        <ToolIcon id={tool.id} size={32} className="tool__icon" />
        <h1 id="tool-title" className="tool__title" ref={heading} tabIndex={-1}>
          {tool.name}
        </h1>
        <p className="tool__lede">{tool.summary}</p>
      </header>
      <Suspense fallback={<p className="reading tool__loading">Loading…</p>}>
        <Tool />
      </Suspense>
    </section>
  );
}
