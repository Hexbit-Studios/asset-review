import { useEffect, useState } from 'react';
import { Check, Columns2, Crosshair, Info, MessageSquarePlus, MessageSquareText, RotateCcw, Send, Trash2 } from 'lucide-react';
import type { AssetEntry, Note, NoteAssetState, NoteStatus, NoteWithState } from '../../shared/types.ts';
import { api, fileUrl } from '../api.ts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Kbd } from '@/components/ui/kbd';
import { cn } from '@/lib/utils';

export function NotesPanel(props: {
  notes: NoteWithState[];
  assets: AssetEntry[];
  asset: string | null;
  author: string;
  focused: string | null;
  onRestore: (n: Note) => void;
  onCompare: (n: Note) => void;
  onOpenImage: (src: string) => void;
  onChanged: (n: Note) => void;
  onDeleted: (id: string) => void;
  /** Start a new note on the current asset. */
  onNew?: () => void;
}) {
  const [scope, setScope] = useState<'asset' | 'all'>('asset');
  const [show, setShow] = useState<'active' | 'all'>('active');

  // Bring the focused note (e.g. clicked from an inspector badge) into view.
  useEffect(() => {
    if (props.focused) document.querySelector('[data-focused=true]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [props.focused]);

  let list = props.notes;
  if (scope === 'asset') list = list.filter((n) => n.asset === props.asset);
  if (show === 'active') list = list.filter((n) => n.status === 'open' || n.status === 'addressed');
  list = [...list].reverse();

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-card p-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={scope} onValueChange={(v) => v && setScope(v as typeof scope)}>
          <ToggleGroupItem value="asset">This asset</ToggleGroupItem>
          <ToggleGroupItem value="all">All assets</ToggleGroupItem>
        </ToggleGroup>
        <span className="flex-1" />
        <ToggleGroup type="single" variant="outline" size="sm" value={show} onValueChange={(v) => v && setShow(v as typeof show)}>
          <ToggleGroupItem value="active">Active</ToggleGroupItem>
          <ToggleGroupItem value="all">All</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {!list.length && (
        <EmptyNotes
          title={
            props.notes.length === 0
              ? 'No notes yet'
              : scope === 'asset'
                ? show === 'active'
                  ? 'Nothing open on this asset'
                  : 'No notes on this asset'
                : 'No open notes'
          }
          hidden={show === 'active' ? props.notes.filter((n) => scope === 'all' || n.asset === props.asset).length : 0}
          onShowAll={() => setShow('all')}
          onNew={scope === 'asset' && props.asset ? props.onNew : undefined}
        />
      )}
      <div className="flex flex-col gap-2.5 p-2.5">
        {list.map((n) => (
          <NoteCard
            key={n.id}
            note={n}
            author={props.author}
            showAsset={scope === 'all'}
            assetState={n.assetState}
            focused={props.focused === n.id}
            onRestore={() => props.onRestore(n)}
            onCompare={() => props.onCompare(n)}
            onOpenImage={props.onOpenImage}
            onChanged={props.onChanged}
            onDeleted={props.onDeleted}
          />
        ))}
      </div>
    </div>
  );
}

/** Status changes offered on a note; the first is the expected next step and gets the emphasis. */
const NEXT_ACTIONS: Record<NoteStatus, [NoteStatus, string][]> = {
  open: [
    ['resolved', 'Resolve'],
    ['wontfix', "Won't fix"],
  ],
  addressed: [
    ['resolved', 'Looks good, resolve'],
    ['open', 'Still wrong, reopen'],
  ],
  resolved: [['open', 'Reopen']],
  wontfix: [['open', 'Reopen']],
};

function EmptyNotes(props: { title: string; hidden: number; onShowAll: () => void; onNew?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        <MessageSquareText className="size-5" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{props.title}</p>
        <p className="text-xs text-balance text-muted-foreground">
          Hover the viewport where something is off and press <Kbd>N</Kbd>, or use the pencil on an Info row.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {props.onNew && (
          <Button size="sm" onClick={props.onNew}>
            <MessageSquarePlus /> New note
          </Button>
        )}
        {props.hidden > 0 && (
          <Button size="sm" variant="outline" onClick={props.onShowAll}>
            Show {props.hidden} closed
          </Button>
        )}
      </div>
    </div>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const STATUS_BADGE: Record<NoteStatus, string> = {
  open: 'border-primary text-primary',
  addressed: 'border-info text-info',
  resolved: 'border-success text-success',
  wontfix: 'text-muted-foreground',
};

function NoteCard(props: {
  note: Note;
  author: string;
  showAsset: boolean;
  assetState: NoteAssetState;
  focused: boolean;
  onRestore: () => void;
  onCompare: () => void;
  onOpenImage: (src: string) => void;
  onChanged: (n: Note) => void;
  onDeleted: (id: string) => void;
}) {
  const { note } = props;
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<Note>) => {
    setBusy(true);
    try {
      props.onChanged(await fn());
    } finally {
      setBusy(false);
    }
  };
  const sendReply = () => {
    if (!reply.trim()) return;
    act(() => api.updateNote(note.id, { reply: { text: reply.trim(), author: props.author } })).then(() => setReply(''));
  };

  return (
    <div
      data-focused={props.focused}
      className={cn(
        'flex flex-col gap-2 rounded-xl border bg-background p-2.5 text-sm',
        props.focused && 'border-primary ring-2 ring-primary/30',
        (note.status === 'resolved' || note.status === 'wontfix') && 'opacity-60',
      )}
    >
      {note.screenshot && (
        <img
          src={fileUrl(note.screenshot)}
          alt="Note screenshot"
          draggable={false}
          className="w-full cursor-zoom-in rounded-md"
          onClick={() => props.onOpenImage(fileUrl(note.screenshot!))}
          title="Open full size"
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={cn('uppercase', STATUS_BADGE[note.status])}>
          {note.status === 'wontfix' ? "won't fix" : note.status}
        </Badge>
        {props.assetState === 'changed' && (
          <Badge variant="outline" className="border-warning text-warning" title="The asset's contents changed after this note was written">
            updated since
          </Badge>
        )}
        {props.assetState === 'missing' && (
          <Badge variant="outline" className="border-destructive text-destructive" title="The asset was moved or deleted after this note was written">
            asset missing
          </Badge>
        )}
        <span className="text-xs text-muted-foreground" title={new Date(note.createdAt).toLocaleString()}>
          {note.author} · {shortDate(note.createdAt)}
        </span>
      </div>
      {props.showAsset && <div className="truncate font-mono text-xs text-muted-foreground" title={note.asset}>{note.asset}</div>}
      {note.info && (
        <Badge variant="outline" className="h-auto self-start border-info whitespace-normal text-info" title="About this inspector info item (value when the note was written)">
          <Info /> {note.info.key}: <b>{note.info.value}</b>
        </Badge>
      )}
      <div className="whitespace-pre-wrap">{note.text || <i className="text-muted-foreground">(no text)</i>}</div>
      {note.replies.map((r, i) => (
        <div key={i} className={cn('border-l-2 py-0.5 pl-2 whitespace-pre-wrap', r.author === props.author ? 'border-primary' : 'border-info')}>
          <span className="font-medium">{r.author}</span>{' '}
          <span className="text-xs text-muted-foreground" title={new Date(r.at).toLocaleString()}>
            {shortDate(r.at)}
          </span>
          <div>{r.text}</div>
        </div>
      ))}
      {/* Looking at the note */}
      <div className="flex flex-wrap items-center gap-1">
        <Button size="xs" variant="secondary" onClick={props.onRestore} title="Restore the camera, frame and settings from this note">
          <Crosshair /> Go to view
        </Button>
        {note.cleanScreenshot && note.view && props.assetState !== 'missing' && (
          <Button size="xs" variant="secondary" onClick={props.onCompare} title="Go to the note's view and compare its original screenshot with the asset now (V)">
            <Columns2 /> Compare
          </Button>
        )}
        <span className="flex-1" />
        <Button
          size="icon-xs"
          variant="ghost"
          className="text-muted-foreground hover:text-destructive"
          disabled={busy}
          title="Delete note"
          aria-label="Delete note"
          onClick={async () => {
            if (!confirm('Delete this note and its screenshots?')) return;
            await api.deleteNote(note.id);
            props.onDeleted(note.id);
          }}
        >
          <Trash2 />
        </Button>
      </div>
      {/* Answering it: reply, then move it along */}
      <div className="-mx-2.5 -mb-2.5 flex flex-col gap-2 rounded-b-xl border-t bg-muted/40 p-2.5">
        <div className="flex items-end gap-1.5">
          <Textarea
            rows={1}
            className="min-h-8 bg-background py-1.5 dark:bg-background"
            placeholder="Reply… (⌘/Ctrl+Enter to send)"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) sendReply();
            }}
          />
          {reply.trim() && (
            <Button size="icon-sm" disabled={busy} onClick={sendReply} title="Send reply" aria-label="Send reply">
              <Send />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {NEXT_ACTIONS[note.status].map(([s, label], i) => {
            const main = i === 0 && (note.status === 'open' || note.status === 'addressed');
            return (
              <Button
                key={s}
                size="xs"
                variant={main ? 'outline' : 'ghost'}
                className={cn(
                  main && s === 'resolved' && 'border-success/60 text-success hover:bg-success/10 hover:text-success dark:border-success/50',
                  !main && 'text-muted-foreground',
                )}
                disabled={busy}
                onClick={() => act(() => api.updateNote(note.id, { status: s }))}
              >
                {s === 'resolved' && <Check />}
                {s === 'open' && <RotateCcw />}
                {label}
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
