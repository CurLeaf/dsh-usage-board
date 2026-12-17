/**
 * Magpie 供应商适配器（本机 Magpie 网关，默认 http://127.0.0.1:3425）。
 *
 * 数据来自 Magpie 自己的使用账本：
 * - GET /v1/magpie/usage?period=today|7d|30d  汇总 + 周期序列 + 模型分布
 * - GET /v1/magpie/usage/requests?period=today&limit=100  最近请求
 * - GET /v1/magpie/quotas 各供应商的余额/额度卡片
 *
 * 金额口径是 USD。Magpie 的余额由各上游分别管理，这里不汇总、也不编一个总余额；
 * 没有滚动 24 小时和历史小时热力，所以这些能力不声明。
 */

import { classifyError, getJson, RequestError } from '../http.js'
import { clockLabel, dayKey } from '../time.js'

export const KIND = 'magpie'

/** 这个供应商真正具备的能力：只有 Magpie 能直接给出的口径。 */
export const CAPS = Object.freeze(['daily', 'models', 'recent', 'throughput', 'periods', 'quotas'])

/** 展示单位：Magpie 的 usage/cost 是 USD。 */
export const UNIT = 'USD'

const PERIODS = [
  ['today', '今日'],
  ['last7d', '近 7 天'],
  ['last30d', '近 30 天'],
]

/** @param {unknown} value */
function numberOrZero(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

/** @param {unknown} value @returns {number | null} */
function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** @param {unknown} value @returns {string | null} */
function stringOrNull(value) {
  return typeof value === 'string' && value !== '' ? value : null
}

/** @param {Record<string, unknown>} raw */
function normalizeQuotaWindow(raw) {
  if (raw === null || typeof raw !== 'object') return null
  return {
    unlimited: raw.unlimited === true,
    name: typeof raw.name === 'string' ? raw.name : '',
    used: numberOrNull(raw.used),
    remaining: numberOrNull(raw.remaining),
    resetsAt: stringOrNull(raw.resetsAt),
    resetSecs: numberOrNull(raw.resetSecs),
    display: stringOrNull(raw.display),
    text: raw.text === true,
    amount: numberOrNull(raw.amount),
    limit: numberOrNull(raw.limit),
    unit: stringOrNull(raw.unit),
    balance: numberOrNull(raw.balance),
    runsOutAt: stringOrNull(raw.runsOutAt),
    runsOut: numberOrNull(raw.runsOut),
    free: raw.free === true,
    credits: raw.credits === true,
  }
}

/** @param {Record<string, unknown>} raw */
function normalizeQuotaCard(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const provider = stringOrNull(raw.provider) ?? ''
  return {
    provider,
    name: stringOrNull(raw.name) ?? provider,
    kind: stringOrNull(raw.kind) ?? '',
    plan: stringOrNull(raw.plan) ?? '',
    windows: Array.isArray(raw.windows)
      ? raw.windows.map(normalizeQuotaWindow).filter((window) => window !== null)
      : [],
    balance: stringOrNull(raw.balance),
    user: stringOrNull(raw.user),
    error: stringOrNull(raw.error),
    needsAccessKey: raw.needsAccessKey === true,
    readAt: stringOrNull(raw.readAt),
    lastServedAt: stringOrNull(raw.lastServedAt),
    pin: stringOrNull(raw.pin),
  }
}

/** @param {Record<string, unknown>} body */
function normalizeQuotaPayload(body) {
  if (body === null || typeof body !== 'object' || !Array.isArray(body.data)) {
    throw new RequestError('v1/magpie/quotas 未返回 data', 'invalid_response', 200)
  }
  return body.data.map(normalizeQuotaCard).filter((card) => card !== null)
}

/** @param {Record<string, unknown>} row */
function tokensOf(row) {
  const input = row?.input ?? row?.in
  const output = row?.output ?? row?.out
  return numberOrZero(input) + numberOrZero(output)
    + numberOrZero(row?.cache_read) + numberOrZero(row?.cache_write)
}

/** @param {number} errors @param {number} calls */
function errorRateOf(errors, calls) {
  return calls > 0 ? Math.min(Math.max(errors / calls, 0), 1) : 0
}

/** @param {number[]} sorted @param {number} ratio */
function percentile(sorted, ratio) {
  if (sorted.length === 0) return null
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)))
  return sorted[index]
}

/** @param {unknown} value @returns {number | null} */
function parseTime(value) {
  const time = Date.parse(typeof value === 'string' ? value : '')
  return Number.isFinite(time) ? time : null
}

/**
 * 允许把 DSH 的网关地址（带 /v1）直接填进配置。Magpie 的用量接口在
 * `/v1/magpie/*` 下，所以根地址才是基准。
 * @param {string} value @returns {string}
 */
function normalizeBaseUrl(value) {
  return String(value).replace(/\/+$/, '').replace(/\/v1$/, '')
}

/**
 * @param {{
 *   key: string,
 *   label: string,
 *   source: Record<string, unknown>,
 *   from: string,
 *   to: string,
 *   days: number,
 * }} input
 */
function periodFromSource({ key, label, source, from, to, days }) {
  const requests = numberOrZero(source?.calls)
  const errors = numberOrZero(source?.errors)
  return {
    key,
    label,
    from,
    to,
    days,
    cost: numberOrZero(source?.cost),
    requests,
    errors,
    errorRate: errorRateOf(errors, requests),
    tokens: tokensOf(source),
    tokensIn: numberOrZero(source?.input),
    tokensOut: numberOrZero(source?.output),
  }
}

/** 把 Magpie series 里若干天的用量合成一个周期。 */
function sumSeries(series) {
  const total = {
    calls: 0,
    errors: 0,
    input: 0,
    output: 0,
    cache_read: 0,
    cache_write: 0,
    cost: 0,
  }
  for (const item of series) {
    total.calls += numberOrZero(item?.calls)
    total.errors += numberOrZero(item?.errors)
    total.input += numberOrZero(item?.input)
    total.output += numberOrZero(item?.output)
    total.cache_read += numberOrZero(item?.cache_read)
    total.cache_write += numberOrZero(item?.cache_write)
    total.cost += numberOrZero(item?.cost)
  }
  return total
}

/**
 * @param {Record<string, unknown>} row
 * @param {string} timeZone
 */
function toRecent(row, timeZone) {
  const at = parseTime(row?.t)
  const totalMs = numberOrZero(row?.ms)
  const ttft = numberOrZero(row?.ttft_ms)
  const decodeMs = totalMs > 0 ? (ttft > 0 ? totalMs - ttft : totalMs) : 0
  const completion = numberOrZero(row?.out)
  const status = numberOrZero(row?.status)
  return {
    id: row?.route_id ?? row?.rid ?? `${at ?? 0}-${row?.req ?? ''}`,
    t: at ?? 0,
    timeLabel: at === null ? '—' : clockLabel(at, timeZone),
    model: typeof row?.model_name === 'string' && row.model_name !== ''
      ? row.model_name
      : (typeof row?.model === 'string' ? row.model : ''),
    ok: status >= 200 && status < 400,
    stream: row?.request_type === 'stream',
    tps: completion > 0 && decodeMs > 50 ? completion / (decodeMs / 1000) : null,
    ttftMs: ttft > 0 ? ttft : null,
    totalMs: totalMs > 0 ? totalMs : null,
    cost: numberOrZero(row?.cost),
    tokens: tokensOf(row),
    completionTokens: completion,
  }
}

/**
 * Magpie 的 `speeds` 是「有回答的请求」里排除失败、取消和短回复后，
 * 每个模型（或每个供应商）的中位速度/首字/耗时；speed_min 是短回复门槛。
 * @param {Record<string, unknown>} raw
 */
function toSpeed(raw) {
  if (raw === null || typeof raw !== 'object') return null
  const model = stringOrNull(raw.model) ?? ''
  const name = stringOrNull(raw.name) ?? model
  if (model === '' && name === '') return null
  return {
    model,
    name,
    provider: stringOrNull(raw.provider) ?? '',
    providerName: stringOrNull(raw.provider_name) ?? '',
    requests: numberOrZero(raw.requests),
    tps: numberOrNull(raw.tps),
    ttftMs: numberOrNull(raw.ttft_ms),
    totalMs: numberOrNull(raw.ms),
  }
}

/**
 * @param {{
 *   provider: { id: string, name: string, baseUrl: string },
 *   secrets: { apiKey: string },
 *   timeZone?: string,
 * }} input
 */
export function createProvider({ provider, secrets, timeZone }) {
  const baseUrl = normalizeBaseUrl(provider.baseUrl)
  const apiKey = typeof secrets.apiKey === 'string' ? secrets.apiKey : ''
  const headers = apiKey === '' ? {} : { authorization: `Bearer ${apiKey}` }
  const zone = typeof timeZone === 'string' && timeZone !== '' ? timeZone : 'Asia/Shanghai'

  const get = (path) => getJson(`${baseUrl}${path}`, { headers })

  /** @param {'today' | '30d'} period */
  async function loadUsage(period) {
    const body = await get(`/v1/magpie/usage?period=${period}`)
    if (body === null || typeof body !== 'object' || typeof body.period !== 'string') {
      throw new RequestError(`v1/magpie/usage?period=${period} 未返回周期汇总`, 'invalid_response', 200)
    }
    return body
  }

  async function loadRequests() {
    const body = await get('/v1/magpie/usage/requests?period=today&limit=100')
    if (body === null || typeof body !== 'object' || !Array.isArray(body.rows)) {
      throw new RequestError('v1/magpie/usage/requests 未返回 rows', 'invalid_response', 200)
    }
    return body
  }

  async function loadQuotas(force) {
    const query = force ? '?holds=0' : '?kept=1&holds=0'
    const body = await get(`/v1/magpie/quotas${query}`)
    let cards = normalizeQuotaPayload(body)
    // 网关第一次启动时 kept 可能还是空的；这时明确读一次，让卡片落进缓存。
    if (cards.length === 0 && !force) {
      const fresh = await get('/v1/magpie/quotas?holds=0')
      cards = normalizeQuotaPayload(fresh)
    }
    return cards
  }

  async function probe() {
    await loadUsage('today')
    return { ok: true, caps: CAPS }
  }

  /**
   * @param {{ now: number }} input
   */
  async function fetchSnapshot({ now, force = false }) {
    const quotaResult = loadQuotas(force).then(
      (cards) => ({ ok: true, cards }),
      (error) => ({
        ok: false,
        code: classifyError(error),
        error: error instanceof Error ? error.message : String(error),
        cards: [],
      }),
    )
    const [today, month, requests, quotas] = await Promise.all([
      loadUsage('today'),
      loadUsage('30d'),
      loadRequests(),
      quotaResult,
    ])

    if (!Array.isArray(month.series)) {
      throw new RequestError('v1/magpie/usage?period=30d 未返回 series', 'invalid_response', 200)
    }

    const todayAt = parseTime(today.since) ?? now
    const todayDate = dayKey(now, zone)
    const series = month.series
    const weekSeries = series.slice(-7)
    const weekSum = sumSeries(weekSeries)
    const weekFrom = weekSeries.length > 0
      ? (parseTime(weekSeries[0]?.time) === null ? todayDate : dayKey(parseTime(weekSeries[0].time), zone))
      : todayDate
    const firstTime = parseTime(series[0]?.time)
    const monthFrom = firstTime === null ? todayDate : dayKey(firstTime, zone)

    const days = weekSeries.map((item) => {
      const at = parseTime(item?.time)
      const date = at === null ? String(item?.label ?? '') : dayKey(at, zone)
      return {
        date,
        label: date === '' ? String(item?.label ?? '') : date.slice(5),
        cost: numberOrZero(item?.cost),
        requests: numberOrZero(item?.calls),
        tokens: tokensOf(item),
      }
    })

    const todayRequests = numberOrZero(today.calls)
    const todayErrors = numberOrZero(today.errors)
    const todayErrorRate = errorRateOf(todayErrors, todayRequests)

    const recent = (Array.isArray(requests.rows) ? requests.rows : [])
      .map((row) => toRecent(row, zone))
      .sort((left, right) => right.t - left.t)

    const tpsList = recent.map((row) => row.tps).filter((value) => value !== null).sort((a, b) => a - b)
    const ttftList = recent.map((row) => row.ttftMs).filter((value) => value !== null).sort((a, b) => a - b)
    const decodeMs = numberOrZero(today.decode_ms)
    const timed = numberOrZero(today.timed)
    // 「平均」必须是今天的真实算术平均：ttft_ms 是所有计时请求之和，
    // timed 是参与计时的请求数。之前这里拿最近 100 条的中位数顶替，
    // 既不是平均，也不是全天口径（和 Magpie 的模型速度中位数对不上）。
    const ttftAvg = timed > 0
      ? numberOrZero(today.ttft_ms) / timed
      : (todayRequests > 0 ? numberOrZero(today.ttft_ms) / todayRequests : null)
    const speeds = (Array.isArray(requests.speeds) ? requests.speeds : [])
      .map(toSpeed)
      .filter((item) => item !== null)
      .sort((left, right) => right.requests - left.requests)
    const speedMin = numberOrZero(requests.speed_min) > 0 ? numberOrZero(requests.speed_min) : 100

    const models = (Array.isArray(month.models) ? month.models : [])
      .map((item) => ({
        model: typeof item?.name === 'string' && item.name !== ''
          ? item.name
          : (typeof item?.model === 'string' ? item.model : ''),
        requests: numberOrZero(item?.calls),
        cost: numberOrZero(item?.cost),
        tokens: tokensOf(item),
      }))
      .filter((item) => item.model !== '')
      .sort((left, right) => right.requests - left.requests)

    return {
      ok: true,
      provider: { id: provider.id, kind: KIND, name: provider.name, baseUrl },
      unit: UNIT,
      caps: CAPS,
      timeZone: zone,
      generatedAt: now,
      account: {
        // Magpie 没有统一账户余额；used 按近 30 天口径给出，客户端不显示余额条。
        used: numberOrZero(month.cost),
        requestCount: numberOrZero(month.calls),
      },
      today: {
        date: todayDate,
        cost: numberOrZero(today.cost),
        requests: todayRequests,
        errors: todayErrors,
        errorRate: todayErrorRate,
        tokens: tokensOf(today),
        tokensIn: numberOrZero(today.input),
        tokensOut: numberOrZero(today.output),
      },
      window: {
        from: todayAt,
        to: now,
        cost: numberOrZero(today.cost),
        requests: todayRequests,
        errors: todayErrors,
        errorRate: todayErrorRate,
        tokens: tokensOf(today),
        tps: decodeMs > 0 ? numberOrZero(today.decode_out) / (decodeMs / 1000) : null,
        tpsP50: percentile(tpsList, 0.5),
        ttftMs: ttftAvg,
        ttftP50Ms: ttftList.length > 0 ? percentile(ttftList, 0.5) : null,
      },
      speeds,
      speedMin,
      days,
      periods: [
        periodFromSource({
          key: 'today',
          label: PERIODS[0][1],
          source: today,
          from: todayDate,
          to: todayDate,
          days: 1,
        }),
        periodFromSource({
          key: 'last7d',
          label: PERIODS[1][1],
          source: weekSum,
          from: weekFrom,
          to: todayDate,
          days: weekSeries.length,
        }),
        periodFromSource({
          key: 'last30d',
          label: PERIODS[2][1],
          source: month,
          from: monthFrom,
          to: todayDate,
          days: series.length,
        }),
      ],
      models,
      recent: recent.slice(0, 20),
      quotas,
      notes: [
        '本机 Magpie 网关 · 金额为 USD',
        '余额/额度卡片来自 Magpie，未跨供应商汇总余额',
      ],
    }
  }

  return { kind: KIND, unit: UNIT, caps: CAPS, probe, fetchSnapshot }
}
