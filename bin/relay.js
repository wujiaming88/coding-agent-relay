#!/usr/bin/env node
import('../dist/src/cli.js').catch((error) => {
  console.error(`relay: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
