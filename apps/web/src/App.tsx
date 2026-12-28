import { useEffect } from 'react';
import { FileDrop } from './components/FileDrop';
import { PrivacyPage } from './components/PrivacyPage';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { ToolDirectory } from './components/ToolDirectory';
import { ToolPage } from './components/ToolPage';
import { useRoute } from './router';
import { findTool } from './tools/registry';

export function App() {
  const route = useRoute();
  const tool = route.page === 'tool' ? findTool(route.toolId) : undefined;
  const pageKey = tool?.id ?? route.page;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);

  return (
    <>
      {route.page === 'privacy' ? (
        <a className="skip-link" href="#privacy-title">
          Skip to content
        </a>
      ) : (
        <a className="skip-link" href={tool ? '#tool-title' : '#tools'}>
          {tool ? 'Skip to tool' : 'Skip to tools'}
        </a>
      )}
      <SiteHeader currentTool={tool?.id} />

      <main className="page">
        {route.page === 'privacy' ? (
          <PrivacyPage />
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
