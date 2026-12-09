import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircleHelp, FileQuestion, Image, Layers, MessageSquare, Monitor, Moon, Search, Settings2, Sun } from 'lucide-react';
import type { AssetEntry, AssetSettings, AssetStatus, Note } from '../../shared/types.ts';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toggle } from '@/components/ui/toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { AppSelect, Hint } from './controls.tsx';
import type { ThemePref } from './theme.ts';

export interface AssetFilter {
  text: string;
  kind: 'all' | 'models' | 'sprites';
  onlyOpenNotes: boolean;
  status?: AssetStatus;
}

const KIND_ICON = {
  model: <Box className="size-3.5 text-info" />,
  image: <Image className="size-3.5 text-violet-500 dark:text-violet-300" />,
  aseprite: <Layers className="size-3.5 text-warning" />,
};

// Unreviewed is the resting state, so it's a faint ring rather than a dot competing with the real statuses.
const STATUS_DOT: Record<AssetStatus, string> = {
  unreviewed: 'border border-muted-foreground/35',
  'needs-work': 'bg-warning',
  approved: 'bg-success',
};

const STATUS_LABEL: Record<AssetStatus, string> = {
  unreviewed: 'Unreviewed',
  'needs-work': 'Needs work',
  approved: 'Approved',
};

const THEME_ICON: Record<ThemePref, ReactNode> = {
  system: <Monitor />,
  light: <Sun />,
  dark: <Moon />,
};

/** Folder of an asset path ('' for the root). */
export function folderOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
}

/** Group key of the "missing assets" section, which collapses like a folder. */
export const MISSING_GROUP = '\0missing';

/** Collapsed asset-list folders, remembered per review root. */
export function useCollapsedFolders(root: string | undefined) {
  const key = `asset-review:collapsed-folders:${root ?? ''}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!root) return;
    try {
      setCollapsed(new Set(JSON.parse(localStorage.getItem(key) ?? '[]')));
    } catch {
      setCollapsed(new Set());
    }
  }, [root, key]);
  const update = useCallback(
    (fn: (s: Set<string>) => Set<string>) =>
      setCollapsed((cur) => {
        const next = fn(new Set(cur));
        try {
          if (root) localStorage.setItem(key, JSON.stringify([...next]));
        } catch {
          /* not persisted */
        }
        return next;
      }),
    [root, key],
  );
  const setFolder = useCallback((dir: string, isCollapsed: boolean) => update((s) => (isCollapsed ? s.add(dir) : s.delete(dir), s)), [update]);
  const setAll = useCallback((dirs: string[]) => update(() => new Set(dirs)), [update]);
  return { collapsed, setFolder, setAll };
}

export function AssetList(props: {
  title: string;
  root: string;
  assets: AssetEntry[];
  total: number;
  notes: Note[];
  settings: Record<string, AssetSettings>;
  selected: string | null;
  /** Paths that notes refer to but that no longer exist. */
  missing: string[];
  filter: AssetFilter;
  onFilter: (f: AssetFilter) => void;
  onSelect: (path: string) => void;
  collapsed: Set<string>;
  /** Folders are all shown open while a text filter is active. */
  searching: boolean;
  onCollapse: (dir: string, collapsed: boolean) => void;
  onCollapseAll: (dirs: string[]) => void;
  theme: ThemePref;
  onTheme: () => void;
  onSettings: () => void;
  onHelp: () => void;
}) {
  const { assets, notes, settings, selected, filter, onFilter, collapsed, searching } = props;
  const listRef = useRef<HTMLDivElement>(null);

  const openCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notes) if (n.status === 'open') m.set(n.asset, (m.get(n.asset) ?? 0) + 1);
    return m;
  }, [notes]);

  const groups = useMemo(() => {
    const g = new Map<string, AssetEntry[]>();
    for (const a of assets) {
      const dir = folderOf(a.path);
      if (!g.has(dir)) g.set(dir, []);
      g.get(dir)!.push(a);
    }
    return [...g];
  }, [assets]);

  useEffect(() => {
    listRef.current?.querySelector('[data-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  // Every collapsible group: named folders (root-level files have no header) and "missing".
  const groupKeys = [...groups.map(([dir]) => dir).filter(Boolean), ...(props.missing.length ? [MISSING_GROUP] : [])];
  const anyOpen = groupKeys.some((k) => !collapsed.has(k));
  const isOpen = (key: string) => searching || !collapsed.has(key);

  return (
    <nav className="flex h-full min-h-0 flex-col bg-card">
      <header className="flex flex-col gap-2 border-b p-3">
        <div className="-mr-1 flex items-center gap-0.5">
          <div className="min-w-0 flex-1 truncate font-semibold" title={props.root}>
            {props.title}
          </div>
          <Hint label="Interface theme" keys="T" detail={`Now: ${props.theme === 'system' ? 'auto (follows your OS)' : props.theme}. Click to cycle auto → light → dark.`}>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={props.onTheme} aria-label="Interface theme">
              {THEME_ICON[props.theme]}
            </Button>
          </Hint>
          <Hint label="Project settings" detail="Name, author, scale and ignored folders (review.config.json).">
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={props.onSettings} aria-label="Project settings">
              <Settings2 />
            </Button>
          </Hint>
          <Hint label="Shortcuts" keys="?">
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={props.onHelp} aria-label="Shortcuts">
              <CircleHelp />
            </Button>
          </Hint>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-8 pl-7"
            placeholder="Filter assets…"
            value={filter.text}
            onChange={(e) => onFilter({ ...filter, text: e.target.value })}
            onKeyDown={(e) => e.key === 'Escape' && (e.target as HTMLInputElement).blur()}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={filter.kind}
            onValueChange={(v) => v && onFilter({ ...filter, kind: v as AssetFilter['kind'] })}
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="models">3D</ToggleGroupItem>
            <ToggleGroupItem value="sprites">2D</ToggleGroupItem>
          </ToggleGroup>
          <Toggle
            variant="outline"
            size="sm"
            pressed={filter.onlyOpenNotes}
            onPressedChange={(v) => onFilter({ ...filter, onlyOpenNotes: v })}
            title="Only assets with open notes"
          >
            <MessageSquare /> Open notes
          </Toggle>
          <AppSelect
            title="Review status"
            value={filter.status ?? 'any'}
            onChange={(v) => onFilter({ ...filter, status: v === 'any' ? undefined : (v as AssetStatus) })}
            options={[
              { value: 'any', label: 'Any status' },
              { value: 'unreviewed', label: 'Unreviewed' },
              { value: 'needs-work', label: 'Needs work' },
              { value: 'approved', label: 'Approved' },
            ]}
          />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto py-1" ref={listRef}>
        {groups.map(([dir, items]) => {
          const rows = items.map((a) => {
            const status = settings[a.path]?.status ?? 'unreviewed';
            const open = openCount.get(a.path) ?? 0;
            const on = a.path === selected;
            return (
              <button
                key={a.path}
                data-selected={on}
                className={cn(
                  'flex w-full items-center gap-2 border-l-2 border-transparent py-1 pr-3 pl-4 text-left text-sm hover:bg-muted',
                  dir && 'pl-6',
                  on && 'border-primary bg-accent text-accent-foreground hover:bg-accent',
                )}
                onClick={() => props.onSelect(a.path)}
                title={a.path}
              >
                {KIND_ICON[a.kind]}
                <span className="min-w-0 flex-1 truncate">{a.path.split('/').pop()}</span>
                {open > 0 && <Badge className="h-4 min-w-4 px-1 text-[0.7rem]">{open}</Badge>}
                <span className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[status])} title={STATUS_LABEL[status]} aria-label={STATUS_LABEL[status]} />
              </button>
            );
          });
          if (!dir) return <div key="">{rows}</div>;
          const openNotes = items.reduce((n, a) => n + (openCount.get(a.path) ?? 0), 0);
          return (
            <FolderGroup
              key={dir}
              label={`${dir}/`}
              title={dir}
              count={items.length}
              openNotes={openNotes}
              open={isOpen(dir)}
              searching={searching}
              hasSelected={items.some((a) => a.path === selected)}
              onOpenChange={(o) => props.onCollapse(dir, !o)}
            >
              {rows}
            </FolderGroup>
          );
        })}
        {props.missing.length > 0 && (
          <FolderGroup
            label="missing assets (notes only)"
            title="Notes refer to these files, but they were moved or deleted"
            warning
            count={props.missing.length}
            openNotes={props.missing.reduce((n, p) => n + (openCount.get(p) ?? 0), 0)}
            open={isOpen(MISSING_GROUP)}
            searching={searching}
            hasSelected={!!selected && props.missing.includes(selected)}
            onOpenChange={(o) => props.onCollapse(MISSING_GROUP, !o)}
          >
            {props.missing.map((p) => {
              const open = openCount.get(p) ?? 0;
              const on = p === selected;
              return (
                <button
                  key={p}
                  data-selected={on}
                  className={cn(
                    'flex w-full items-center gap-2 border-l-2 border-transparent py-1 pr-3 pl-6 text-left text-sm text-muted-foreground hover:bg-muted',
                    on && 'border-warning bg-accent text-accent-foreground hover:bg-accent',
                  )}
                  onClick={() => props.onSelect(p)}
                  title={`${p} (moved or deleted)`}
                >
                  <FileQuestion className="size-3.5 text-warning" />
                  <span className="min-w-0 flex-1 truncate line-through">{p}</span>
                  {open > 0 && <Badge className="h-4 min-w-4 px-1 text-[0.7rem]">{open}</Badge>}
                </button>
              );
            })}
          </FolderGroup>
        )}
      </div>
      <footer className="flex items-center gap-1 border-t py-1 pr-1.5 pl-3 text-xs text-muted-foreground">
        <span className="flex-1 tabular-nums">
          {assets.length === props.total ? `${props.total} assets` : `${assets.length} of ${props.total} assets`}
        </span>
        {groupKeys.length > 1 && (
          <Hint label={searching ? 'Folders stay open while filtering' : anyOpen ? 'Collapse all folders' : 'Expand all folders'} side="top">
            {/* A span keeps the tooltip working while the button is disabled. */}
            <span>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground"
                disabled={searching}
                onClick={() => props.onCollapseAll(anyOpen ? groupKeys : [])}
                aria-label={anyOpen ? 'Collapse all folders' : 'Expand all folders'}
              >
                {anyOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
              </Button>
            </span>
          </Hint>
        )}
      </footer>
    </nav>
  );
}

/** A folder header that collapses its rows. Collapsed, it shows how many assets and open notes it hides. */
function FolderGroup(props: {
  label: string;
  title: string;
  count: number;
  openNotes: number;
  open: boolean;
  searching: boolean;
  hasSelected: boolean;
  warning?: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible open={props.open} onOpenChange={props.onOpenChange}>
      <CollapsibleTrigger
        disabled={props.searching}
        title={props.searching ? `${props.title} (folders stay open while filtering)` : props.title}
        className={cn(
          'group flex w-full items-center gap-1 border-l-2 border-transparent pt-2.5 pr-3 pb-1 pl-1.5 text-left font-mono text-xs text-muted-foreground hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground',
          props.warning && 'text-warning hover:text-warning',
          // The selected asset is hidden inside: mark the folder instead.
          !props.open && props.hasSelected && 'border-primary text-foreground',
        )}
      >
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        <span className="min-w-0 flex-1 truncate">{props.label}</span>
        {!props.open && props.openNotes > 0 && <Badge className="h-4 min-w-4 px-1 font-sans text-[0.7rem]">{props.openNotes}</Badge>}
        <span className="shrink-0 font-sans tabular-nums opacity-70">{props.count}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>{props.children}</CollapsibleContent>
    </Collapsible>
  );
}
