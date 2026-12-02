import { ArtifactService } from './core.ts';
import { FsStorage } from './fs-storage.ts';

export async function openService(): Promise<ArtifactService> {
  const dir = process.env['DATA_DIR'];
  if (!dir) throw new Error('DATA_DIR must be set');
  return new ArtifactService(await FsStorage.open(dir));
}
