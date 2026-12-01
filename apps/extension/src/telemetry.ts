import type { QueueJob } from './queue';

export type TransferSample = { time: number; jobs: QueueJob[]; rates: Record<string, number> };

export function sampleTransferRates(previous: TransferSample, jobs: QueueJob[], time: number): TransferSample {
  const seconds = (time - previous.time) / 1000;
  const rates: Record<string, number> = {};
  if (seconds <= 0 || seconds > 30) return { time, jobs, rates };
  for (const entry of jobs) {
    if (entry.state !== 'downloading') continue;
    const old = previous.jobs.find(candidate => candidate.id === entry.id);
    if (!old || old.state !== 'downloading' || entry.bytesDownloaded < old.bytesDownloaded) continue;
    const instant = (entry.bytesDownloaded - old.bytesDownloaded) / seconds;
    const prior = previous.rates[entry.id];
    rates[entry.id] = Math.max(0, prior === undefined ? instant : prior * 0.65 + instant * 0.35);
  }
  return { time, jobs, rates };
}
