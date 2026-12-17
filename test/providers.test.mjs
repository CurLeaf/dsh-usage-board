import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createProvider as createNewApi, detectUserId } from '../lib/providers/newapi.js'
import { createProvider as createMagpie } from '../lib/providers/magpie.js'
import { createProvider as createWandapi } from '../lib/providers/wandapi.js'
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

const WANDAPI_BODY = {
  remaining: 501.55,
  used: 1.45,
  total: 503,
  unit: 'Credits',
  timezone: 'Asia/Shanghai',
  periods: {
    today: {
      from: '2026-11-19', to: '2026-11-19', days: 1,
      requests: 307, successCount: 307, failedCount: 0, successRate: 1,
      promptTokens: 18_531_045, completionTokens: 171_249, totalTokens: 18_702_294,
      cost: 1.448055948,
      topModels: [
        { modelId: 'mp_x', modelName: 'deepseek-flash', requests: 306, cost: 1.447, totalTokens: 18_702_037, promptTokens: 18_530_838, completionTokens: 171_199, successCount: 306, failedCount: 0, successRate: 1 },
      ],
    },
    last7d: {
      from: '2026-11-13', to: '2026-11-19', days: 7,
      requests: 500, successCount: 495, failedCount: 5, successRate: 0.99,
      promptTokens: 20_000_000, completionTokens: 200_000, totalTokens: 20_200_000,
      cost: 2.5,
      topModels: [],
    },
    last30d: {
      from: '2026-10-21', to: '2026-11-19', days: 30,
      requests: 900, successCount: 890, failedCount: 10, successRate: 0.9889,
      promptTokens: 30_000_000, completionTokens: 300_000, totalTokens: 30_300_000,
      cost: 4.5,
      topModels: [
        { modelId: 'mp_x', modelName: 'deepseek-flash', requests: 890, cost: 4.49, totalTokens: 30_000_000 },
        { modelId: 'mp_y', modelName: 'MiniMax-M3.1-Flash', requests: 10, cost: 0.01, totalTokens: 300_000 },
      ],
    },
  },
}

test('wandapi：金额不换算，单位是 CNY，能力只有 periods/models', async () => {
  const stub = stubFetch({ '/v1/usage': WANDAPI_BODY })
  try {
    const provider = createWandapi({
      provider: { id: 'wandapi', kind: 'wandapi', name: 'WandAPI', baseUrl: 'https://api.wandapi.com' },
      secrets: { apiKey: 'sk-test' },
    })
    const snapshot = await provider.fetchSnapshot({ now: AT })

    assert.equal(snapshot.ok, true)
    assert.equal(snapshot.unit, 'CNY')
    assert.deepEqual([...snapshot.caps], ['periods', 'models'])
    assert.equal(snapshot.timeZone, 'Asia/Shanghai')
    assert.equal(snapshot.account.remaining, 501.55)
    assert.equal(snapshot.account.used, 1.45)
    // 原值直出，不做任何 quota/汇率换算
    assert.equal(snapshot.today.cost, 1.448055948)
    assert.equal(snapshot.today.tokensIn, 18_531_045)
    assert.equal(snapshot.today.tokensOut, 171_249)
    assert.equal(snapshot.periods.length, 3)
    assert.deepEqual(snapshot.periods.map((item) => item.key), ['today', 'last7d', 'last30d'])
    // successRate 换成出错率
    assert.ok(Math.abs(snapshot.periods[1].errorRate - 0.01) < 1e-12)
    assert.equal(snapshot.models[0].model, 'deepseek-flash')
    assert.equal(snapshot.models[0].requests, 890)
    // 没有小时粒度就不该出现这些键
    assert.equal(snapshot.hours, undefined)
    assert.equal(snapshot.heat, undefined)
    assert.equal(snapshot.recent, undefined)
    assert.equal(snapshot.notes.length, 1)
    // 只打一次 v1/usage
    assert.deepEqual(stub.seen, ['https://api.wandapi.com/v1/usage'])
  } finally {
    stub.restore()
  }
})

test('wandapi：缺 periods.today 视为返回不合法', async () => {
  const stub = stubFetch({ '/v1/usage': { remaining: 1, periods: {} } })
  try {
    const provider = createWandapi({
      provider: { id: 'wandapi', kind: 'wandapi', name: 'WandAPI', baseUrl: 'https://api.wandapi.com' },
      secrets: { apiKey: 'sk-test' },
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

test('wandapi：402 余额不足原样冒泡', async () => {
  const stub = stubFetch({
    '/v1/usage': () => Object.assign(new Error('x'), {}),
  })
  stub.restore()
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { type: 'balance_exhausted', message: 'balance exhausted' } }), { status: 402 })
  try {
    const provider = createWandapi({
      provider: { id: 'wandapi', kind: 'wandapi', name: 'WandAPI', baseUrl: 'https://api.wandapi.com' },
      secrets: { apiKey: 'sk-test' },
    })
    await assert.rejects(provider.fetchSnapshot({ now: AT }), (error) => {
      assert.equal(error.code, 'payment_required')
      assert.equal(error.status, 402)
      return true
    })
  } finally {
    globalThis.fetch = original
  }
})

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

const NEWAPI_USER = {
  data: {
    quota: 15_000_000_000,
    used_quota: 10_000_000_000,
    request_count: 160_000,
  },
}

/** 两小时的 bins：每小时两个模型。 */
const NEWAPI_BINS = {
  data: [
    { created_at: Math.floor((AT - 2 * 3_600_000) / 1000), model_name: 'deepseek-flash', quota: 500_000, count: 10, token_used: 20_000 },
    { created_at: Math.floor((AT - 2 * 3_600_000) / 1000), model_name: 'deepseek-v4-pro', quota: 1_000_000, count: 5, token_used: 40_000 },
    { created_at: Math.floor((AT - 1 * 3_600_000) / 1000), model_name: 'deepseek-flash', quota: 250_000, count: 4, token_used: 10_000 },
  ],
}

const NEWAPI_LOGS = {
  data: {
    items: [
      {
        id: 1,
        created_at: Math.floor((AT - 60_000) / 1000),
        type: 2,
        model_name: 'deepseek-flash',
        quota: 50_000,
        prompt_tokens: 1_000,
        completion_tokens: 500,
        use_time: 4,
        is_stream: true,
        other: JSON.stringify({ frt: 500, cache_tokens: 200, cache_creation_tokens: 100 }),
      },
    ],
  },
}

const NEWAPI_ERRORS = { data: { total: 3 } }

test('newapi：quota 按 quotaPerUnit×price 换算，能力含 hourly/daily/heatmap', async () => {
  const stub = stubFetch({
    '/api/user/self': NEWAPI_USER,
    '/api/data/self': NEWAPI_BINS,
    '/api/log/self': (() => {
      let calls = 0
      return () => {
        calls += 1
        return calls === 1 ? NEWAPI_LOGS : NEWAPI_ERRORS
      }
    })(),
  })
  try {
    const provider = createNewApi({
      provider: {
        id: 'qzsy', kind: 'newapi', name: '公司网关',
        baseUrl: 'https://ai-api.qzsyzn.com',
        quotaPerUnit: 500_000,
        price: 1,
      },
      secrets: { apiKey: 'sk-test', accessToken: 'token-test' },
      userId: 6,
      timeZone: TZ,
    })
    const snapshot = await provider.fetchSnapshot({ now: AT })

    assert.equal(snapshot.unit, 'CNY')
    assert.deepEqual([...snapshot.caps], ['hourly', 'daily', 'heatmap', 'models', 'recent', 'throughput'])
    // 15e9 / 5e5 * 1 = 30000
    assert.equal(snapshot.account.remaining, 30_000)
    assert.equal(snapshot.account.used, 20_000)
    assert.equal(snapshot.account.total, 50_000)
    assert.equal(snapshot.account.requestCount, 160_000)

    assert.equal(snapshot.hours.length, 24)
    assert.equal(snapshot.days.length, 7)
    assert.equal(snapshot.heat.length, 7)
    assert.equal(snapshot.heat[0].cells.length, 24)

    // 今日：三行都在今天，quota 合计 1_750_000 → 3.5
    assert.equal(snapshot.today.cost, 3.5)
    assert.equal(snapshot.today.requests, 19)
    assert.equal(snapshot.today.date, '2026-11-19')

    // 近 24h 出错率 = errors / (requests + errors)
    assert.equal(snapshot.window.errors, 3)
    assert.equal(snapshot.window.requests, 19)
    assert.ok(Math.abs(snapshot.window.errorRate - 3 / 22) < 1e-9)

    // 模型按请求数排序
    assert.equal(snapshot.models[0].model, 'deepseek-flash')
    assert.equal(snapshot.models[0].requests, 14)

    // 最近请求：吞吐 = completion / (use_time - frt/1000) = 500 / 3.5
    const row = snapshot.recent[0]
    assert.ok(Math.abs(row.tps - 500 / 3.5) < 1e-9)
    assert.equal(row.ttftMs, 500)
    assert.equal(row.tokens, 1_000 + 200 + 100 + 500)
    assert.equal(row.cost, 0.1)
  } finally {
    stub.restore()
  }
})

test('newapi：user/self 缺 data 时判为返回不合法', async () => {
  const stub = stubFetch({
    '/api/user/self': { success: true },
    '/api/data/self': NEWAPI_BINS,
    '/api/log/self': NEWAPI_LOGS,
  })
  try {
    const provider = createNewApi({
      provider: { id: 'qzsy', kind: 'newapi', name: '公司网关', baseUrl: 'https://ai-api.qzsyzn.com', quotaPerUnit: 500_000, price: 1 },
      secrets: { apiKey: 'sk-test', accessToken: 'token-test' },
      userId: 6,
      timeZone: TZ,
    })
    await assert.rejects(provider.fetchSnapshot({ now: AT }), (error) => {
      assert.equal(error.code, 'invalid_response')
      return true
    })
  } finally {
    stub.restore()
  }
})

test('detectUserId 从 sk 日志里取第一个 user_id', async () => {
  const stub = stubFetch({
    '/api/log/token': { data: [{ user_id: 0 }, { user_id: 7 }] },
  })
  try {
    assert.equal(await detectUserId({ baseUrl: 'https://x.test', apiKey: 'sk-test' }), 7)
  } finally {
    stub.restore()
  }
})

test('detectUserId 没有 user_id 时返回 null', async () => {
  const stub = stubFetch({ '/api/log/token': { data: [] } })
  try {
    assert.equal(await detectUserId({ baseUrl: 'https://x.test', apiKey: 'sk-test' }), null)
  } finally {
    stub.restore()
  }
})
