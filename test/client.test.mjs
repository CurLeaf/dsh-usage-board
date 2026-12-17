import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const SOURCE = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/** 够用的 React 替身：createElement / Fragment / hook。 */
function createReactStub() {
  const stub = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      const flat = children.flat()
      const merged = { ...(props ?? {}) }
      // 与 React 一致：children 也进 props.children，函数组件才拿得到
      if (flat.length === 1) merged.children = flat[0]
      else if (flat.length > 1) merged.children = flat
      return { type, props: merged, children: flat }
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useMemo(fn) {
      return fn()
    },
    useCallback(fn) {
      return fn
    },
    useEffect() {},
    useRef(value) {
      return { current: value }
    },
  }
  return stub
}

function load() {
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(registration) {
          sandbox.registration = registration
        },
      },
    },
    document: undefined,
    console,
    TextDecoder,
    AbortController,
  }
  vm.runInNewContext(SOURCE, sandbox)
  assert.ok(sandbox.registration !== undefined, 'client.js 必须调用 __ModuleLoader__.load')
  return sandbox.registration
}

function face() {
  const React = createReactStub()
  const module = load().factory((name) => {
    if (name === 'react') return React
    if (name === 'react-dom') return { createPortal: (node) => node }
    throw new Error(`unexpected require: ${name}`)
  })
  return { module, React }
}

/** 递归收集文本节点；函数组件就地展开渲染（这些组件都不依赖 hook）。 */
function textOf(node, depth = 0) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((item) => textOf(item, depth)).join(' ')
  if (typeof node !== 'object') return ''
  if (depth > 40) return ''
  if (typeof node.type === 'function') return textOf(node.type(node.props), depth + 1)
  return textOf(node.children, depth)
}

/** 递归找满足条件的节点；函数组件同样展开。 */
function findAll(node, predicate, out = [], depth = 0) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const item of node) findAll(item, predicate, out, depth)
    return out
  }
  if (depth > 40) return out
  if (typeof node.type === 'function') {
    findAll(node.type(node.props), predicate, out, depth + 1)
    return out
  }
  if (predicate(node)) out.push(node)
  findAll(node.children, predicate, out, depth)
  return out
}

const t = (key) => key

const MAGPIE_SNAPSHOT = {
  ok: true,
  provider: { id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425' },
  unit: 'USD',
  caps: ['daily', 'models', 'recent', 'throughput', 'periods', 'quotas'],
  timeZone: 'Asia/Shanghai',
  generatedAt: Date.now(),
  account: { used: 30, requestCount: 60 },
  today: { date: '2026-11-19', cost: 1.25, requests: 10, errors: 1, errorRate: 0.1, tokens: 1_500, tokensIn: 1_000, tokensOut: 400 },
  window: { from: 0, to: 1, cost: 1.25, requests: 10, errors: 1, errorRate: 0.1, tokens: 1_500, tps: 160, tpsP50: 133.33, ttftMs: 1_000 },
  speeds: [{ model: 'deepseek-flash', name: 'deepseek-flash', provider: 'qzsy', providerName: 'qzsy', requests: 8, tps: 180, ttftMs: 500, totalMs: 3_200 }],
  days: Array.from({ length: 7 }, (_, index) => ({ date: `2026-11-1${index + 3}`, label: `11-1${index + 3}`, cost: 1, requests: 2, tokens: 15 })),
  periods: [
    { key: 'today', label: '今日', cost: 1.25, requests: 10, tokens: 1_500, errorRate: 0.1, to: '2026-11-19' },
    { key: 'last7d', label: '近 7 天', cost: 7, requests: 14, tokens: 2_100, errorRate: 0.01, to: '2026-11-19' },
    { key: 'last30d', label: '近 30 天', cost: 30, requests: 60, tokens: 9_000, errorRate: 0.02, to: '2026-11-19' },
  ],
  models: [{ model: 'DeepSeek V4.1 Flash', requests: 40, cost: 20, tokens: 6_000 }],
  recent: [{ id: 11, t: 1, timeLabel: '13:49:00', model: 'deepseek-flash', ok: true, stream: true, tps: 133.33, ttftMs: 500, totalMs: 2_000, cost: 0.1, tokens: 350 }],
  quotas: {
    ok: true,
    cards: [
      {
        provider: 'qwen-token-plan',
        name: 'Qwen Token Plan',
        kind: 'plan',
        plan: 'Token Plan',
        windows: [{ name: 'Month', used: 5.9, remaining: 94.1, resetsAt: '2027-01-17T00:00:00+08:00' }],
        balance: null,
        user: null,
        error: null,
        readAt: '2026-11-19T13:50:00+08:00',
        pin: 'qwen-token-plan/abc',
      },
      {
        provider: 'qzsy',
        name: 'qzsy',
        kind: 'balance',
        plan: '',
        windows: [],
        balance: null,
        user: null,
        error: 'no quota card',
        readAt: null,
        pin: 'qzsy/def',
      },
    ],
  },
  notes: ['本机 Magpie 网关 · 金额为 USD'],
  site: { baseUrl: 'http://127.0.0.1:3425' },
}

test('注册 id 等于包名，apply 注册文案/样式/会话面板分节', () => {
  const registration = load()
  assert.equal(registration.id, '@qzsy/dsh-usage-board')

  const { module } = face()
  const effects = []
  const slots = []
  const locales = []
  const ctx = {
    locale: {
      bind: () => t,
      register: (ns, dict) => {
        locales.push({ ns, dict })
      },
    },
    slots: {
      inject: (name, fn) => {
        slots.push(name)
        return fn()
      },
      register: (options, component) => {
        slots.push({ options, component })
      },
    },
    effect: (factory, label) => {
      effects.push({ label, cleanup: factory() })
    },
  }
  module.apply(ctx)
  assert.equal(JSON.stringify(module.inject), JSON.stringify(['slots', 'locale']))
  assert.ok(locales.some((item) => item.ns === 'usageBoard' && item.dict.zh.today === '今日用量'))
  assert.ok(effects.some((item) => item.label === 'usage-board: styles'))
  assert.ok(slots.includes('conversation.session.panel.section'))
  assert.ok(!slots.includes('sidebar.footer.action'))
  const sectionRegistration = slots.find((item) => item.options?.name === 'conversation.session.panel.section')
  assert.equal(sectionRegistration.options.id, 'usage-board')
  assert.equal(sectionRegistration.options.order, 25)
  assert.equal(sectionRegistration.options.label(), 'sectionLabel')
})

test('金额按 unit 格式化，不做汇率换算', () => {
  const { module } = face()
  const { fmtMoney } = module.testing.formatters
  assert.equal(fmtMoney(1.448, 'USD'), '$1.45')
  assert.equal(fmtMoney(1.448, 'CNY'), '¥1.45')
  assert.equal(fmtMoney(12_345, 'CNY'), '¥1.23万')
  assert.equal(fmtMoney(12_345, 'USD'), '$12.3k')
  assert.equal(fmtMoney(undefined, 'USD'), '—')
})

test('magpie 分节：摘要、指标与额度卡展示今日、周期、首字、输出速度与余额', () => {
  const { module } = face()
  let opened = 0
  const tree = module.testing.SectionBody({
    data: MAGPIE_SNAPSHOT,
    failure: null,
    t,
    expanded: false,
    onDetails: () => {
      opened += 1
    },
  })
  const text = textOf(tree)
  assert.match(text, /\$1\.25/)
  assert.match(text, /requestsToday/)
  assert.match(text, /day7/)
  assert.match(text, /day30/)
  assert.match(text, /successRate/)
  assert.match(text, /tokensToday/)
  assert.match(text, /details/)
  assert.match(text, /ttftMedian/)
  assert.match(text, /500ms/)
  assert.match(text, /todayAvg/)
  assert.match(text, /1\.00s/)
  assert.match(text, /outputSpeedMedian/)
  assert.match(text, /180 tokensPerSecond/)
  assert.match(text, /160 tokensPerSecond/)
  assert.match(text, /updated/)
  assert.match(text, /modelSpeed/)
  assert.match(text, /deepseek-flash/)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ub-speed-source').length, 1)
  assert.match(text, /90%/)
  assert.match(text, /quotaTitle/)
  assert.match(text, /Qwen Token Plan · Month/)
  assert.match(text, /remaining/)
  assert.match(text, /94\.1%/)
  assert.doesNotMatch(text, /balance/)
  const metrics = findAll(tree, (node) => node.props?.className === 'ub-stat')
  assert.equal(metrics.length, 6)
  const quotaRows = findAll(tree, (node) => node.props?.className === 'ub-quota-row')
  assert.equal(quotaRows.length, 1)
  const detail = findAll(tree, (node) => node.type === 'button' && node.props?.className === 'ub-detail').at(-1)
  assert.equal(detail.props['aria-expanded'], 'false')
  detail.props.onClick()
  assert.equal(opened, 1)
})

test('分节入口挂在宿主会话面板上，不再注入左栏 footer', () => {
  const { module } = face()
  const effects = []
  const slots = []
  module.apply({
    locale: { bind: () => t, register() {} },
    slots: {
      inject: (name, fn) => {
        slots.push(name)
        return fn()
      },
      register: (options) => {
        slots.push({ options })
      },
    },
    effect: (factory) => effects.push(factory()),
  })
  assert.ok(slots.includes('conversation.session.panel.section'))
  assert.ok(!slots.includes('sidebar.footer.action'))
  assert.ok(effects.length >= 3)
})

test('失败时分节只说清坏在哪，并给出供应商名', () => {
  const { module } = face()
  const tree = module.testing.SectionBody({
    data: null,
    failure: { code: 'invalid_credentials', error: '401', needsSetup: true, provider: { id: 'magpie', name: 'Magpie' } },
    t,
    expanded: false,
    onDetails: () => {},
  })
  const text = textOf(tree)
  assert.match(text, /Magpie/)
  assert.match(text, /codeInvalidCredentials/)
})

test('未检测到 Magpie：空数据分节，弹窗给出安装/启动/配置方式', () => {
  const { module } = face()
  const failure = {
    code: 'magpie_unavailable',
    error: '未检测到 Magpie：找不到 magpie 可执行文件',
    needsSetup: true,
    provider: { id: 'magpie', name: 'Magpie' },
    setup: {
      kind: 'magpie',
      installed: false,
      binary: null,
      baseUrl: 'http://127.0.0.1:3425',
      keyRef: 'MAGPIE_GATEWAY_KEY',
      installCommand: 'curl -fsSL https://usemagpie.ai/install.sh | sh',
      startCommand: 'magpie serve',
      docsUrl: 'https://usemagpie.ai/docs/start',
    },
  }
  const section = textOf(module.testing.SectionBody({
    data: null,
    failure,
    t,
    expanded: false,
    onDetails: () => {},
  }))
  assert.match(section, /magpieMissingTitle/)
  assert.match(section, /magpieNotInstalled/)
  assert.match(section, /magpieSetupShort/)
  assert.doesNotMatch(section, /\$/)

  const tree = module.testing.FailureView({
    failure,
    providers: [{
      id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425', selected: true,
      credentials: { key: 'missing' },
    }],
    pending: null,
    switchError: null,
    onRetry: () => {},
    t,
  })
  const text = textOf(tree)
  assert.match(text, /magpieSetupTitle/)
  assert.match(text, /setupInstall/)
  assert.match(text, /usemagpie\.ai\/install\.sh/)
  assert.match(text, /setupStart/)
  assert.match(text, /magpie serve/)
  assert.match(text, /setupGateway/)
  assert.match(text, /MAGPIE_GATEWAY_KEY/)
  assert.match(text, /setupConfig/)
  assert.match(text, /providers:/)
  assert.match(text, /setupDocs/)
  assert.match(text, /retryAfterSetup/)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-setup-code-row').length, 2)
})

test('magpie 弹窗：周期对比、最近请求、模型、吞吐与额度卡，没有 24h/热力', () => {
  const { module } = face()
  const tree = module.testing.DialogContent({ data: MAGPIE_SNAPSHOT, t })
  const text = textOf(tree)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-periods').length, 1)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-recent').length, 1)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-bars').length, 0)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-heat').length, 0)
  assert.match(text, /outputSpeedAvg/)
  assert.match(text, /modelSpeed/)
  assert.match(text, /ttftMedian/)
  assert.match(text, /ttftAvg/)
  assert.match(text, /outputSpeedMedian/)
  assert.match(text, /≥100 token/)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-panel ubd-span').length, 1)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-speeds').length, 1)
  assert.match(text, /day30/)
  assert.match(text, /requestsToday/)
  assert.match(text, /quotaTitle/)
  assert.match(text, /Qwen Token Plan/)
  assert.match(text, /94\.1%/)
  assert.equal(findAll(tree, (node) => node.props?.className === 'ubd-quota-card').length, 2)
  assert.doesNotMatch(text, /balance/)
})

test('额度卡读取失败时分节与弹窗保留原因，不影响用量数据', () => {
  const { module } = face()
  const data = {
    ...MAGPIE_SNAPSHOT,
    quotas: { ok: false, cards: [], code: 'forbidden', error: 'gateway_key_held' },
  }
  const section = textOf(module.testing.SectionBody({ data, failure: null, t, expanded: false, onDetails: () => {} }))
  assert.match(section, /quotaUnavailable/)
  assert.match(section, /\$1\.25/)
  const dialog = textOf(module.testing.DialogContent({ data, t }))
  assert.match(dialog, /quotaUnavailable/)
  assert.match(dialog, /gateway_key_held/)
  assert.match(dialog, /\$1\.25/)
})

test('reducePayload：失败载荷清空旧数据，不保留混合视图', () => {
  const { module } = face()
  const { reducePayload } = module.testing
  const ready = reducePayload({ status: 'loading', data: null, failure: null, link: 'live' }, MAGPIE_SNAPSHOT)
  assert.equal(ready.status, 'ready')
  assert.equal(ready.data.ok, true)
  assert.equal(ready.failure, null)

  const failed = reducePayload(ready, { ok: false, code: 'payment_required', error: '余额不足', needsSetup: true })
  assert.equal(failed.status, 'error')
  assert.equal(failed.data, null)
  assert.equal(failed.failure.code, 'payment_required')

  const empty = reducePayload(ready, null)
  assert.equal(empty.data, null)
  assert.equal(empty.failure.code, 'network')
})

test('reducePayload：路由级 forbidden 归到 token_mismatch，而不是网络错误', () => {
  const { module } = face()
  const forbidden = module.testing.reducePayload(
    { status: 'ready', data: MAGPIE_SNAPSHOT, failure: null, link: 'live' },
    { ok: false, error: 'forbidden' },
  )
  assert.equal(forbidden.data, null)
  assert.equal(forbidden.failure.code, 'token_mismatch')
})

test('切换器：两个供应商，选中项高亮但不禁用，另一个点击触发 onSwitch', () => {
  const { module } = face()
  const clicked = []
  const providers = [
    { id: 'magpie-a', kind: 'magpie', name: '本机 Magpie', baseUrl: 'http://127.0.0.1:3425', selected: true },
    { id: 'magpie-b', kind: 'magpie', name: '远程 Magpie', baseUrl: 'http://127.0.0.1:3426', selected: false },
  ]
  const tree = module.testing.ProviderSwitch({
    providers,
    selected: 'magpie-a',
    pending: null,
    t,
    onSwitch: (provider) => clicked.push(provider.id),
  })
  const buttons = findAll(tree, (node) => node.type === 'button')
  assert.equal(buttons.length, 2)
  assert.equal(buttons[0].props['aria-pressed'], 'true')
  // 选中项不能 disabled：:disabled 会把 opacity 压到 .55，比未选中的还暗，看着像标错了供应商
  assert.equal(buttons[0].props.disabled, false)
  buttons[0].props.onClick()
  assert.deepEqual(clicked, [], '点选中项是空操作')
  assert.equal(buttons[1].props['aria-pressed'], 'false')
  buttons[1].props.onClick()
  assert.deepEqual(clicked, ['magpie-b'])
})

test('切换器：切换过程中整组禁用，目标项显示「切换中…」', () => {
  const { module } = face()
  const providers = [
    { id: 'magpie-a', kind: 'magpie', name: '本机 Magpie', baseUrl: 'http://127.0.0.1:3425', selected: true },
    { id: 'magpie-b', kind: 'magpie', name: '远程 Magpie', baseUrl: 'http://127.0.0.1:3426', selected: false },
  ]
  const tree = module.testing.ProviderSwitch({
    providers,
    selected: 'magpie-a',
    pending: 'magpie-b',
    t,
    onSwitch: () => {
      throw new Error('切换中不该再触发 onSwitch')
    },
  })
  const buttons = findAll(tree, (node) => node.type === 'button')
  assert.equal(buttons.every((node) => node.props.disabled === true), true)
  assert.match(textOf(buttons[1]), /switching/)
})

test('失效视图：Magpie 缺密钥时只显示密钥状态与重试', () => {
  const { module } = face()
  const providers = [
    {
      id: 'magpie', kind: 'magpie', name: 'Magpie', baseUrl: 'http://127.0.0.1:3425', selected: true,
      credentials: { key: 'missing' },
    },
  ]
  let retried = 0
  const tree = module.testing.FailureView({
    failure: { code: 'missing_credentials', error: '缺少密钥', needsSetup: true },
    providers,
    pending: null,
    switchError: null,
    onRetry: () => {
      retried += 1
    },
    t,
  })
  assert.equal(findAll(tree, (node) => node.type === 'input').length, 0)
  const text = textOf(tree)
  assert.match(text, /keyStatus/)
  assert.match(text, /missing/)
  assert.match(text, /retry/)
  const retryButton = findAll(tree, (node) => node.type === 'button' && textOf(node).includes('retry')).at(-1)
  retryButton.props.onClick()
  assert.equal(retried, 1)
})

test('令牌失效的失效界面：给出刷新页面而不是只让重试', () => {
  const { module } = face()
  const tree = module.testing.FailureView({
    failure: { code: 'token_mismatch', error: '页面令牌与宿主进程不一致' },
    providers: [],
    pending: null,
    switchError: null,
    onRetry: () => {},
    t,
  })
  const text = textOf(tree)
  assert.match(text, /reloadPage/)
  assert.match(text, /reloadHint/)
  assert.match(text, /retry/)
  // 令牌失配时重试不是主按钮（刷新才是）
  const buttons = findAll(tree, (node) => node.type === 'button')
  const retry = buttons.find((node) => textOf(node).includes('retry'))
  assert.equal(retry.props['data-primary'], 'false')
})

test('SSE 解析：心跳跳过，多行 data 拼接', () => {
  const { module } = face()
  const { parseSseBlock, createSseParser } = module.testing.sse
  assert.equal(parseSseBlock(': ping'), null)
  assert.equal(JSON.stringify(parseSseBlock('event: summary\ndata: {"a":1}')), JSON.stringify({ event: 'summary', data: '{"a":1}', id: null, retry: null }))
  const parser = createSseParser()
  assert.equal(parser.push('event: summary\ndata: {"ok":').length, 0)
  assert.equal(JSON.stringify(parser.push('true}\n\n')), JSON.stringify([{ event: 'summary', data: '{"ok":true}', id: null, retry: null }]))
})

test('首次加载中打开弹窗显示加载态，而不是失败态', () => {
  const { module } = face()
  const tree = module.testing.Dialog({
    open: true,
    data: null,
    failure: null,
    status: 'loading',
    link: 'connecting',
    providers: [],
    pending: null,
    switchError: null,
    refresh: () => {},
    onSwitch: () => {},
    onClose: () => {},
    t,
  })
  const text = textOf(tree)
  assert.match(text, /loading/)
  assert.doesNotMatch(text, /failedTitle/)
})

test('SSE 断开但仍有数据时，分节显示未连接与最后更新时间', () => {
  const { module } = face()
  const tree = module.testing.SectionBody({
    data: MAGPIE_SNAPSHOT,
    failure: null,
    link: 'retrying',
    t,
    expanded: false,
    onDetails: () => {},
  })
  const text = textOf(tree)
  assert.match(text, /reconnecting/)
  assert.match(text, /lastUpdated/)
  assert.match(text, /1\.25/)
})

test('切换网关失败时，正常数据视图也显示错误', () => {
  const { module } = face()
  const text = textOf(module.testing.DialogContent({ data: MAGPIE_SNAPSHOT, t, switchError: 'boom' }))
  assert.match(text, /switchFailed/)
  assert.match(text, /boom/)
})

test('模型速度表的中位门槛来自宿主返回的 speedMin', () => {
  const { module } = face()
  const text = textOf(module.testing.DialogContent({
    data: { ...MAGPIE_SNAPSHOT, speedMin: 42 },
    t,
  }))
  assert.match(text, /≥42 token/)
})
