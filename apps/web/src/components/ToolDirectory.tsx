import { useState } from 'react';
import { toolHref } from '../router';
import { TOOL_GROUPS, TOOLS, type ToolGroupId, type ToolInfo } from '../tools/registry';
import { ToolIcon } from './Icon';

type Filter = ToolGroupId | 'all';

/** Every tool, filterable by the job it does. Each tile is a link to the tool. */
export function ToolDirectory() {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = filter === 'all' ? TOOLS : TOOLS.filter((tool) => tool.group === filter);
  const group = TOOL_GROUPS.find((g) => g.id === filter);

  return (
    <section id="tools" className="directory" aria-labelledby="tools-title" tabIndex={-1}>
      <h2 id="tools-title" className="visually-hidden">
        Tools
      </h2>
      <div className="filters" role="group" aria-label="Show tools for">
        <FilterButton
          label="All tools"
          active={filter === 'all'}
          onClick={() => setFilter('all')}
        />
        {TOOL_GROUPS.map((g) => (
          <FilterButton
            key={g.id}
            label={g.name}
            group={g.id}
            active={filter === g.id}
            onClick={() => setFilter(g.id)}
          />
        ))}
      </div>
      <p className="directory__summary" aria-live="polite">
        {group ? group.summary : `${TOOLS.length} tools, all working offline in this tab.`}
      </p>
      <ul className="tiles" role="list">
        {shown.map((tool) => (
          <ToolTile key={tool.id} tool={tool} />
        ))}
      </ul>
    </section>
  );
}

function FilterButton({
  label,
  group,
  active,
  onClick,
}: {
  readonly label: string;
  readonly group?: ToolGroupId;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="filter"
      data-group={group}
      aria-pressed={active}
      onClick={onClick}
    >
      {group && <span className="filter__swatch" aria-hidden="true" />}
      {label}
    </button>
  );
}

function ToolTile({ tool }: { readonly tool: ToolInfo }) {
  return (
    <li className="tile" data-group={tool.group}>
      <a className="tile__link" href={toolHref(tool.id)}>
        <ToolIcon id={tool.id} size={28} className="tile__icon" />
        <span className="tile__name">{tool.name}</span>
        <span className="tile__summary">{tool.summary}</span>
      </a>
    </li>
  );
}
