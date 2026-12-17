import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createProvider as createMagpie } from '../lib/providers/magpie.js'
import { RequestError } from '../lib/http.js'

const AT = Date.parse('2026-11-19T13:50:00+08:00')
const TZ = 'Asia/Shanghai'

/** 按 URL 片段返回固定 JSON 的 fetch 替身。 */
function stubFetch(routes) {
  const original = globalThis.fetch
  const seen = []
  globalThis.fetch = async (url) => {
    seen.push(String(url))
    for (const [fragment, handler] of Object.entries(routes)) {
      if (String(url).includes(fragment)) {
        const result = typeof handler === 'function' ? handler() : handler
        if (result instanceof Error) throw result
        return new Response(JSON.stringify(result), { status: result?.__status ?? 200, headers: { 'content-type': 'application/json' } })
      }
    }
    return new Response(JSON.stringify({ error: { message: `unexpected ${url}` } }), { status: 404 })
  }
  return {
    seen,
    restore() {
      globalThis.fetch = original
    },
  }
}

const MAGPIE_SERIES = Array.from({ length: 30 }, (_, index) => {
  const time = new Date(AT - (29 - index) * 86_400_000).toISOString()
  return {
    label: '',
    time,
    calls: 2,
    errors: index === 29 ? 1 : 0,
    input: 10,
    output: 5,
    cache_read: 0,
    cache_write: 0,
    cost: 1,
  }
})

const MAGPIE_TODAY = {
  period: 'today',
  since: '2026-11-19T00:00:00+08:00',
  calls: 10,
  errors: 1,
  input: 1_000,
  output: 400,
  cache_read: 100,
  cache_write: 0,
  reasoning: 50,
  cost: 1.25,
  timed: 9,
  ttft_ms: 900,
  decode_ms: 2_500,
  decode_out: 400,
  decode_n: 9,
}

const MAGPIE_MONTH = {
  period: '30d',
  since: '2026-10-21T00:00:00+08:00',
  calls: 60,
  errors: 2,
  input: 300,
  output: 150,
  cache_read: 0,
  cache_write: 0,
  cost: 30,
  series: MAGPIE_SERIES,
  models: [
    {
      id: 'qwen-token-plan/deepseek-v4.1-flash',
      model: 'deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash',
      calls: 40,
      cost: 20,
      input: 200,
      output: 100,
      cache_read: 50,
      cache_write: 0,
    },
    {
      id: 'qzsy/deepseek-flash',
      model: 'deepseek-flash',
      name: 'deepseek-flash',
      calls: 20,
      cost: 10,
      input: 100,
      output: 50,
      cache_read: 10,
      cache_write: 0,
    },
  ],
}

const MAGPIE_REQUESTS = {
  period: 'today',
  offset: 0,
  total: 2,
  rows: [
    {
      route_id: 11,
      t: '2026-11-19T13:49:00.000+08:00',
      model: 'deepseek-flash',
      model_name: 'deepseek-flash',
      provider: 'qzsy',
      status: 200,
      ms: 2_000,
      ttft_ms: 500,
      cost: 0.1,
      in: 100,
      out: 200,
      cache_read: 50,
      cache_write: 0,
      request_type: 'stream',
    },
    {
      route_id: 12,
      t: '2026-11-19T13:40:00.000+08:00',
      model: 'deepseek-flash',
      model_name: 'deepseek-flash',
      provider: 'qzsy',
      status: 502,
      ms: 0,
      cost: 0,
      in: 0,
      out: 0,
      cache_read: 0,
      cache_write: 0,
      request_type: 'sync',
    },
  ],
}

test('magpie：USD 口径、周期/模型/最近请求/吞吐，没有余额与小时热力', async () => {
  const stub = stubFetch({
    '/v1/magpie/usage?period=today': MAGPIE_TODAY,
    '/v1/magpie/usage?period=30d': MAGPIE_MONTH,
    '/v1/magpie/usage/requests': MAGPIE_REQUESTS,
  })
  try {
    const provider = createMagpie({
      provider: {
        id: 'magpie',
        kind: 'magpie',
        name: 'Magpie',
        baseUrl: 'http://127.0.0.1:3425/v1/',
      },
      secrets: { apiKey: 'magpie-key' },
      timeZone: TZ,
    })
    const snapshot = await provider.fetchSnapshot({ now: AT })

    assert.equal(snapshot.unit, 'USD')
    assert.deepEqual([...snapshot.caps], ['daily', 'models', 'recent', 'throughput', 'periods'])
    assert.equal(snapshot.provider.baseUrl, 'http://127.0.0.1:3425')
    assert.equal(snapshot.timeZone, TZ)
    assert.equal(snapshot.generatedAt, AT)
    assert.equal(snapshot.hours, undefined)
    assert.equal(snapshot.heat, undefined)
    assert.equal(snapshot.account.remaining, undefined)
    assert.equal(snapshot.account.used, 30)
    assert.equal(snapshot.account.requestCount, 60)

    assert.equal(snapshot.today.cost, 1.25)
    assert.equal(snapshot.today.requests, 10)
    assert.equal(snapshot.today.errors, 1)
    assert.ok(Math.abs(snapshot.today.errorRate - 0.1) < 1e-12)
    assert.equal(snapshot.today.tokens, 1_500)

    // 周期：今日用 period=today 的汇总，7 天由 30 天日序列最后 7 天汇总。
    assert.deepEqual(snapshot.periods.map((item) => item.key), ['today', 'last7d', 'last30d'])
    assert.equal(snapshot.periods[0].cost, 1.25)
    assert.equal(snapshot.periods[1].cost, 7)
    assert.equal(snapshot.periods[1].requests, 14)
    assert.equal(snapshot.periods[2].cost, 30)
    assert.equal(snapshot.periods[2].errors, 2)

    // Magpie 日序列是 30 天，但看板只画最近 7 天。
    assert.equal(snapshot.days.length, 7)
    assert.equal(snapshot.days[0].date, '2026-11-13')
    assert.equal(snapshot.days[6].date, '2026-11-19')
    assert.equal(snapshot.days[6].label, '11-19')

    // 吞吐：decode_out / decode_ms；p50 从最近请求算。
    assert.equal(snapshot.window.tps, 160)
    assert.ok(Math.abs(snapshot.window.tpsP50 - 200 / 1.5) < 1e-9)
    assert.equal(snapshot.window.ttftMs, 500)
    assert.equal(snapshot.window.requests, 10)

    assert.equal(snapshot.models[0].model, 'DeepSeek V4.1 Flash')
    assert.equal(snapshot.models[0].requests, 40)
    assert.equal(snapshot.recent.length, 2)
    assert.equal(snapshot.recent[0].ok, true)
    assert.equal(snapshot.recent[0].stream, true)
    assert.equal(snapshot.recent[0].timeLabel, '13:49:00')
    assert.equal(snapshot.recent[0].tokens, 350)
    assert.ok(Math.abs(snapshot.recent[0].tps - 200 / 1.5) < 1e-9)
    assert.equal(snapshot.recent[1].ok, false)
    assert.equal(snapshot.recent[1].totalMs, null)

    assert.deepEqual(stub.seen, [
      'http://127.0.0.1:3425/v1/magpie/usage?period=today',
      'http://127.0.0.1:3425/v1/magpie/usage?period=30d',
      'http://127.0.0.1:3425/v1/magpie/usage/requests?period=today&limit=100',
    ])
  } finally {
    stub.restore()
  }
})

test('magpie：缺 series 视为返回不合法', async () => {
  const stub = stubFetch({
    '/v1/magpie/usage?period=today': MAGPIE_TODAY,
    '/v1/magpie/usage?period=30d': { period: '30d', models: [] },
    '/v1/magpie/usage/requests': MAGPIE_REQUESTS,
  })
  try {
    const provider = createMagpie({
      provider: { id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425' },
      secrets: { apiKey: 'magpie-key' },
      timeZone: TZ,
    })
    await assert.rejects(provider.fetchSnapshot({ now: AT }), (error) => {
      assert.ok(error instanceof RequestError)
      assert.equal(error.code, 'invalid_response')
      return true
    })
  } finally {
    stub.restore()
  }
})

test('magpie：probe 只读 today 并返回能力', async () => {
  const stub = stubFetch({ '/v1/magpie/usage?period=today': MAGPIE_TODAY })
  try {
    const provider = createMagpie({
      provider: { id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425' },
      secrets: { apiKey: 'magpie-key' },
      timeZone: TZ,
    })
    assert.deepEqual(await provider.probe(), {
      ok: true,
      caps: ['daily', 'models', 'recent', 'throughput', 'periods'],
    })
  } finally {
    stub.restore()
  }
})
