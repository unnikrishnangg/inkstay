import { useEffect } from 'react';
import { FileDrop } from './components/FileDrop';
import { PrivacyPage } from './components/PrivacyPage';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { ToolDirectory } from './components/ToolDirectory';
import { ToolPage } from './components/ToolPage';
import { HOME_HREF, useRoute } from './router';
import { MISSING_TITLE } from './tools/catalog';
import { findTool } from './tools/registry';

export function App() {
  const route = useRoute();
  const tool = route.page === 'tool' ? findTool(route.toolId) : undefined;
  const missing = route.page === 'tool' && !tool;
  const pageKey = tool?.id ?? (missing ? 'missing' : route.page);
  const skip = tool
    ? { href: '#tool-title', label: 'Skip to tool' }
    : route.page === 'privacy'
      ? { href: '#privacy-title', label: 'Skip to content' }
      : missing
        ? { href: '#missing-title', label: 'Skip to content' }
        : { href: '#tools', label: 'Skip to tools' };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);

  return (
    <>
      <a className="skip-link" href={skip.href}>
        {skip.label}
      </a>
      <SiteHeader currentTool={tool?.id} />

      <main className="page">
        {route.page === 'privacy' ? (
          <PrivacyPage />
        ) : missing ? (
          <NotFound />
        ) : tool ? (
          // Keyed by tool, so moving between tools starts each one fresh.
          <ToolPage key={tool.id} tool={tool} />
        ) : (
          <>
            <section className="intro" aria-labelledby="intro-title">
              <h1 id="intro-title" className="intro__title">
                PDF tools that never upload your&nbsp;file.
              </h1>
              <p className="intro__lede">
                Merge, split, compress, fill and sign PDFs right here in your browser. Your
                documents stay on your device.
              </p>
              <FileDrop />
            </section>
            <ToolDirectory />
          </>
        )}
      </main>

      <SiteFooter />
    </>
  );
}

/** An address that isn't a page of this site, such as a mistyped tool name. */
function NotFound() {
  useEffect(() => {
    document.title = MISSING_TITLE;
  }, []);
  return (
    <section className="prose" aria-labelledby="missing-title">
      <h1 id="missing-title" className="prose__title">
        Page not found
      </h1>
      <p className="prose__lede">
        There&rsquo;s no page at this address. <a href={HOME_HREF}>See all the tools</a>.
      </p>
    </section>
  );
}
