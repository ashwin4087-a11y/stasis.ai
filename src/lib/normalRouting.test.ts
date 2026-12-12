import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveNormalAppRoute } from './normalRouting';

test('resolveNormalAppRoute maps landing, workspace, and invalid routes explicitly', () => {
  assert.equal(resolveNormalAppRoute('/'), 'landing');
  assert.equal(resolveNormalAppRoute('/index.html'), 'landing');
  assert.equal(resolveNormalAppRoute('/workspace'), 'workspace');
  assert.equal(resolveNormalAppRoute('/workspace/'), 'workspace');
  assert.equal(resolveNormalAppRoute('/workspace/documents'), 'workspace');
  assert.equal(resolveNormalAppRoute('/nonexistent'), 'not_found');
  assert.equal(resolveNormalAppRoute('/login'), 'not_found');
  assert.equal(resolveNormalAppRoute('/admin/config'), 'not_found');
});
