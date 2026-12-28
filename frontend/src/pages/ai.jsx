import { ArrowUp, Bot, MessageSquarePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PageHeader, Panel } from '@/components/panel.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Button, IconButton } from '@/components/ui/button.jsx';
import { Confirm } from '@/components/ui/overlay.jsx';
import { Empty, Loaded, Skeleton } from '@/components/ui/states.jsx';
import { api } from '@/lib/api.js';
import { cn } from '@/lib/cn.js';
import { ago, label } from '@/lib/format.js';
import { useGet, useSend } from '@/lib/query.js';
import { useAuth, useCan } from '@/stores/auth.js';

const TOOLS = { get_current_state: 'current state', get_history: 'stored history', find_anomalies: 'unusual hours', get_alerts: 'open alerts', list_simulations: 'finished simulations', run_traffic_what_if: 'a new traffic simulation' };

export default function Ai() {
  const status = useGet('/ai/status');
  return (
    <div className="flex h-[calc(100dvh-6rem)] min-h-120 flex-col">
      <PageHeader title="NEO AI" description="Ask about the city in your own words. Answers use only the records you are allowed to see." actions={status.data?.available && <Badge tone="ai" icon={Bot}>{status.data.label}</Badge>} />
      <Loaded query={status} skeleton={<Skeleton className="flex-1" />}>
        {(s) => (s.available ? <Assistant info={s} /> : <Panel className="flex-1" bodyClassName="grid place-content-center"><Empty icon={Bot} title="NEO AI is not available">{s.reason}</Empty></Panel>)}
      </Loaded>
    </div>
  );
}

function Assistant({ info }) {
  const user = useAuth((s) => s.user);
  const canRun = useCan('simulations:run');
  const [id, setId] = useState(null);
  const [draft, setDraft] = useState('');
  const [current, setCurrent] = useState(null); // the conversation on screen
  const history = useGet('/ai/conversations', { limit: 30 });
  const stored = useGet(id && current?.id !== id ? `/ai/conversations/${id}` : null, null, { placeholderData: undefined });
  const conversation = current?.id === id ? current : stored.data;
  const input = useRef(null);
  const end = useRef(null);
  const ask = useSend((message) => api.post('/ai/chat', { message, conversation: id ?? undefined }), {
    refresh: ['/ai/conversations', '/simulations'], onSuccess: (c) => { setCurrent(c); setId(c.id); }, onError: (_, message) => setDraft(message),
  });
  const remove = useSend((target) => api.delete(`/ai/conversations/${target}`), { refresh: ['/ai/conversations'], onSuccess: (_, target) => { if (target === id) start(); } });
  const start = () => { setId(null); setCurrent(null); ask.reset(); input.current?.focus(); };
  const send = (text) => { const message = text.trim(); if (message.length < 2 || ask.isPending) return; setDraft(''); ask.mutate(message); };
  const messages = id ? conversation?.messages ?? [] : [];
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, ask.isPending]);

  const questions = ['Which district has the highest congestion?', 'How can we reduce energy consumption?', 'Were there any unusual hours this week?', ...(canRun ? ['What happens if traffic increases by 20%?'] : ['How has air quality changed over the past week?']), 'Compare the latest traffic simulations'];
  return (
    <div className={cn('grid min-h-0 flex-1 gap-4', !user.isDemo && 'lg:grid-cols-[16rem_minmax(0,1fr)]')}>
      {!user.isDemo && (
        <Panel title="Conversations" className="max-lg:hidden" bodyClassName="min-w-0 overflow-x-hidden overflow-y-auto p-1.5" actions={<IconButton label="New conversation" icon={MessageSquarePlus} size="icon-sm" onClick={start} />}>
          <Loaded query={history} empty={<p className="px-2.5 py-3 text-sm text-muted">Your conversations are kept here. Only you can open them.</p>}>
            {(list) => (
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
                {list.map((c) => (
                  <li key={c.id} className={cn('group flex items-center rounded-md pr-1 hover:bg-surface', c.id === id && 'bg-raised')}>
                    <button type="button" aria-current={c.id === id || undefined} onClick={() => { setId(c.id); ask.reset(); }} className="min-w-0 flex-1 px-2.5 py-2 text-left"><span className="block truncate font-medium">{c.title}</span><span className="text-xs text-muted">{ago(c.updatedAt)}</span></button>
                    <Confirm title="Delete this conversation?" body="It cannot be restored." action="Delete" onConfirm={() => remove.mutateAsync(c.id)} trigger={(open) => <IconButton label={`Delete ${c.title}`} icon={Trash2} size="icon-sm" onClick={open} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" />} />
                  </li>
                ))}
              </ul>
            )}
          </Loaded>
        </Panel>
      )}
      <section aria-label="Conversation" className="flex min-h-0 flex-col rounded-lg border bg-panel">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6" aria-live="polite">
          <div className="mx-auto grid max-w-3xl gap-6 py-6">
            {!messages.length && !ask.isPending && (id ? <Loaded query={stored} skeleton={<Skeleton className="h-24" />}>{() => null}</Loaded> : (
              <div className="grid gap-4 pt-6 sm:pt-14">
                <div><h2 className="text-xl font-semibold">What do you want to know about Neo City?</h2><p className="mt-1 max-w-[62ch] text-muted">{info.isLanguageModel ? 'NEO AI reads the city model with a fixed set of tools and can run a traffic simulation for you.' : 'This is the built-in analyst. It recognises questions about traffic, energy, air, alerts and simulations and answers from the city model. It is not a language model.'}</p></div>
                <ul className="grid gap-1.5 sm:justify-items-start">{questions.map((q) => <li key={q}><button type="button" onClick={() => send(q)} className="w-full rounded-md border border-line-strong px-3.5 py-2 text-left font-medium transition-colors hover:border-ai hover:bg-surface">{q}</button></li>)}</ul>
              </div>
            ))}
            {messages.map((m, i) => <Message key={`${m.at}${i}`} {...m} />)}
            {ask.isPending && <><Message role="user" content={ask.variables} /><div role="status" className="grid gap-2"><span className="sr-only">NEO AI is working on the answer</span><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div></>}
            {ask.isError && <p role="alert" className="rounded-md border border-danger/50 bg-danger/10 px-4 py-2.5">{ask.error.message}</p>}
            <div ref={end} />
          </div>
        </div>
        <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea ref={input} aria-label="Your question" rows={1} maxLength={2000} value={draft} placeholder="Ask about traffic, energy, air quality, alerts or simulations" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }} className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-md border border-line-strong bg-bg/60 px-3.5 py-2.5 text-base focus-visible:border-ai focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-ai pointer-coarse:text-[1rem]" />
            <Button type="submit" variant="ai" size="icon" className="size-11" aria-label="Send" busy={ask.isPending} disabled={draft.trim().length < 2}><ArrowUp aria-hidden /></Button>
            {(id || user.isDemo) && <IconButton label="New conversation" icon={MessageSquarePlus} className={cn('size-11', !user.isDemo && 'lg:hidden')} onClick={start} />}
          </div>
          <p className="mx-auto mt-2 max-w-3xl text-xs text-muted">Answers describe a fictional city and can be wrong. Check the figures before you rely on them.</p>
        </form>
      </section>
    </div>
  );
}

function Message({ role, content, toolsUsed }) {
  if (role === 'user') return <p className="ml-auto max-w-[85%] rounded-lg bg-raised px-4 py-2.5 break-words whitespace-pre-wrap">{content}</p>;
  return (
    <article className="grid gap-2">
      <RichText text={content} />
      {toolsUsed?.length > 0 && <p className="text-sm text-muted">Based on {[...new Set(toolsUsed)].map((t) => TOOLS[t] ?? label(t).toLowerCase()).join(', ')}.</p>}
    </article>
  );
}

// Paragraphs, "- " lists and **bold**: the only formatting the assistant is told to use. Never HTML.
const inline = (text) => text.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
export function RichText({ text }) {
  const blocks = [];
  for (const line of text.split('\n')) {
    const item = line.match(/^\s*[-*•]\s+(.*)$/)?.[1];
    const last = blocks.at(-1);
    if (item !== undefined) { if (last?.items) last.items.push(item); else blocks.push({ items: [item] }); }
    else if (!line.trim()) blocks.push({});
    else if (last?.text) last.text += ` ${line.trim()}`;
    else blocks.push({ text: line.replace(/^#+\s*/, '').trim() });
  }
  return <div className="grid max-w-[70ch] gap-3 break-words">{blocks.filter((b) => b.text || b.items).map((b, i) => (b.items ? <ul key={i} className="grid list-disc gap-1 pl-5 marker:text-muted">{b.items.map((x, k) => <li key={k}>{inline(x)}</li>)}</ul> : <p key={i}>{inline(b.text)}</p>))}</div>;
}
