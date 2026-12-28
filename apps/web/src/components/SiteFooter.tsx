import { PRIVACY_HREF, toolHref } from '../router';
import { TOOL_GROUPS, toolsInGroup } from '../tools/registry';
import { CheckItYourself } from './CheckItYourself';

const REPOSITORY = 'https://github.com/unnikrishnangg/inkstay';

/** The privacy check, every tool by job, and where the code lives. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <CheckItYourself />
        <nav className="sitemap" aria-label="All tools">
          {TOOL_GROUPS.map((group) => (
            <div key={group.id} className="sitemap__group">
              <h2 className="sitemap__name">{group.name}</h2>
              <ul role="list">
                {toolsInGroup(group.id).map((tool) => (
                  <li key={tool.id}>
                    <a href={toolHref(tool.id)}>{tool.name}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="colophon">
          Inkstay is free and open source under the MIT licence.{' '}
          <a href={REPOSITORY}>Read the code on GitHub</a>. <a href={PRIVACY_HREF}>Privacy</a>.
        </p>
      </div>
    </footer>
  );
}
