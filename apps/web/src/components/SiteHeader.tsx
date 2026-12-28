import { useRef } from 'react';
import { HOME_HREF, toolHref } from '../router';
import { findTool, QUICK_TOOLS, TOOL_GROUPS, toolsInGroup } from '../tools/registry';
import { Icon, ToolIcon } from './Icon';

const REPOSITORY = 'https://github.com/unnikrishnangg/inkstay';

/** The bar on every page: home, every tool by job, the most used tools, and the privacy promise. */
export function SiteHeader({ currentTool }: { readonly currentTool: string | undefined }) {
  const menu = useRef<HTMLDivElement>(null);
  const quick = QUICK_TOOLS.map((id) => findTool(id)).filter((tool) => tool !== undefined);

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <a className="wordmark" href={HOME_HREF}>
          Inkstay
        </a>

        <nav className="site-nav" aria-label="Main">
          <button type="button" className="site-nav__menu" popoverTarget="tool-menu">
            Tools
            <Icon name="down" size={16} />
          </button>
          <ul className="site-nav__quick" role="list">
            {quick.map((tool) => (
              <li key={tool.id}>
                <a
                  className="site-nav__link"
                  href={toolHref(tool.id)}
                  aria-current={tool.id === currentTool ? 'page' : undefined}
                >
                  {tool.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="site-header__end">
          <a className="local-badge" href="#check">
            <Icon name="shield" size={18} />
            <span className="local-badge__text">Files stay on this device</span>
          </a>
          <a className="icon-link" href={REPOSITORY} aria-label="Source code on GitHub">
            <Icon name="code" size={20} />
          </a>
        </div>
      </div>

      <div id="tool-menu" className="tool-menu" popover="auto" ref={menu}>
        <div className="tool-menu__groups">
          {TOOL_GROUPS.map((group) => (
            <section key={group.id} className="tool-menu__group" data-group={group.id}>
              <h2 className="tool-menu__name">{group.name}</h2>
              <ul role="list">
                {toolsInGroup(group.id).map((tool) => (
                  <li key={tool.id}>
                    <a
                      className="tool-menu__link"
                      href={toolHref(tool.id)}
                      aria-current={tool.id === currentTool ? 'page' : undefined}
                      onClick={() => menu.current?.hidePopover()}
                    >
                      <ToolIcon id={tool.id} size={20} />
                      {tool.name}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </header>
  );
}
