import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMeta, parsePagination } from '../../src/utils/pagination.js';

test('parsePagination defaults and clamps', () => {
  assert.deepEqual(parsePagination({}), { page: 1, pageSize: 10, offset: 0 });
  assert.deepEqual(parsePagination({ page: '2', pageSize: '5' }), { page: 2, pageSize: 5, offset: 5 });
  assert.deepEqual(parsePagination({ page: '-1', pageSize: '999' }), { page: 1, pageSize: 50, offset: 0 });
});

test('buildMeta', () => {
  assert.deepEqual(buildMeta(25, 2, 10), { total: 25, page: 2, pageSize: 10, totalPages: 3 });
  assert.deepEqual(buildMeta(0, 1, 10), { total: 0, page: 1, pageSize: 10, totalPages: 1 });
});
