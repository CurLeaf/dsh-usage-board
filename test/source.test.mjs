import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createSourceStore, providerView, resolveSelection, SourceError } from '../lib/source.js'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'usage-board-source-'))
}

test('source.json 只存 provider id，且是 0600', () => {
  const dir = tempDir()
  try {
    const store = createSourceStore(dir)
    assert.equal(store.provider, null)
    store.save('magpie')
    assert.equal(store.provider, 'magpie')
    const raw = JSON.parse(readFileSync(store.path, 'utf8'))
    assert.deepEqual(Object.keys(raw), ['provider'])
    assert.equal(raw.provider, 'magpie')
    assert.equal(statSync(store.path).mode & 0o777, 0o600)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('保存空 id 被拒绝', () => {
  const dir = tempDir()
  try {
    const store = createSourceStore(dir)
    assert.throws(() => store.save(''), SourceError)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('重新创建 store 会读回上次的选择', () => {
  const dir = tempDir()
  try {
    createSourceStore(dir).save('magpie')
    assert.equal(createSourceStore(dir).provider, 'magpie')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('损坏的 source.json 视为未选择', () => {
  const dir = tempDir()
  try {
    const store = createSourceStore(dir)
    store.save('magpie')
    // 直接覆盖成非法 JSON
    writeFileSync(store.path, '{oops')
    assert.equal(createSourceStore(dir).provider, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('resolveSelection：存过的优先，失效回落默认', () => {
  const providers = [{ id: 'magpie-a' }, { id: 'magpie-b' }]
  assert.equal(resolveSelection(providers, 'magpie-b', 'magpie-a').id, 'magpie-b')
  assert.equal(resolveSelection(providers, 'gone', 'magpie-b').id, 'magpie-b')
  assert.equal(resolveSelection(providers, null, 'magpie-a').id, 'magpie-a')
  // 默认值也失效时取第一个（归一化阶段已保证默认合法，这里只是兜住顺序）
  assert.equal(resolveSelection(providers, null, 'gone').id, 'magpie-a')
})

test('providerView 只暴露密钥状态，不含密钥', () => {
  const view = providerView({
    provider: { id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425' },
    selected: true,
    keyStatus: 'configured',
  })
  assert.deepEqual(view, {
    id: 'magpie',
    kind: 'magpie',
    name: 'Magpie',
    baseUrl: 'http://127.0.0.1:3425',
    selected: true,
    credentials: { key: 'configured' },
  })
  assert.equal(JSON.stringify(view).includes('sk-'), false)
})
