import { readFileSync } from 'node:fs'

// Keep the app version in one place so the server, MCP client and package never drift.
export const version = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version
