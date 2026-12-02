import { ArtifactService } from './core.ts';
import { FsStorage } from './fs-storage.ts';

/** Builds the service over the filesystem store named by DATA_DIR. */
export async function openServiceFromEnv(): Promise<ArtifactService> {
  const dataDir = process.env.DATA_DIR;
  if (!dataDir) throw new Error('DATA_DIR environment variable is required');
  return new ArtifactService(await FsStorage.open(dataDir));
}
