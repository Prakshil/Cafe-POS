import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

// Load backend/.env if present, then fall back to monorepo root .env
const envCandidates = [
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../../.env'),
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}
