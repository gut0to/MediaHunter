import { expect, test } from 'vitest';
import { job, jobInput } from '../src/index.ts';

const baseInput = {
  candidateId: '00000000-0000-4000-8000-000000000001',
  targetAgentId: '00000000-0000-4000-8000-000000000002',
  idempotencyKey: '00000000-0000-4000-8000-000000000003',
};

test('queue inputs default to normal priority and reject unknown levels', () => {
  expect(jobInput.parse(baseInput).priority).toBe('normal');
  expect(jobInput.safeParse({ ...baseInput, priority: 'urgent' }).success).toBe(false);
});

test('public jobs validate scheduling and timeline metadata', () => {
  const value = job.parse({ id: baseInput.idempotencyKey, state: 'queued', bytesDownloaded: 0,
    errorCode: null, priority: 'high', attempts: 2, nextAttemptAt: 1000, createdAt: 500, updatedAt: 900 });
  expect(value).toMatchObject({ priority: 'high', attempts: 2, nextAttemptAt: 1000, createdAt: 500, updatedAt: 900 });
  expect(job.safeParse({ ...value, attempts: -1 }).success).toBe(false);
  expect(job.safeParse({ ...value, updatedAt: -1 }).success).toBe(false);
});

test('public jobs carry safe media and agent context without a source URL', () => {
  const value = job.parse({
    id: baseInput.idempotencyKey, state: 'queued', bytesDownloaded: 0, errorCode: null, createdAt: 1, updatedAt: 2,
    context: { mediaType: 'video', delivery: 'hls', sourceOrigin: 'https://media.example', format: 'm3u8',
      width: 1920, height: 1080, agentId: baseInput.targetAgentId, agentName: 'Desktop', agentOnline: true,
      destinationProfileId: 'videos' },
  });
  expect(value.context).toMatchObject({ mediaType: 'video', delivery: 'hls', agentName: 'Desktop' });
  expect(JSON.stringify(value)).not.toContain('token=');
});
