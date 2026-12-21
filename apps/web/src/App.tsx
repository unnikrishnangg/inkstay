import { useEffect } from 'react';
import { CheckItYourself } from './components/CheckItYourself';
import { FileDrop } from './components/FileDrop';
import { ToolDirectory } from './components/ToolDirectory';
import { ToolPage } from './components/ToolPage';
import { useRoute } from './router';
import { findTool } from './tools/registry';

export function App() {
  const route = useRoute();
  const tool = route.page === 'tool' ? findTool(route.toolId) : undefined;
  const pageKey = tool?.id ?? 'home';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);

  return (
    <>
      <a className="skip-link" href={tool ? '#tool-title' : '#tools'}>
        {tool ? 'Skip to tool' : 'Skip to tools'}
      </a>
      <header className="masthead">
        <div className="masthead__inner">
          <a className="wordmark" href="#/">
            Inkstay
          </a>
          <a className="local-badge" href="#check">
            <span className="local-badge__dot" aria-hidden="true" />
            Files stay on this device
          </a>
        </div>
      </header>

      <main>
        {tool ? (
          <ToolPage tool={tool} />
        ) : (
          <>
            <section className="intro" aria-labelledby="intro-title">
              <h1 id="intro-title" className="intro__title">
                PDF tools that never upload your&nbsp;file.
              </h1>
              <p className="intro__lede">
                Merge, split, compress, protect, fill and sign PDFs. Everything happens in this
                browser tab, so your documents stay on your device.
              </p>
              <FileDrop />
            </section>
            <ToolDirectory />
          </>
        )}
        <CheckItYourself />
      </main>

      <footer className="colophon">
        <p>
          Inkstay is free and open source under the MIT licence.{' '}
          <a href="https://github.com/unnikrishnangg/inkstay">Read the code on GitHub</a>.
        </p>
      </footer>
    </>
  );
}
