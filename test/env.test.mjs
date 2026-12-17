import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { findMagpieBinary, isLocalUrl, magpieGatewayReachable, magpieRootUrl } from '../lib/magpie-env.js'

test('findMagpieBinary：MAGPIE_BIN、PATH 与 ~/.local/bin，找不到返回 null', () => {
  const home = mkdtempSync(join(tmpdir(), 'usage-board-env-'))
  const bin = join(home, 'custom-bin')
  mkdirSync(bin)
  const file = join(bin, 'magpie')
  writeFileSync(file, '#!/bin/sh\n')
  chmodSync(file, 0o755)
  try {
    assert.equal(findMagpieBinary({ env: { PATH: '' }, home }), null)
    assert.equal(findMagpieBinary({ env: { PATH: '', MAGPIE_BIN: file }, home }), file)
    assert.equal(findMagpieBinary({ env: { PATH: bin }, home }), file)

    const local = join(home, '.local', 'bin')
    mkdirSync(local, { recursive: true })
    const localFile = join(local, 'magpie')
    writeFileSync(localFile, '#!/bin/sh\n')
    chmodSync(localFile, 0o755)
    assert.equal(findMagpieBinary({ env: { PATH: '' }, home }), localFile)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('isLocalUrl 只把回环地址视为本机，magpieRootUrl 去掉 /v1 与尾斜杠', () => {
  assert.equal(isLocalUrl('http://127.0.0.1:3425'), true)
  assert.equal(isLocalUrl('http://localhost:3425/v1'), true)
  assert.equal(isLocalUrl('http://[::1]:3425'), true)
  assert.equal(isLocalUrl('http://192.168.1.8:3425'), false)
  assert.equal(isLocalUrl('not a url'), false)
  assert.equal(magpieRootUrl('http://127.0.0.1:3425/v1/'), 'http://127.0.0.1:3425')
  assert.equal(magpieRootUrl('http://127.0.0.1:3425/'), 'http://127.0.0.1:3425')
})

test('magpieGatewayReachable：有 HTTP 响应（含 401）算在监听，连接失败算不在', async () => {
  const server = createServer((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end('{}')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    assert.equal(await magpieGatewayReachable(`http://127.0.0.1:${port}`), true)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  assert.equal(await magpieGatewayReachable(`http://127.0.0.1:${port}`, { timeoutMs: 300 }), false)
})
