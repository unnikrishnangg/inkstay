import { useEffect, useRef } from 'react';
import { HOME_HREF } from '../router';
import { HOME_TITLE, PRIVACY_TITLE } from '../tools/catalog';
import { Icon } from './Icon';

const REPOSITORY = 'https://github.com/unnikrishnangg/inkstay';
const UPDATED = '28 December 2026';

/**
 * What Inkstay does with your information, in plain words. Every claim here is enforced by the
 * code or the site's headers: keep it that way when either changes.
 */
export function PrivacyPage() {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = PRIVACY_TITLE;
    heading.current?.focus();
    return () => {
      document.title = HOME_TITLE;
    };
  }, []);

  return (
    <article className="prose" aria-labelledby="privacy-title">
      <div className="tool__crumbs">
        <a className="tool__back" href={HOME_HREF}>
          <Icon name="back" size={16} />
          All tools
        </a>
      </div>
      <h1 id="privacy-title" className="prose__title" ref={heading} tabIndex={-1}>
        Privacy
      </h1>
      <p className="prose__lede">
        Inkstay works on your files inside your browser. They are never uploaded, and nobody,
        including the people who make Inkstay, can see them.
      </p>

      <h2>Your files</h2>
      <p>
        When you choose a PDF or picture, your browser reads it and every tool does its work in this
        tab. There is no Inkstay server that receives files, so there is nothing to store, share or
        delete afterwards. Close the tab and the files are gone from Inkstay.
      </p>
      <p>
        The site tells your browser to refuse connections to anywhere except Inkstay itself, so the
        page could not send a file elsewhere even by mistake. Everything it needs, including the
        data for reading text from scans, comes from this site. The{' '}
        <a href="#check">check it yourself</a> steps at the bottom of every page show you how to
        watch this happen.
      </p>

      <h2>No tracking</h2>
      <p>
        There are no accounts, cookies, analytics, adverts or third-party scripts. Inkstay does not
        know who you are, and collects nothing about what you do.
      </p>

      <h2>What stays on your device</h2>
      <p>
        One thing, and only if you ask for it. When you add a signature and tick{' '}
        <q>Remember on this device</q>, it is kept in this browser&rsquo;s storage so you can use it
        again. It is never uploaded, but anyone using this browser could use it. To remove it,
        choose <q>Forget</q> next to it when adding a signature, or clear this site&rsquo;s data in
        your browser settings.
      </p>

      <h2>The website host</h2>
      <p>
        The site is served by Cloudflare Pages. Like any website host, Cloudflare receives the usual
        details needed to deliver pages to you, such as your IP address, your browser type and which
        pages and parts of the app were loaded (for example, the Merge page). It never receives your
        files or anything in them. Cloudflare explains how it handles this in its{' '}
        <a href="https://www.cloudflare.com/privacypolicy/">privacy policy</a>.
      </p>

      <h2>Using Inkstay</h2>
      <p>
        Inkstay is free and open source under the MIT licence, and comes as it is, without any
        warranty. Before you send or sign anything important, open the saved file and check it looks
        right.
      </p>

      <h2>Questions</h2>
      <p>
        Ask on <a href={`${REPOSITORY}/issues`}>GitHub</a>. To report a security problem privately,
        follow the steps in the <a href={`${REPOSITORY}/blob/main/SECURITY.md`}>security policy</a>.
        If this page changes, the changes will be visible in the project&rsquo;s public history.
      </p>
      <p className="prose__updated">Last updated {UPDATED}.</p>
    </article>
  );
}
