import test from 'node:test';
import assert from 'node:assert/strict';
import { scrub } from './scrub-attribution.mjs';

test('Given a body with AI attribution footers, when scrubbed, then footers and trailing divider are removed', () => {
  const body = [
    'Fixes #42',
    '',
    '---',
    '🤖 Generated with [Claude Code](https://claude.ai/code)',
    'Co-Authored-By: Claude <noreply@anthropic.com>',
    'https://claude.ai/code/session_123',
  ].join('\n');

  assert.equal(scrub(body), 'Fixes #42\n');
});

test('Given a body without AI attribution footers, when scrubbed, then it is returned unchanged', () => {
  const body = 'Closes #10\n\nMentions Claude Code in a normal sentence.\n';
  assert.equal(scrub(body), body);
});
