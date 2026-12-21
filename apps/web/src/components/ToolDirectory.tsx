import { toolHref } from '../router';
import { TOOL_GROUPS, toolsInGroup, type ToolInfo } from '../tools/registry';

/** The tool list, laid out like the sections of a paper form. */
export function ToolDirectory() {
  return (
    <section id="tools" className="directory" aria-labelledby="tools-title" tabIndex={-1}>
      <h2 id="tools-title" className="directory__title">
        Tools
      </h2>
      {TOOL_GROUPS.map((group) => (
        <section key={group.id} className="group" aria-labelledby={`group-${group.id}`}>
          <header className="group__head">
            <h3 id={`group-${group.id}`} className="group__name">
              {group.name}
            </h3>
            <p className="group__summary">{group.summary}</p>
          </header>
          <ul className="group__tools" role="list">
            {toolsInGroup(group.id).map((tool) => (
              <ToolField key={tool.id} tool={tool} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

function ToolField({ tool }: { readonly tool: ToolInfo }) {
  if (tool.status === 'available') {
    return (
      <li className="field" data-status="available">
        <a className="field__link" href={toolHref(tool.id)}>
          <span className="field__name">{tool.name}</span>
          <span className="field__summary">{tool.summary}</span>
          <span className="field__status">Open {tool.name.toLowerCase()}</span>
        </a>
      </li>
    );
  }
  // Planned tools are plain list items, not disabled buttons: nothing here pretends to be clickable.
  return (
    <li className="field" data-status={tool.status}>
      <span className="field__name">{tool.name}</span>
      <span className="field__summary">{tool.summary}</span>
      <span className="field__status">Coming in {tool.release}</span>
    </li>
  );
}
