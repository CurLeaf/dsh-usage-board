import assert from 'node:assert/strict'
import { test } from 'node:test'

import { normalizeConfig } from '../index.js'

const MAGPIE = {
  providers: [
    { id: 'magpie', kind: 'magpie', baseUrl: 'http://127.0.0.1:3425/' },
  ],
}

test('magpie 网关套用默认 keyRef，baseUrl 去掉尾斜杠', () => {
  const config = normalizeConfig(MAGPIE)
  const [magpie] = config.providers
  assert.equal(magpie.kind, 'magpie')
  assert.equal(magpie.keyRef, 'MAGPIE_GATEWAY_KEY')
  assert.equal(magpie.accessTokenRef, undefined)
  assert.equal(magpie.quotaPerUnit, undefined)
  assert.equal(magpie.userId, undefined)
  assert.equal(magpie.baseUrl, 'http://127.0.0.1:3425')
  assert.equal(config.defaultProvider, 'magpie')
  assert.equal(config.refreshMs, 5_000)
  assert.equal(config.quotaRefreshMs, 60_000)
  assert.equal(config.timeZone, 'Asia/Shanghai')
})

test('可以显式指定 defaultProvider、刷新间隔和时区', () => {
  const config = normalizeConfig({
    providers: [
      { id: 'magpie', kind: 'magpie', baseUrl: 'http://127.0.0.1:3425' },
      { id: 'magpie-b', kind: 'magpie', baseUrl: 'http://127.0.0.1:3426' },
    ],
    defaultProvider: 'magpie-b',
    refreshMs: 90_000,
    timeZone: 'UTC',
  })
  assert.equal(config.defaultProvider, 'magpie-b')
  assert.equal(config.refreshMs, 90_000)
  assert.equal(config.timeZone, 'UTC')
})

test('刷新间隔不低于 5 秒，默认 5 秒', () => {
  assert.equal(normalizeConfig({ ...MAGPIE, refreshMs: 1_000 }).refreshMs, 5_000)
  assert.equal(normalizeConfig({ ...MAGPIE, refreshMs: -1 }).refreshMs, 5_000)
  assert.equal(normalizeConfig({ ...MAGPIE, refreshMs: 10_000 }).refreshMs, 10_000)
})

test('额度新鲜读取间隔默认 60 秒，不低于 30 秒', () => {
  assert.equal(normalizeConfig({ ...MAGPIE, quotaRefreshMs: 1_000 }).quotaRefreshMs, 30_000)
  assert.equal(normalizeConfig({ ...MAGPIE, quotaRefreshMs: -1 }).quotaRefreshMs, 60_000)
  assert.equal(normalizeConfig({ ...MAGPIE, quotaRefreshMs: 120_000 }).quotaRefreshMs, 120_000)
})

test('只保留 magpie，旧的 newapi / wandapi 类型会被拒绝', () => {
  assert.throws(() => normalizeConfig({ providers: [{ id: 'old', kind: 'newapi', baseUrl: 'https://a.test' }] }), /未知供应商类型/)
  assert.throws(() => normalizeConfig({ providers: [{ id: 'old', kind: 'wandapi', baseUrl: 'https://a.test' }] }), /未知供应商类型/)
})

test('providers 为空 / 缺 id / 类型未知 / id 重复 / 缺 baseUrl 都在加载期报错', () => {
  assert.throws(() => normalizeConfig({}), /至少要有一个供应商/)
  assert.throws(() => normalizeConfig({ providers: [{ id: '', kind: 'magpie', baseUrl: 'http://a.test' }] }), /id 不能为空/)
  assert.throws(() => normalizeConfig({ providers: [{ id: 'a', kind: 'openai', baseUrl: 'http://a.test' }] }), /未知供应商类型/)
  assert.throws(
    () => normalizeConfig({
      providers: [
        { id: 'a', kind: 'magpie', baseUrl: 'http://a.test' },
        { id: 'a', kind: 'magpie', baseUrl: 'http://b.test' },
      ],
    }),
    /id 重复/,
  )
  assert.throws(() => normalizeConfig({ providers: [{ id: 'a', kind: 'magpie', baseUrl: '' }] }), /缺少 baseUrl/)
})

test('defaultProvider 不在 providers 里要报错', () => {
  assert.throws(() => normalizeConfig({ ...MAGPIE, defaultProvider: 'nope' }), /不在 providers 里/)
})

test('keyRef 可以显式覆盖，旧接入字段不再进入归一化结果', () => {
  const config = normalizeConfig({
    providers: [{
      id: 'magpie',
      kind: 'magpie',
      baseUrl: 'http://127.0.0.1:3425',
      keyRef: 'CUSTOM_MAGPIE_KEY',
      userId: 6,
      quotaPerUnit: 1,
      price: 7.3,
      accessTokenRef: 'OLD_TOKEN',
    }],
  })
  const [magpie] = config.providers
  assert.equal(magpie.keyRef, 'CUSTOM_MAGPIE_KEY')
  assert.equal(magpie.userId, undefined)
  assert.equal(magpie.quotaPerUnit, undefined)
  assert.equal(magpie.price, undefined)
  assert.equal(magpie.accessTokenRef, undefined)
})
