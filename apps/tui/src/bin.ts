import { join } from 'node:path';
import { startTui } from './run.js';

const dataDir =
  process.env['CONDUIT_DATA_DIR'] ?? join(process.env['HOME'] ?? '.', '.conduit', 'data');
startTui({ dataDir, workspaceRoot: process.cwd() });
