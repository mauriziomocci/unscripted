import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const ASSET = join(ROOT, 'packages', 'core', 'prompts', 'it', 'archive-generate.md');

/**
 * SHA-256 of the generator prompt, as ported from `archfuturo.js:70-108`. The
 * text is game content the goldens depend on: a formatter or an editor that
 * touches one byte changes what the model is asked. Changing the prompt on
 * purpose means changing this value in the same commit, with the reason.
 */
const ARCHIVE_GENERATE_SHA256 = 'c2dd7154e4a49145b392059ef4ddeaa13e821a975e8e52f38881a1eb7f311aa4';

describe('the archive generator prompt asset', () => {
  it('is byte for byte the text that was ported', () => {
    const digest = createHash('sha256').update(readFileSync(ASSET)).digest('hex');
    expect(digest).toBe(ARCHIVE_GENERATE_SHA256);
  });

  it('is left alone by Prettier', () => {
    const prettier = join(ROOT, 'node_modules', '.bin', 'prettier');
    const run = spawnSync(prettier, ['--check', ASSET], { cwd: ROOT, encoding: 'utf8' });
    expect(run.error).toBeUndefined();
    expect(run.status, run.stdout + run.stderr).toBe(0);
  });

  it('has an .editorconfig section that stops editors from trimming or appending', () => {
    const editorconfig = readFileSync(join(ROOT, '.editorconfig'), 'utf8');
    const section = /^\[packages\/core\/prompts\/\*\*\]\n((?:(?!\[).+\n?)*)/m.exec(editorconfig);
    expect(section?.[1]).toContain('trim_trailing_whitespace = false');
    expect(section?.[1]).toContain('insert_final_newline = false');
  });
});
