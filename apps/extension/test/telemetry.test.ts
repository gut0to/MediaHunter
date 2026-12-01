import { expect, test } from 'vitest';
import { job } from '@mediahunter/contracts';
import { sampleTransferRates, type TransferSample } from '../src/telemetry';

const makeJob = (bytesDownloaded: number, state: 'downloading' | 'queued' = 'downloading') => job.parse({
  id: '00000000-0000-4000-8000-000000000001', state, bytesDownloaded, totalBytes: 10_000, errorCode: null,
  createdAt: 1, updatedAt: 2,
});

test('smooths active transfer rates and drops terminal or reset samples', () => {
  const first: TransferSample = { time: 1_000, jobs: [makeJob(1_000)], rates: {} };
  const second = sampleTransferRates(first, [makeJob(3_000)], 3_000);
  expect(second.rates[first.jobs[0].id]).toBe(1_000);
  const third = sampleTransferRates(second, [makeJob(4_000)], 5_000);
  expect(third.rates[first.jobs[0].id]).toBe(825);
  expect(sampleTransferRates(third, [makeJob(0)], 7_000).rates).toEqual({});
  expect(sampleTransferRates(third, [makeJob(4_000, 'queued')], 7_000).rates).toEqual({});
});

test('discards stale polling intervals instead of reporting misleading speed', () => {
  const previous: TransferSample = { time: 0, jobs: [makeJob(0)], rates: {} };
  expect(sampleTransferRates(previous, [makeJob(10_000)], 31_000).rates).toEqual({});
});
