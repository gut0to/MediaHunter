import { expect, test } from 'vitest';
import { job } from '@mediahunter/contracts';
import { historyCsv } from '../src/history';

test('exports a stable metadata-only history CSV', () => {
  const entry = job.parse({ id: '00000000-0000-4000-8000-000000000001', state: 'failed', purpose: 'download',
    priority: 'high', attempts: 2, bytesDownloaded: 512, totalBytes: 1024, errorCode: 'HTTP_ERROR',
    createdAt: 0, updatedAt: 60_000, context: { mediaType: 'video', delivery: 'hls', sourceOrigin: 'https://media.example',
      format: 'm3u8', width: 1920, height: 1080, agentId: '00000000-0000-4000-8000-000000000002',
      agentName: 'Desktop, office', agentOnline: true, destinationProfileId: 'videos' } });
  const csv = historyCsv([entry]);
  expect(csv).toContain('media_type,delivery,source_origin,format,width,height,agent_name,destination_profile');
  expect(csv).toContain('video,hls,https://media.example,m3u8,1920,1080,"Desktop, office",videos');
  expect(csv).toContain('HTTP_ERROR,1970-01-01T00:00:00.000Z,1970-01-01T00:01:00.000Z');
  expect(csv).not.toContain('token=');
  expect(csv.endsWith('\r\n')).toBe(true);
});
