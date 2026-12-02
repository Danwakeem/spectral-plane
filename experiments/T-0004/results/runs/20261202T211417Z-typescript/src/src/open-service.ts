import { ArtifactService } from './core.ts';
import { FsStorage } from './fs-storage.ts';

export async function openServiceFromEnv(): Promise<ArtifactService> {
  const dataDir = process.env.DATA_DIR;
  if (!dataDir) throw new Error('DATA_DIR must be set');
  return ArtifactService.create(await FsStorage.open(dataDir));
}
