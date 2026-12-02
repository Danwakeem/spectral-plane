import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { ArtifactService } from '../src/core.ts';
import { FsStorage } from '../src/fs-storage.ts';

export async function tempDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'artifacts-test-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

export async function openService(dir: string): Promise<ArtifactService> {
  return ArtifactService.create(await FsStorage.open(dir));
}
