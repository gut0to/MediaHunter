import { expect, test } from 'vitest';
import { job } from '@mediahunter/contracts';
import { canApplyQueueAction, estimatedTimeRemaining, formatBytes, isActiveDownload, matchesQueueFilter, progressPercent, queueErrorDescription, queueJobContext, queueJobTitle, queueStateLabel, relativeTime, searchQueueJob, sortQueueJobs, type QueueJob } from '../src/queue';

function entry(state: QueueJob['state'], purpose: 'download' | 'probe' = 'download', errorCode: QueueJob['errorCode'] = null): QueueJob {
  return job.parse({ id: '00000000-0000-4000-8000-000000000001', state, bytesDownloaded: 0, totalBytes: null, purpose, errorCode,
    createdAt: 1_000, updatedAt: 2_000 });
}

test('active download summary excludes completed work and format probes', () => {
  expect(isActiveDownload(entry('downloading'))).toBe(true);
  expect(isActiveDownload(entry('completed'))).toBe(false);
  expect(isActiveDownload(entry('downloading', 'probe'))).toBe(false);
});

test('queue actions are limited to states that support them', () => {
  expect(canApplyQueueAction(entry('downloading'), 'pause')).toBe(true);
  expect(canApplyQueueAction(entry('failed', 'download', 'HTTP_ERROR'), 'retry')).toBe(true);
  expect(canApplyQueueAction(entry('completed'), 'cancel')).toBe(false);
  const scheduled = job.parse({ id: '00000000-0000-4000-8000-000000000001', state: 'queued',
    bytesDownloaded: 0, errorCode: 'HTTP_ERROR', nextAttemptAt: Date.now() + 5_000, createdAt: 1_000, updatedAt: 2_000 });
  expect(canApplyQueueAction(scheduled, 'retry')).toBe(true);
});

test('queue labels translate internal states into useful recovery guidance', () => {
  expect(queueStateLabel(entry('rescan_required'))).toBe('Scan again');
  expect(queueStateLabel(entry('completed', 'probe'))).toBe('Formats ready');
  expect(queueErrorDescription('EXPIRED_URL')).toContain('Scan the page again');
});

test('queue views and search match state, purpose, and failure code', () => {
  const failed = entry('failed', 'download', 'HTTP_ERROR');
  expect(matchesQueueFilter(failed, 'attention')).toBe(true);
  expect(matchesQueueFilter(failed, 'completed')).toBe(false);
  expect(searchQueueJob(failed, 'http_error')).toBe(true);
  expect(searchQueueJob(failed, 'format probe')).toBe(false);
});

test('queue search and labels use safe source and destination context', () => {
  const contextual = job.parse({ ...entry('queued'), context: {
    mediaType: 'video', delivery: 'hls', sourceOrigin: 'https://media.example', format: 'm3u8', width: 1920, height: 1080,
    agentId: '00000000-0000-4000-8000-000000000002', agentName: 'Living room', agentOnline: true,
    destinationProfileId: 'videos',
  } });
  expect(searchQueueJob(contextual, 'living room')).toBe(true);
  expect(searchQueueJob(contextual, 'media.example')).toBe(true);
  expect(queueJobTitle(contextual)).toBe('Video from media.example');
  expect(queueJobContext(contextual)).toBe('M3U8 · 1920 × 1080 · Living room / videos');
});

test('progress stays indeterminate when the Hub has no total size', () => {
  expect(progressPercent(entry('downloading'))).toBeUndefined();
  expect(progressPercent(job.parse({ id: '00000000-0000-4000-8000-000000000001', state: 'downloading',
    bytesDownloaded: 512, totalBytes: 1024, errorCode: null, createdAt: 1_000, updatedAt: 2_000 }))).toBe(50);
  expect(formatBytes(1024)).toBe('1 KB');
});

test('relative job times stay concise across useful ranges', () => {
  const now = 10 * 24 * 60 * 60 * 1000;
  expect(relativeTime(now - 20_000, now)).toBe('Just now');
  expect(relativeTime(now - 5 * 60_000, now)).toBe('5m ago');
  expect(relativeTime(now - 3 * 60 * 60_000, now)).toBe('3h ago');
  expect(relativeTime(now - 2 * 24 * 60 * 60_000, now)).toBe('2d ago');
});

test('queue sorts remain stable for timeline priority and progress views', () => {
  const make = (suffix: number, values: Partial<QueueJob>) => job.parse({
    id: `00000000-0000-4000-8000-${suffix.toString().padStart(12, '0')}`, state: 'queued', bytesDownloaded: 0,
    totalBytes: null, errorCode: null, createdAt: suffix * 100, updatedAt: suffix * 100, ...values,
  });
  const low = make(1, { priority: 'low' });
  const high = make(2, { priority: 'high' });
  const progressing = make(3, { state: 'downloading', bytesDownloaded: 75, totalBytes: 100 });
  expect(sortQueueJobs([low, high], 'oldest').map(entry => entry.id)).toEqual([low.id, high.id]);
  expect(sortQueueJobs([low, high], 'priority').map(entry => entry.id)).toEqual([high.id, low.id]);
  expect(sortQueueJobs([low, progressing], 'progress')[0].id).toBe(progressing.id);
  expect(sortQueueJobs([low, high], 'recent')[0].id).toBe(high.id);
});

test('remaining time requires a known size and positive transfer rate', () => {
  const downloading = job.parse({ id: '00000000-0000-4000-8000-000000000001', state: 'downloading',
    bytesDownloaded: 55, totalBytes: 100, errorCode: null, createdAt: 1_000, updatedAt: 2_000 });
  expect(estimatedTimeRemaining(downloading, 1)).toBe('About 45s left');
  expect(estimatedTimeRemaining(downloading, 0.5)).toBe('About 2m left');
  expect(estimatedTimeRemaining({ ...downloading, bytesDownloaded: 100 }, 10)).toBe('Finishing');
  expect(estimatedTimeRemaining(downloading, 0)).toBeUndefined();
  expect(estimatedTimeRemaining(entry('queued'), 10)).toBeUndefined();
});
