// A config read as text by rate-limit.test.ts (the test runner's `?raw`).
declare module "*.jsonc?raw" {
  const text: string;
  export default text;
}
