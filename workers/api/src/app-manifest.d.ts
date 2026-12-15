// The build of the React app writes this file (npm run build:app, workers/api/app). It is not in git, so the type is stated here.
declare module "*/.vite/manifest.json" {
  const manifest: Record<string, { file: string; css?: string[]; isEntry?: boolean }>;
  export default manifest;
}
