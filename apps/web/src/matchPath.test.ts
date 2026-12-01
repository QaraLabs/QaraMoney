import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchPath } from './matchPath.ts'

test('matchPath: exact segments, decoded params, trailing slash, no partial matches', () => {
  assert.deepEqual(matchPath('/accounts', '/accounts'), {})
  assert.deepEqual(matchPath('/accounts', '/accounts/'), {})
  assert.deepEqual(matchPath('/accounts/:id', '/accounts/a%20b'), { id: 'a b' })
  assert.equal(matchPath('/accounts/:id', '/accounts'), null)
  assert.equal(matchPath('/accounts', '/accounts/42'), null)
  assert.equal(matchPath('/plans', '/accounts'), null)
})
