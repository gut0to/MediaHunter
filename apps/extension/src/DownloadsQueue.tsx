import { useEffect, useState } from 'react';
import { canApplyQueueAction, eligibleQueueJobs, estimatedTimeRemaining, formatBytes, progressPercent, queueErrorDescription, queueFilterCount, queueFilters, queueJobContext, queueJobTitle, queueSorts, matchesQueueFilter, queuePriorityLabel, queueStateLabel, relativeTime, retryCountdown, searchQueueJob, sortQueueJobs, type QueueAction, type QueueFilter, type QueueJob, type QueueSort } from './queue';

type Props = { jobs: QueueJob[]; rates?: Record<string, number>; online: boolean; busy: boolean;
  agents: { id: string; name: string; online: boolean; profiles: string[] }[];
  onAction: (id: string, action: QueueAction) => void; onBulkAction: (ids: string[], action: QueueAction) => void;
  onPriority: (id: string, priority: QueueJob['priority']) => void;
  onTarget: (id: string, agentId: string, profileId: string) => void;
  onOpen: (id: string, action: 'file' | 'folder') => void;
  onExport: (format: 'json' | 'csv') => void; onClear: () => void };

export function DownloadsQueue({ jobs, rates = {}, online, busy, agents, onAction, onBulkAction, onPriority, onTarget, onOpen, onExport, onClear }: Props) {
  const [filter, setFilter] = useState<QueueFilter>('active');
  const [sort, setSort] = useState<QueueSort>('recent');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const visible = sortQueueJobs(jobs.filter(entry => matchesQueueFilter(entry, filter) && searchQueueJob(entry, query)), sort);
  const selectable = visible.filter(entry => (['pause', 'retry', 'cancel'] as const).some(action => canApplyQueueAction(entry, action)));
  const selected = selectable.filter(entry => selectedIds.includes(entry.id));
  const eligible = (action: QueueAction) => eligibleQueueJobs(selected, action);
  useEffect(() => {
    const actionable = new Set(jobs.filter(entry => (['pause', 'retry', 'cancel'] as const)
      .some(action => canApplyQueueAction(entry, action))).map(entry => entry.id));
    setSelectedIds(current => {
      const next = current.filter(id => actionable.has(id));
      return next.length === current.length ? current : next;
    });
  }, [jobs]);
  const setFilterAndClear = (value: QueueFilter) => { setFilter(value); setSelectedIds([]); };
  const runBulkAction = (action: QueueAction) => {
    const entries = eligible(action);
    if (action === 'cancel' && !window.confirm(`Cancel ${entries.length} selected downloads?`)) return;
    onBulkAction(entries.map(entry => entry.id), action);
    setSelectedIds([]);
  };

  return <section aria-label="Downloads" className="download-queue">
    <h2>Downloads <small>{queueFilterCount(jobs, filter)}</small></h2>
    <div className="queue-filters" role="group" aria-label="Filter downloads">
      {queueFilters.map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilterAndClear(value)}>
        {value === 'active' ? 'Active' : value === 'completed' ? 'Completed' : value === 'attention' ? 'Needs attention' : 'All'}
        <span>{queueFilterCount(jobs, value)}</span>
      </button>)}
    </div>
    <label>Search downloads<input type="search" value={query} onChange={event => { setQuery(event.target.value); setSelectedIds([]); }}
      placeholder="Task ID, status, or error" /></label>
    <div className="queue-tools">
      <label>Sort<select value={sort} onChange={event => setSort(event.target.value as QueueSort)}>
        {queueSorts.map(value => <option key={value} value={value}>{value === 'recent' ? 'Recently updated' :
          value === 'oldest' ? 'Oldest first' : value === 'priority' ? 'Priority' : 'Progress'}</option>)}
      </select></label>
      <button className="secondary" disabled={busy} onClick={() => onExport('json')}>Export JSON</button>
      <button className="secondary" disabled={busy} onClick={() => onExport('csv')}>Export CSV</button>
      <button className="secondary" disabled={busy || !online} onClick={onClear}>Clear finished history</button>
    </div>
    {selectable.length > 0 && <div className="queue-bulk-actions">
      <button className="secondary" onClick={() => setSelectedIds(selected.length === selectable.length ? [] : selectable.map(entry => entry.id))}>
        {selected.length === selectable.length ? 'Clear selection' : 'Select actionable'}
      </button>
      {(['pause', 'retry', 'cancel'] as const).map(action => eligible(action).length > 0 && <button key={action}
        className={action === 'cancel' ? 'secondary' : undefined} disabled={busy || !online}
        onClick={() => runBulkAction(action)}>{action === 'retry' ? 'Resume / retry' : action[0].toUpperCase() + action.slice(1)} selected ({eligible(action).length})</button>)}
    </div>}
    {!visible.length && <div className="queue-empty" role="status">
      <p>{query ? 'No downloads match this search.' : filter === 'active' ? 'No active downloads. New jobs will appear here.' :
        filter === 'completed' ? 'No completed downloads yet.' : filter === 'attention' ? 'No downloads need attention.' : 'No downloads queued yet.'}</p>
      {query && <button className="secondary" onClick={() => setQuery('')}>Clear search</button>}
    </div>}
    {visible.map(entry => <article className="queue-job" key={entry.id}>
      {selectable.includes(entry) && <input type="checkbox" aria-label={`Select task ${entry.id.slice(0, 8)}`}
        checked={selectedIds.includes(entry.id)} onChange={event => setSelectedIds(current => event.target.checked ? [...current, entry.id] : current.filter(id => id !== entry.id))} />}
      <div className="queue-job-copy">
        <strong>{queueJobTitle(entry)}</strong>
        <small>{queueStateLabel(entry)} · {entry.id.slice(0, 8)} · {queuePriorityLabel(entry.priority)}{entry.attempts > 0 ? ` · Attempt ${entry.attempts} of 3` : ''}</small>
        {queueJobContext(entry) && <small>{queueJobContext(entry)}</small>}
        {entry.context && !entry.context.agentOnline && ['queued', 'leased', 'downloading'].includes(entry.state) &&
          <small className="queue-warning">Target agent is offline. The download will wait.</small>}
        <small>Updated {relativeTime(entry.updatedAt)}</small>
        {retryCountdown(entry) && <small>{retryCountdown(entry)}</small>}
        {entry.state === 'downloading' && <>
          <progress aria-label={`Progress for task ${entry.id.slice(0, 8)}`} max={entry.totalBytes || undefined}
            value={progressPercent(entry) === undefined ? undefined : Math.min(entry.bytesDownloaded, entry.totalBytes!)} />
          <small>{entry.totalBytes ? `${formatBytes(entry.bytesDownloaded)} of ${formatBytes(entry.totalBytes)} · ${progressPercent(entry)}%` :
            `${formatBytes(entry.bytesDownloaded)} received · total size unknown`}</small>
          {rates[entry.id] > 0 && <small>{formatBytes(rates[entry.id])}/s</small>}
          {estimatedTimeRemaining(entry, rates[entry.id] ?? 0) && <small>{estimatedTimeRemaining(entry, rates[entry.id] ?? 0)}</small>}
        </>}
        {queueErrorDescription(entry.errorCode) && <small className="queue-error">{queueErrorDescription(entry.errorCode)}</small>}
      </div>
      <div className="job-actions">
        {entry.state === 'completed' && entry.purpose !== 'probe' && <>
          <button disabled={busy || !online} onClick={() => onOpen(entry.id, 'file')}>Open file</button>
          <button className="secondary" disabled={busy || !online} onClick={() => onOpen(entry.id, 'folder')}>Open folder</button>
        </>}
        {['queued', 'paused'].includes(entry.state) && <label>Priority<select aria-label={`Priority for task ${entry.id.slice(0, 8)}`}
          value={entry.priority} disabled={busy || !online}
          onChange={event => onPriority(entry.id, event.target.value as QueueJob['priority'])}>
          <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
        </select></label>}
        {entry.context && ['queued', 'paused'].includes(entry.state) && <label>Destination<select
          aria-label={`Destination for task ${entry.id.slice(0, 8)}`} disabled={busy || !online}
          value={`${entry.context.agentId}:${entry.context.destinationProfileId}`}
          onChange={event => {
            const separator = event.target.value.indexOf(':');
            onTarget(entry.id, event.target.value.slice(0, separator), event.target.value.slice(separator + 1));
          }}>
          {agents.flatMap(agent => agent.profiles.map(profile => <option key={`${agent.id}:${profile}`} value={`${agent.id}:${profile}`}>
            {agent.name} / {profile}{agent.online ? '' : ' (offline)'}
          </option>))}
        </select></label>}
        {(['pause', 'retry', 'cancel'] as const).filter(action => canApplyQueueAction(entry, action)).map(action => <button
        key={action} className={action === 'cancel' ? 'secondary' : undefined} disabled={busy || !online}
        onClick={() => action !== 'cancel' || window.confirm('Cancel this download?') ? onAction(entry.id, action) : undefined}>
        {action === 'retry' ? entry.state === 'paused' ? 'Resume' : entry.state === 'queued' ? 'Retry now' : 'Retry' : action[0].toUpperCase() + action.slice(1)}
      </button>)}</div>
    </article>)}
  </section>;
}
