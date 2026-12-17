// 注册 id 必须等于包名（DSH 客户端模块表按包名索引；写裸名会
// "loaded without registering" → 整个客户端半边不激活，面板消失）。
window.__ModuleLoader__.load({
  id: '@qzsy/dsh-usage-board',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /** react-dom 在模块表里；取不到时退化为就地渲染（会被宿主面板裁切）。 */
    let createPortal = null
    try {
      const reactDom = require('react-dom')
      if (reactDom !== null && typeof reactDom.createPortal === 'function') createPortal = reactDom.createPortal
    } catch {
      createPortal = null
    }

    const NS = 'usageBoard'
    const SECTION_ID = 'usage-board'
    const API = '/usage-board/api/summary'
    const STREAM = '/usage-board/api/stream'
    const SOURCE = '/usage-board/api/source'
    const TOKEN_GLOBAL = '__DSH_USAGE_BOARD__'
    const TOKEN_HEADER = 'x-usage-board'

    /**
     * 这些 code 表示「配置/密钥/余额要人处理」，失效视图直接给出修复入口；
     * 其余（限流、网络）只需要重试。与宿主 lib/http.js 的 SETUP_CODES 对齐。
     */
    const SETUP_CODES = ['missing_credentials', 'invalid_credentials', 'forbidden', 'payment_required']

    /** code → 文案 key。新增错误码时两边字典一起补。 */
    const CODE_KEYS = {
      missing_credentials: 'codeMissingCredentials',
      invalid_credentials: 'codeInvalidCredentials',
      forbidden: 'codeForbidden',
      payment_required: 'codePaymentRequired',
      rate_limited: 'codeRateLimited',
      network: 'codeNetwork',
      not_found: 'codeNotFound',
      invalid_response: 'codeInvalidResponse',
      unsupported_provider: 'codeUnsupported',
      token_mismatch: 'codeTokenMismatch',
      magpie_unavailable: 'magpieMissingTitle',
    }

    /* ------------------------------------------------------------------ 文案 */

    const ZH = {
      title: '用量看板',
      open: '打开用量看板',
      sectionLabel: 'Magpie 用量（全机）',
      details: '详情',
      quotaTitle: '余额 / 额度',
      remaining: '剩余',
      used: '已用',
      resetsAt: '重置',
      unlimited: '无限',
      quotaUnavailable: '额度不可用',
      quotaEmpty: 'Magpie 没有返回余额卡',
      today: '今日用量',
      tokensToday: '今日 Token',
      ttftAvg: '首 Token 平均',
      ttftMedian: '首 Token 中位',
      ttftAvgToday: '首 Token 全量均',
      outputSpeed: '输出速度',
      outputSpeedMedian: '输出速度中位',
      outputSpeedAvg: '输出速度均',
      meanShort: '均',
      todayAvg: '今日全量均',
      medianHint: '成功回复中位',
      modelSpeed: '模型速度',
      modelLabel: '模型',
      speed: '速度',
      duration: '耗时',
      speedMeta: '成功且 ≥100 token 中位',
      tokensPerSecond: 'tokens/s',
      requests: '次',
      requestsTotal: '请求数',
      requestsToday: '今日请求',
      tokens: 'tokens',
      balance: '余额',
      cumulative: '累计',
      errorRate: '出错率',
      successRate: '成功率',
      throughput: '吞吐',
      ttft: '首字',
      hour24: '近 24 小时',
      hour24Short: '近24h',
      day7: '近 7 天',
      day30: '近 30 天',
      week: '7 天',
      heat: '活跃热力',
      models: '模型分布',
      recent: '最近请求',
      periods: '计费周期',
      refresh: '刷新',
      close: '关闭',
      retry: '重试',
      loading: '正在读取用量…',
      empty: '暂无数据',
      updated: '更新于',
      lastUpdated: '最后更新于',
      live: '实时',
      liveHint: '面板刷新完成时通过 SSE 推送同一份快照',
      connecting: '连接中',
      disconnected: '未连接',
      reconnecting: '重连中',
      provider: '供应商',
      switching: '切换中…',
      switchFailed: '切换失败',
      noCredential: '未配置凭据',
      failedTitle: '用量不可用',
      failedHintSetup: '修好下面这一项即可恢复。',
      failedHintRetry: '供应商临时不可用，稍后重试即可。',
      codeMissingCredentials: '凭据缺失',
      codeInvalidCredentials: '密钥无效',
      codeForbidden: '密钥无权限或被禁用',
      codePaymentRequired: '余额不足',
      codeRateLimited: '供应商限流',
      codeNetwork: '网络或服务异常',
      codeNotFound: '接口不存在',
      codeInvalidResponse: '返回格式不符合预期',
      codeUnsupported: '供应商不可用',
      codeTokenMismatch: '页面令牌已失效',
      reloadPage: '刷新页面',
      reloadHint: '页面来自重启前的进程，刷新后即可恢复',
      failedShort: '失效',
      openDetail: '点击查看原因',
      detailsTitle: '供应商与凭据',
      current: '当前',
      copyError: '复制错误',
      copied: '已复制',
      tokenMissing: '插件令牌缺失，请重启 dsh web',
      keyStatus: '密钥',
      configured: '已配置',
      missing: '缺失',
      noteAccount: '账户级口径',
      settings: '供应商设置',
      magpieMissingTitle: '未检测到 Magpie',
      magpieNotInstalled: '未安装',
      magpieNotRunning: '未运行',
      magpieSetupShort: '点「详情」查看安装与配置',
      magpieSetupHint: '安装并启动 Magpie 网关后，这里会自动恢复。',
      magpieSetupTitle: '配置 Magpie',
      retryAfterSetup: '安装后重试',
      recheck: '重新检测',
      copy: '复制',
      setupInstall: '安装 Magpie',
      setupStart: '启动网关',
      setupGateway: '网关地址',
      setupKey: '网关凭据',
      setupKeyHint: '在 DSH 凭据中配置',
      setupConfig: '若 Magpie 运行在其他地址，修改 usage-board 的 providers：',
      setupDocs: '安装文档',
      copyConfig: '复制配置',
    }

    const EN = {
      title: 'Usage',
      open: 'Open usage board',
      sectionLabel: 'Magpie usage (machine-wide)',
      details: 'Details',
      quotaTitle: 'Balance & limits',
      remaining: 'Left',
      used: 'Used',
      resetsAt: 'Resets',
      unlimited: 'Unlimited',
      quotaUnavailable: 'Limits unavailable',
      quotaEmpty: 'Magpie returned no balance cards',
      today: 'Today',
      tokensToday: 'Today tokens',
      ttftAvg: 'First token avg',
      ttftMedian: 'First token median',
      ttftAvgToday: 'First token avg (all)',
      outputSpeed: 'Output speed',
      outputSpeedMedian: 'Output speed median',
      outputSpeedAvg: 'Output speed avg',
      meanShort: 'avg',
      todayAvg: 'today avg',
      medianHint: 'Median of successful replies',
      modelSpeed: 'Model speed',
      modelLabel: 'Model',
      speed: 'Speed',
      duration: 'Duration',
      speedMeta: 'Median · ≥100 tokens, successful',
      tokensPerSecond: 'tokens/s',
      requests: 'req',
      requestsTotal: 'Requests',
      requestsToday: 'Today',
      tokens: 'tokens',
      balance: 'Balance',
      cumulative: 'Used',
      errorRate: 'Errors',
      successRate: 'Success',
      throughput: 'Throughput',
      ttft: 'TTFT',
      hour24: 'Last 24 hours',
      hour24Short: '24h',
      day7: 'Last 7 days',
      day30: 'Last 30 days',
      week: '7d',
      heat: 'Activity',
      models: 'Models',
      recent: 'Recent requests',
      periods: 'Billing periods',
      refresh: 'Refresh',
      close: 'Close',
      retry: 'Retry',
      loading: 'Loading usage…',
      empty: 'No data',
      updated: 'Updated',
      lastUpdated: 'Last updated',
      live: 'Live',
      liveHint: 'Pushed over SSE when the host refresh completes',
      connecting: 'Connecting',
      disconnected: 'Offline',
      reconnecting: 'Reconnecting',
      provider: 'Provider',
      switching: 'Switching…',
      switchFailed: 'Switch failed',
      noCredential: 'No credentials',
      failedTitle: 'Usage unavailable',
      failedHintSetup: 'Fix the item below to recover.',
      failedHintRetry: 'Provider is temporarily unavailable. Retry later.',
      codeMissingCredentials: 'Credentials missing',
      codeInvalidCredentials: 'Invalid key',
      codeForbidden: 'Key lacks permission',
      codePaymentRequired: 'Insufficient balance',
      codeRateLimited: 'Rate limited',
      codeNetwork: 'Network or service error',
      codeNotFound: 'Endpoint not found',
      codeInvalidResponse: 'Unexpected response',
      codeUnsupported: 'Provider unavailable',
      codeTokenMismatch: 'Page token expired',
      reloadPage: 'Reload page',
      reloadHint: 'This page predates the last dsh-web restart; reload to recover',
      failedShort: 'Down',
      openDetail: 'Click for details',
      detailsTitle: 'Providers & credentials',
      current: 'Current',
      copyError: 'Copy error',
      copied: 'Copied',
      tokenMissing: 'Plugin token missing, restart dsh web',
      keyStatus: 'Key',
      configured: 'configured',
      missing: 'missing',
      noteAccount: 'Account-wide',
      settings: 'Providers',
      magpieMissingTitle: 'Magpie not detected',
      magpieNotInstalled: 'Not installed',
      magpieNotRunning: 'Not running',
      magpieSetupShort: 'Open details for install and setup',
      magpieSetupHint: 'Install and start the Magpie gateway; this panel will recover automatically.',
      magpieSetupTitle: 'Set up Magpie',
      retryAfterSetup: 'Retry after setup',
      recheck: 'Check again',
      copy: 'Copy',
      setupInstall: 'Install Magpie',
      setupStart: 'Start the gateway',
      setupGateway: 'Gateway',
      setupKey: 'Gateway key',
      setupKeyHint: 'Set in DSH credentials',
      setupConfig: 'If Magpie runs elsewhere, update usage-board providers:',
      setupDocs: 'Install docs',
      copyConfig: 'Copy config',
    }

    /* ------------------------------------------------------------------ 样式 */

    const CSS = `
/* 会话面板分节：摘要 + 两列指标，使用 Claude 面板的字号与色彩变量。 */
.ub-section{display:flex;flex-direction:column;gap:8px;min-width:0;padding:2px 6px 0;
  color:var(--dsw-alias-label-primary);font:var(--dsw-font-xs-13);line-height:20px}
.ub-summary{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;min-width:0}
.ub-summary-main{display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:0}
.ub-summary-label{color:var(--dsw-alias-label-tertiary);
  font-size:calc(11px * var(--dsh-claude-interface-font-scale,1));line-height:16px;letter-spacing:.02em}
.ub-summary-value{font-family:var(--dsh-claude-font-serif,inherit);
  font-size:calc(22px * var(--dsh-claude-interface-font-scale,1));
  line-height:calc(28px * var(--dsh-claude-interface-font-scale,1));
  font-weight:500;letter-spacing:-.02em;font-variant-numeric:tabular-nums;
  color:var(--dsw-alias-label-primary);white-space:nowrap}
.ub-summary-value-muted{color:var(--dsw-alias-label-tertiary)}
.ub-summary-meta{color:var(--dsw-alias-label-tertiary);
  font-size:calc(11px * var(--dsh-claude-interface-font-scale,1));line-height:16px;
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ub-summary-meta[data-tone="bad"]{color:var(--dsw-alias-state-error-primary)}
.ub-summary-meta[data-tone="muted"]{color:var(--dsw-alias-label-tertiary)}
.ub-detail{flex:none;border:0;background:none;padding:0;cursor:pointer;
  color:var(--dsw-alias-label-secondary);font:inherit;
  font-size:calc(11px * var(--dsh-claude-interface-font-scale,1));line-height:16px;white-space:nowrap}
.ub-detail:hover{color:var(--dsw-alias-label-primary)}
.ub-detail:focus-visible{outline:1.5px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));
  outline-offset:2px;border-radius:4px}
.ub-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px;
  padding-top:8px;border-top:.5px solid var(--dsw-alias-border-l2)}
.ub-stat{display:flex;flex-direction:column;gap:1px;min-width:0}
.ub-speed-source{grid-column:1/-1;min-width:0;color:var(--dsw-alias-label-tertiary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-size:calc(10px * var(--dsh-claude-interface-font-scale,1));line-height:15px}
.ub-stat-label{color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-size:calc(10.5px * var(--dsh-claude-interface-font-scale,1));line-height:15px}
.ub-stat-value{color:var(--dsw-alias-label-primary);font-weight:500;font-variant-numeric:tabular-nums;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-size:calc(13px * var(--dsh-claude-interface-font-scale,1));line-height:18px}
.ub-stat-hint{color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-size:calc(9.5px * var(--dsh-claude-interface-font-scale,1));line-height:13px;font-variant-numeric:tabular-nums}
.ub-quotas{display:flex;flex-direction:column;gap:6px;padding-top:8px;
  border-top:.5px solid var(--dsw-alias-border-l2)}
.ub-quotas-head{color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-size:calc(10.5px * var(--dsh-claude-interface-font-scale,1));line-height:15px}
.ub-quota-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;min-width:0}
.ub-quota-label{min-width:0;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis;font-size:calc(11.5px * var(--dsh-claude-interface-font-scale,1));line-height:17px}
.ub-quota-value{flex:none;color:var(--dsw-alias-label-primary);font-weight:500;font-variant-numeric:tabular-nums;
  white-space:nowrap;font-size:calc(12px * var(--dsh-claude-interface-font-scale,1));line-height:17px}
.ub-quota-value[data-tone="bad"]{color:var(--dsw-alias-state-error-primary)}

.ubd-root{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;
  padding:max(24px,var(--dsh-frame-overlay-top,24px)) 24px}
.ubd-mask{position:absolute;inset:0;background:color-mix(in srgb,var(--dsw-alias-bg-mask-2) 58%,transparent);
  backdrop-filter:blur(2px);animation:ubd-fade .16s ease-out}
.ubd-dialog{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;
  width:min(760px,100%);max-height:min(660px,calc(100dvh - 48px));overflow:hidden;
  border-radius:18px;border:1px solid var(--dsw-alias-border-l2);
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 94%,transparent);
  backdrop-filter:blur(24px) saturate(1.05);
  box-shadow:0 32px 80px -48px color-mix(in srgb,var(--dsw-alias-bg-mask-1) 95%,transparent);
  color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family,inherited);
  animation:ubd-in .18s cubic-bezier(.2,.8,.2,1)}
.ubd-dialog:focus{outline:none}
.ubd-head{display:flex;flex:0 0 auto;align-items:center;gap:12px;padding:13px 14px 12px 22px;
  border-bottom:1px solid var(--dsw-alias-border-l1)}
.ubd-title{margin:0;font-size:14px;line-height:20px;font-weight:600;letter-spacing:.01em;flex:0 0 auto}
.ubd-head-main{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 auto}
.ubd-sub{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-live{display:inline-flex;align-items:center;gap:5px;margin-left:8px;font-size:9.5px;
  color:var(--dsw-alias-state-success-primary)}
.ubd-live::before{content:"";width:4px;height:4px;border-radius:50%;background:currentColor}
.ubd-live[data-live="retrying"],.ubd-live[data-live="connecting"]{color:var(--dsw-alias-label-tertiary)}
.ubd-head-actions{margin-left:0;flex:0 0 auto;display:flex;align-items:center;gap:2px}
.ubd-btn{width:28px;height:28px;display:grid;place-items:center;border:0;border-radius:8px;
  background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;
  transition:background .12s ease-out,color .12s ease-out}
.ubd-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.ubd-btn[data-spin="true"] svg{animation:ub-spin .2s linear}

    /* 供应商切换：分段控件，所有供应商一眼可见 */
.ubd-switch{flex:0 0 auto;display:inline-flex;align-items:center;gap:2px;padding:2px;
  border-radius:9px;border:1px solid var(--dsw-alias-border-l1);
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 7%,transparent)}
.ubd-switch-btn{appearance:none;border:0;border-radius:7px;padding:3px 9px;
  font-size:10px;line-height:15px;font-weight:500;font-family:inherit;
  color:var(--dsw-alias-label-tertiary);background:transparent;cursor:pointer;
  white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;
  transition:background .14s ease-out,color .14s ease-out}
.ubd-switch-btn:hover{color:var(--dsw-alias-label-primary)}
/* 选中项必须最亮：不要给它加 disabled（那会把 opacity 降到 .55，比未选中的还暗，
   看上去就像标错了供应商）。bg-layer-1 在深色主题下与弹窗底同色，改用文字色叠一层。 */
.ubd-switch-btn[aria-pressed="true"]{color:var(--dsw-alias-label-primary);font-weight:600;cursor:default;
  background:color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent);
  box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-bg-mask-2) 24%,transparent)}
.ubd-switch-btn:disabled{cursor:default;opacity:.55}
.ubd-switch-btn:focus-visible{outline:2px solid var(--dsw-alias-border-selected);outline-offset:1px}

.ubd-hero{display:grid;flex:0 0 auto;grid-template-columns:minmax(0,auto) minmax(0,1fr) auto;
  align-items:end;gap:24px;padding:16px 22px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ubd-hero-main{min-width:0}
.ubd-hero-label{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary);letter-spacing:.03em}
.ubd-hero-value{margin-top:2px;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.03em;
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-hero-sub{margin-top:2px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary);
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-spark{min-width:0;padding-bottom:2px}
.ubd-spark-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  font-size:9.5px;line-height:13px;color:var(--dsw-alias-label-tertiary)}
.ubd-spark-title{letter-spacing:.03em}
.ubd-spark-total{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.ubd-spark-bars{display:flex;align-items:flex-end;gap:6px;height:30px;margin-top:6px}
.ubd-spark-col{flex:1;height:100%;display:flex;align-items:flex-end;min-width:0}
.ubd-spark-bar{width:100%;min-height:2px;border-radius:2px 2px 0 0;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 26%,transparent)}
.ubd-spark-col:last-child .ubd-spark-bar{background:var(--dsw-alias-brand-primary)}
.ubd-spark-axis{display:flex;gap:6px;margin-top:4px;font-size:8.5px;line-height:12px;
  color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ubd-spark-axis span{flex:1;text-align:center;white-space:nowrap}
.ubd-hero-side{display:flex;align-items:center;gap:10px;padding-bottom:1px}
.ubd-ring{flex:0 0 auto;display:block}
.ubd-ring-track{stroke:color-mix(in srgb,var(--dsw-alias-label-tertiary) 16%,transparent)}
.ubd-ring-fill{stroke:var(--dsw-alias-brand-primary)}
.ubd-ring-text{fill:var(--dsw-alias-label-secondary);font-size:8.5px;font-variant-numeric:tabular-nums}
.ubd-hero-side-text{display:flex;flex-direction:column;gap:0}
.ubd-hero-side-label{font-size:9px;line-height:12px;color:var(--dsw-alias-label-tertiary);letter-spacing:.03em}
.ubd-hero-side-value{font-size:13px;line-height:18px;font-weight:600;letter-spacing:-.01em;
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-hero-side-sub{font-size:9px;line-height:13px;color:var(--dsw-alias-label-tertiary);
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-health{display:flex;flex:0 0 auto;align-items:baseline;flex-wrap:wrap;
  gap:0 18px;padding:9px 22px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.ubd-health-item{display:flex;align-items:baseline;gap:6px;min-width:0}
.ubd-health-item+.ubd-health-item{border-left:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 55%,transparent);
  padding-left:18px}
.ubd-health-label{font-size:9px;line-height:13px;color:var(--dsw-alias-label-tertiary);letter-spacing:.03em}
.ubd-health-value{font-size:11px;line-height:13px;color:var(--dsw-alias-label-secondary);
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-health-value[data-tone="bad"]{color:var(--dsw-alias-state-error-primary)}
.ubd-inline-error{flex:0 0 auto;margin:10px 22px 0;padding:8px 11px;border-radius:9px;
  font-size:10px;line-height:15px;color:var(--dsw-alias-state-error-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent);
  border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 20%,transparent)}
.ubd-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;
  padding:16px 22px 18px;display:grid;grid-template-columns:minmax(0,1fr) 236px;gap:22px}
.ubd-body[data-cols="1"]{grid-template-columns:minmax(0,1fr)}
.ubd-body::-webkit-scrollbar{width:8px}
.ubd-body::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 24%,transparent);
  border-radius:4px}
.ubd-col{display:flex;flex-direction:column;gap:16px;min-width:0}
.ubd-quotas-section{grid-column:1/-1;min-width:0}
.ubd-span{grid-column:1/-1;min-width:0}
.ubd-quotas{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}
.ubd-quota-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px;
  border:1px solid var(--dsw-alias-border-l1);border-radius:12px;
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent)}
.ubd-quota-head{display:flex;align-items:baseline;gap:8px;min-width:0}
.ubd-quota-name{min-width:0;color:var(--dsw-alias-label-primary);font-size:11px;font-weight:600;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-quota-plan{min-width:0;color:var(--dsw-alias-label-tertiary);font-size:9.5px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-quota-user{color:var(--dsw-alias-label-tertiary);font-size:9px;line-height:13px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-quota-balance{color:var(--dsw-alias-label-primary);font-size:20px;line-height:24px;font-weight:600;
  letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.ubd-quota-window{display:flex;flex-direction:column;gap:5px;min-width:0}
.ubd-quota-window-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0}
.ubd-quota-window-name{min-width:0;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-quota-window-value{flex:none;color:var(--dsw-alias-label-primary);font-size:11px;line-height:14px;
  font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-quota-bar{height:6px;border-radius:3px;overflow:hidden;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 12%,transparent)}
.ubd-quota-fill{display:block;height:100%;border-radius:3px;
  background:color-mix(in srgb,var(--dsw-alias-brand-primary) 64%,transparent)}
.ubd-quota-fill[data-tone="bad"]{background:var(--dsw-alias-state-error-primary)}
.ubd-quota-window-meta{display:flex;flex-wrap:wrap;gap:4px 10px;color:var(--dsw-alias-label-tertiary);
  font-size:9px;line-height:13px;font-variant-numeric:tabular-nums}
.ubd-quota-error{margin:0;color:var(--dsw-alias-state-error-primary);font-size:10px;line-height:15px;
  overflow-wrap:anywhere}
.ubd-quota-updated{color:var(--dsw-alias-label-tertiary);font-size:9px;line-height:13px;
  font-variant-numeric:tabular-nums}
.ubd-quota-empty{padding:2px 0;color:var(--dsw-alias-label-tertiary);font-size:10.5px}
.ubd-panel{min-width:0}
.ubd-panel-head{display:flex;align-items:baseline;gap:8px;margin-bottom:8px}
.ubd-panel-title{font-size:10px;line-height:14px;font-weight:600;color:var(--dsw-alias-label-secondary);
  letter-spacing:.05em}
.ubd-panel-meta{margin-left:auto;font-size:9.5px;line-height:14px;color:var(--dsw-alias-label-tertiary);
  font-variant-numeric:tabular-nums;white-space:nowrap}
.ubd-bars{display:flex;align-items:flex-end;gap:3px;height:84px;
  border-bottom:1px solid var(--dsw-alias-border-l1)}
.ubd-bar{position:relative;flex:1;min-width:0;height:100%;display:flex;align-items:flex-end}
.ubd-bar-fill{width:100%;min-height:0;border-radius:2px 2px 0 0;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 24%,transparent);
  transition:height .18s cubic-bezier(.2,.7,0,1),background .12s ease-out}
.ubd-bar[data-now="true"] .ubd-bar-fill{background:var(--dsw-alias-brand-primary)}
.ubd-bar:hover .ubd-bar-fill{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 76%,transparent)}
.ubd-bar-tip{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);
  padding:3px 6px;border-radius:6px;font-size:10px;line-height:14px;white-space:nowrap;
  pointer-events:none;opacity:0;z-index:2;
  color:var(--dsw-alias-tooltip-label);background:var(--dsw-alias-tooltip-bg);
  transition:opacity .12s ease-out}
.ubd-bar:hover .ubd-bar-tip{opacity:1}
.ubd-axis{display:flex;justify-content:space-between;margin-top:7px;font-size:9px;line-height:13px;
  color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;letter-spacing:.02em}
.ubd-heat{display:flex;flex-direction:column;gap:3px}
.ubd-heat-row{display:grid;grid-template-columns:24px repeat(24,minmax(0,1fr));gap:2px;align-items:center}
.ubd-heat-day{font-size:8.5px;line-height:12px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ubd-heat-cell{height:8px;border-radius:2px;background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 8%,transparent)}
.ubd-heat-cell[data-level="1"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent)}
.ubd-heat-cell[data-level="2"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent)}
.ubd-heat-cell[data-level="3"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 46%,transparent)}
.ubd-heat-cell[data-level="4"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,transparent)}
.ubd-heat-legend{display:flex;align-items:center;gap:4px;margin-top:7px;font-size:8.5px;line-height:12px;
  color:var(--dsw-alias-label-tertiary)}
.ubd-heat-legend i{display:block;width:9px;height:6px;border-radius:2px;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 8%,transparent)}
.ubd-heat-legend i[data-level="1"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent)}
.ubd-heat-legend i[data-level="2"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent)}
.ubd-heat-legend i[data-level="3"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 46%,transparent)}
.ubd-heat-legend i[data-level="4"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,transparent)}
.ubd-models{display:flex;flex-direction:column;gap:1px}
.ubd-model{display:grid;grid-template-columns:minmax(0,1fr) auto auto;
  align-items:baseline;gap:8px;padding:6px 8px;margin:0 -8px;border-radius:6px;
  font-size:10.5px;line-height:16px;overflow:hidden;transition:background .12s ease-out}
.ubd-model:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ubd-model-name{color:var(--dsw-alias-label-secondary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-model-req{color:var(--dsw-alias-label-tertiary);
  font-variant-numeric:tabular-nums;white-space:nowrap;font-size:9px}
.ubd-model-cost{color:var(--dsw-alias-label-secondary);
  font-variant-numeric:tabular-nums;white-space:nowrap;min-width:46px;text-align:right;font-size:10px}
.ubd-speeds{display:flex;flex-direction:column;gap:1px}
.ubd-speed{display:grid;grid-template-columns:minmax(0,1fr) 64px 56px 56px 56px;
  align-items:baseline;gap:8px;padding:5px 6px;margin:0 -6px;border-radius:6px;
  font-size:10px;line-height:15px;font-variant-numeric:tabular-nums;text-align:right;
  color:var(--dsw-alias-label-secondary);white-space:nowrap;transition:background .12s ease-out}
.ubd-speed:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ubd-speed>span:first-child{text-align:left}
.ubd-speed-head{color:var(--dsw-alias-label-tertiary);font-size:8.5px;line-height:12px;
  letter-spacing:.03em;padding-top:0;padding-bottom:2px}
.ubd-speed-head:hover{background:none}
.ubd-speed-name{min-width:0;overflow:hidden;text-overflow:ellipsis}
.ubd-recent{display:flex;flex-direction:column}
.ubd-req{display:grid;grid-template-columns:48px minmax(0,1fr) auto auto;align-items:baseline;
  gap:10px;padding:5px 6px;margin:0 -6px;border-radius:6px;font-size:10.5px;line-height:16px;
  min-width:0;transition:background .12s ease-out}
.ubd-req:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ubd-req[data-error="true"]{box-shadow:inset 2px 0 0 var(--dsw-alias-state-error-primary)}
.ubd-req-time{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;
  font-size:9px;letter-spacing:.02em}
.ubd-req-model{color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-req-meta{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;
  white-space:nowrap;font-size:9px}
.ubd-req-cost{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;
  white-space:nowrap;font-size:9px;min-width:42px;text-align:right}

/* 周期对比：今日 / 7 天 / 30 天汇总 */
.ubd-periods{display:flex;flex-direction:column;gap:9px}
.ubd-period{display:grid;grid-template-columns:52px minmax(0,1fr) auto;align-items:center;gap:10px}
.ubd-period-label{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary)}
.ubd-period-bar{position:relative;height:8px;border-radius:4px;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 10%,transparent);overflow:hidden}
.ubd-period-fill{display:block;height:100%;border-radius:4px;
  background:color-mix(in srgb,var(--dsw-alias-brand-primary) 52%,transparent)}
.ubd-period[data-now="true"] .ubd-period-fill{background:var(--dsw-alias-brand-primary)}
.ubd-period-value{font-size:11px;line-height:14px;color:var(--dsw-alias-label-secondary);
  font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right;min-width:64px}
.ubd-period-meta{display:flex;gap:12px;margin-top:10px;font-size:9px;line-height:13px;
  color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}

.ubd-foot{flex:0 0 auto;padding:10px 22px 12px;border-top:1px solid var(--dsw-alias-border-l1);
  font-size:9.5px;line-height:14px;color:var(--dsw-alias-label-tertiary);letter-spacing:.01em}
.ubd-empty{padding:18px 8px;text-align:center;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}

/* 失效视图：说清楚哪一项坏了，并给出「重试 / 切换 / 补令牌」 */
.ubd-fail{flex:1;min-height:0;overflow-y:auto;display:block;padding:26px 24px 30px}
.ubd-fail-inner{width:100%;max-width:460px;margin:0 auto;display:flex;flex-direction:column;align-items:center;
  gap:9px;text-align:center}
.ubd-fail-icon{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;margin:2px 0 4px;
  color:var(--dsw-alias-state-error-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);
  border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent)}
.ubd-fail-title{font-size:15px;line-height:22px;font-weight:600;letter-spacing:.01em}
.ubd-fail-msg{font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-secondary);
  word-break:break-word;max-width:100%}
.ubd-fail-hint{font-size:10px;line-height:16px;color:var(--dsw-alias-label-tertiary);max-width:380px}
.ubd-fail-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:5px}
.ubd-setup{align-self:stretch;margin-top:12px;padding:13px 14px;border-radius:12px;text-align:left;
  border:1px solid var(--dsw-alias-border-l1);
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent)}
.ubd-setup-title{font-size:10.5px;line-height:15px;font-weight:600;color:var(--dsw-alias-label-primary);
  margin-bottom:8px}
.ubd-setup-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:8px}
.ubd-setup-head .ubd-setup-title{margin-bottom:0}
.ubd-setup-code-row{display:flex;align-items:stretch;gap:6px}
.ubd-setup-code-row .ubd-setup-code{flex:1;min-width:0}
.ubd-copy{flex:none;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;
  color:var(--dsw-alias-label-secondary);font:inherit;font-size:9px;line-height:14px;padding:2px 8px;
  cursor:pointer;white-space:nowrap}
.ubd-copy:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.ubd-setup-steps{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.ubd-setup-step{display:flex;flex-direction:column;gap:3px;font-size:10px;line-height:15px;
  color:var(--dsw-alias-label-secondary)}
.ubd-setup-code{display:block;padding:6px 8px;border-radius:6px;overflow-x:auto;
  font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:9.5px;line-height:14px;
  color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 10%,transparent);
  white-space:pre;user-select:all}
.ubd-setup-value{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary)}
.ubd-setup-value code{font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);
  font-size:9.5px;color:var(--dsw-alias-label-primary);word-break:break-all}
.ubd-setup-config{margin:8px 0 0;padding:7px 9px;border-radius:7px;overflow-x:auto;
  font-family:var(--dsw-font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:9px;line-height:14px;
  color:var(--dsw-alias-label-secondary);white-space:pre;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 8%,transparent)}
.ubd-setup-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:9px}
.ubd-setup-link{font-size:9.5px;line-height:14px;color:var(--dsw-alias-brand-primary);text-decoration:none}
.ubd-setup-link:hover{text-decoration:underline}
.ubd-fail-details{align-self:stretch;margin-top:14px;padding-top:14px;display:flex;flex-direction:column;gap:7px;
  text-align:left;border-top:1px solid var(--dsw-alias-border-l1)}
.ubd-fail-details-title{font-size:9px;line-height:13px;color:var(--dsw-alias-label-tertiary);
  letter-spacing:.06em}
.ubd-fail-details .ubd-switch{align-self:flex-start;margin:1px 0 3px}
.ubd-prov{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:1px 8px;
  padding:9px 11px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,transparent)}
.ubd-prov[data-selected="true"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 32%,var(--dsw-alias-border-l1))}
.ubd-prov-name{font-size:11px;line-height:15px;font-weight:600;color:var(--dsw-alias-label-primary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-prov-current{flex:0 0 auto;font-size:8.5px;line-height:13px;padding:1px 6px;border-radius:999px;
  color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);
  align-self:center}
.ubd-prov-host{grid-column:1 / -1;font-size:9px;line-height:13px;color:var(--dsw-alias-label-tertiary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ubd-prov-pills{grid-column:1 / -1;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.ubd-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;
  font-size:9.5px;line-height:14px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;
  background:color-mix(in srgb,var(--dsw-alias-label-tertiary) 12%,transparent)}
.ubd-pill::before{content:"";width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.75}
.ubd-pill[data-ok="true"]::before{background:var(--dsw-alias-state-success-primary);opacity:1}
.ubd-pill[data-ok="false"]::before{background:var(--dsw-alias-state-error-primary);opacity:1}
.ubd-pill[data-ok="true"]{color:var(--dsw-alias-state-success-primary)}
.ubd-pill[data-ok="false"]{color:var(--dsw-alias-state-error-primary)}
.ubd-action{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 12px;
  border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;
  font-family:inherit;font-size:10.5px;color:var(--dsw-alias-label-primary);cursor:pointer;
  transition:background .12s ease-out,border-color .12s ease-out}
.ubd-action:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ubd-action[data-primary="true"]{border-color:transparent;
  color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1));
  background:var(--dsw-alias-brand-primary);font-weight:500}
.ubd-action[data-primary="true"]:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,var(--dsw-alias-label-secondary))}
.ubd-action:disabled{opacity:.55;cursor:default}
@keyframes ubd-fade{from{opacity:0}to{opacity:1}}
@keyframes ubd-in{from{opacity:0;transform:translateY(6px) scale(.995)}to{opacity:1;transform:none}}
@keyframes ub-spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){
  .ubd-dialog,.ubd-mask,.ubd-bar-fill{animation:none;transition:none}
}
@media (max-width:720px){
  .ubd-root{padding:10px}
  .ubd-dialog{width:100%;max-height:calc(100dvh - 20px);border-radius:14px}
  .ubd-body{grid-template-columns:minmax(0,1fr)}
  .ubd-hero{grid-template-columns:minmax(0,1fr) auto;gap:14px}
  .ubd-spark{display:none}
}
`

    /** 样式只挂一次；卸载时移除，避免重载后叠加多份。 */
    function installStyles() {
      if (typeof document === 'undefined') return () => {}
      const existing = document.querySelector('style[data-usage-board="styles"]')
      if (existing !== null) return () => {}
      const style = document.createElement('style')
      style.setAttribute('data-usage-board', 'styles')
      style.textContent = CSS
      document.head.appendChild(style)
      return () => {
        style.remove()
      }
    }

    /* ------------------------------------------------------------------ 图标 */

    function IconRefresh() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M13 8a5 5 0 1 1-1.5-3.6', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round' }),
        h('path', { d: 'M13 3.2V6h-2.8', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
    }

    function IconClose() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linecap': 'round' }))
    }

    function IconAlert() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M8 2.6l5.6 10.2H2.4L8 2.6z', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
        h('path', { d: 'M8 6.6v3M8 11.3v.1', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round' }))
    }

    /* ------------------------------------------------------------------ 格式化 */

    /** 金额：金额单位由快照的 `unit` 决定，不在客户端做汇率换算。 */
    function fmtMoney(value, unit) {
      const num = Number(value)
      if (!Number.isFinite(num)) return '—'
      const symbol = unit === 'USD' ? '$' : '¥'
      const abs = Math.abs(num)
      if (unit === 'USD') {
        if (abs >= 100_000) return `${symbol}${(num / 1000).toFixed(0)}k`
        if (abs >= 10_000) return `${symbol}${(num / 1000).toFixed(1)}k`
        if (abs >= 1_000) return `${symbol}${Math.round(num).toLocaleString('en-US')}`
        if (abs >= 100) return `${symbol}${num.toFixed(1)}`
        return `${symbol}${num.toFixed(2)}`
      }
      if (abs >= 10_000) return `${symbol}${(num / 10_000).toFixed(2)}万`
      if (abs >= 1_000) return `${symbol}${Math.round(num).toLocaleString('zh-CN')}`
      if (abs >= 100) return `${symbol}${num.toFixed(1)}`
      return `${symbol}${num.toFixed(2)}`
    }

    function fmtTokens(value) {
      const num = Number(value)
      if (!Number.isFinite(num) || num <= 0) return '0'
      if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`
      if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`
      if (num >= 1e3) return `${(num / 1e3).toFixed(1)}k`
      return String(Math.round(num))
    }

    function fmtCount(value) {
      const num = Number(value)
      if (!Number.isFinite(num)) return '—'
      return Math.round(num).toLocaleString('zh-CN')
    }

    function fmtTps(value) {
      const num = Number(value)
      if (!Number.isFinite(num) || num <= 0) return '—'
      return num >= 100 ? String(Math.round(num)) : num.toFixed(1)
    }

    function fmtMs(value) {
      const num = Number(value)
      if (!Number.isFinite(num) || num <= 0) return '—'
      return num >= 1000 ? `${(num / 1000).toFixed(2)}s` : `${Math.round(num)}ms`
    }

    function fmtPct(value, digits = 0) {
      const num = Number(value)
      if (!Number.isFinite(num)) return '—'
      return `${(num * 100).toFixed(digits)}%`
    }

    function fmtClock(ts) {
      const num = Number(ts)
      if (!Number.isFinite(num) || num <= 0) return '—'
      const date = new Date(num)
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }

    function fmtClockSeconds(ts) {
      const num = Number(ts)
      if (!Number.isFinite(num) || num <= 0) return '—'
      const date = new Date(num)
      return [date.getHours(), date.getMinutes(), date.getSeconds()]
        .map((part) => String(part).padStart(2, '0'))
        .join(':')
    }

    function fmtQuotaPct(value) {
      const num = Number(value)
      if (!Number.isFinite(num)) return '—'
      const rounded = Math.round(num * 10) / 10
      return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`
    }

    function fmtQuotaAmount(value, unit) {
      const num = Number(value)
      if (!Number.isFinite(num)) return '—'
      if (unit === 'USD' || unit === 'CNY') return fmtMoney(num, unit)
      const text = num.toLocaleString('en-US', { maximumFractionDigits: 2 })
      return unit === null || unit === undefined || unit === '' ? text : `${text} ${unit}`
    }

    function fmtQuotaTime(value) {
      const ts = typeof value === 'number' ? value : Date.parse(typeof value === 'string' ? value : '')
      if (!Number.isFinite(ts)) return '—'
      const date = new Date(ts)
      const options = { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric'
      try {
        return date.toLocaleString(undefined, options)
      } catch {
        return date.toLocaleString()
      }
    }

    function quotaWindowFill(window) {
      if (window === null || typeof window !== 'object' || window.unlimited === true || window.text === true) return null
      if (Number.isFinite(window.remaining)) return Math.max(0, Math.min(100, window.remaining))
      if (Number.isFinite(window.used)) return Math.max(0, Math.min(100, 100 - window.used))
      return null
    }

    function quotaWindowValue(window, t) {
      if (window.unlimited === true) return t('unlimited')
      if (typeof window.display === 'string' && window.display !== '') return window.display
      if (Number.isFinite(window.balance)) return fmtQuotaAmount(window.balance, window.unit)
      if (Number.isFinite(window.remaining)) return `${t('remaining')} ${fmtQuotaPct(window.remaining)}`
      if (Number.isFinite(window.used)) return `${t('used')} ${fmtQuotaPct(window.used)}`
      if (Number.isFinite(window.amount) && Number.isFinite(window.limit)) {
        return `${fmtQuotaAmount(window.amount, null)} / ${fmtQuotaAmount(window.limit, window.unit)}`
      }
      return '—'
    }

    function quotaWindowMeta(window, t) {
      const items = []
      if (Number.isFinite(window.remaining) && Number.isFinite(window.used)) {
        items.push(`${t('used')} ${fmtQuotaPct(window.used)}`)
      }
      if (Number.isFinite(window.amount) && Number.isFinite(window.limit)) {
        items.push(`${fmtQuotaAmount(window.amount, null)} / ${fmtQuotaAmount(window.limit, window.unit)}`)
      }
      if (typeof window.resetsAt === 'string' && window.resetsAt !== '') {
        items.push(`${t('resetsAt')} ${fmtQuotaTime(window.resetsAt)}`)
      }
      return items
    }

    function quotaCardSummary(card, t) {
      if (card === null || typeof card !== 'object') return null
      const name = card.name || card.provider || t('quotaTitle')
      const windows = Array.isArray(card.windows) ? card.windows : []
      if (windows.length > 0) {
        const withRemaining = windows.filter((window) => Number.isFinite(window.remaining))
        const chosen = withRemaining.length > 0
          ? withRemaining.reduce((best, window) => (window.remaining < best.remaining ? window : best))
          : windows[0]
        const label = [name, chosen.name].filter((part) => part !== '' && part !== null && part !== undefined).join(' · ')
        const meta = quotaWindowMeta(chosen, t)
        return {
          label,
          value: quotaWindowValue(chosen, t),
          detail: meta.join(' · '),
          tone: Number.isFinite(chosen.remaining) && chosen.remaining <= 10 ? 'bad' : undefined,
        }
      }
      if (typeof card.balance === 'string' && card.balance !== '') {
        return { label: name, value: card.balance, detail: '', tone: undefined }
      }
      if (card.error) {
        return { label: name, value: t('quotaUnavailable'), detail: '', tone: 'bad' }
      }
      return null
    }

    function codeText(t, code) {
      const key = CODE_KEYS[code]
      return key === undefined ? '' : t(key)
    }

    function isSetupCode(code) {
      return SETUP_CODES.includes(code)
    }

    function errorText(t, code, message) {
      const label = codeText(t, code)
      const raw = typeof message === 'string' ? message.trim() : ''
      if (label === '') return raw
      return raw === '' ? label : `${label} · ${raw}`
    }

    /* ------------------------------------------------------------------ 取数 */

    function readToken() {
      if (typeof window === 'undefined') return ''
      const value = window[TOKEN_GLOBAL]
      return typeof value === 'string' ? value : ''
    }

    const SSE_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]

    /**
     * 解析一个 SSE 事件块（空行之前的部分）。
     * 只认规范里的 event / data / id / retry；`:` 开头是注释（心跳），跳过。
     */
    function parseSseBlock(block) {
      let event = 'message'
      let data = null
      let id = null
      let retry = null
      for (const raw of String(block).split('\n')) {
        if (raw === '' || raw.charAt(0) === ':') continue
        const at = raw.indexOf(':')
        const field = at === -1 ? raw : raw.slice(0, at)
        let value = at === -1 ? '' : raw.slice(at + 1)
        if (value.charAt(0) === ' ') value = value.slice(1)
        if (field === 'event') event = value
        else if (field === 'data') data = data === null ? value : `${data}\n${value}`
        else if (field === 'id') id = value
        else if (field === 'retry') {
          const parsed = Number(value)
          if (Number.isFinite(parsed) && parsed >= 0) retry = parsed
        }
      }
      if (data === null) return null
      return { event, data, id, retry }
    }

    /** 增量解析：喂 chunk 吐完整事件，兼容 \r\n 和跨包截断。 */
    function createSseParser() {
      let buffer = ''
      return {
        push(chunk) {
          buffer += String(chunk).replace(/\r\n?/g, '\n')
          const events = []
          for (;;) {
            const at = buffer.indexOf('\n\n')
            if (at === -1) break
            const block = buffer.slice(0, at)
            buffer = buffer.slice(at + 2)
            const event = parseSseBlock(block)
            if (event !== null) events.push(event)
          }
          return events
        },
      }
    }

    const INITIAL = {
      status: 'loading',
      data: null,
      failure: null,
      link: 'connecting',
    }

    /** 快照 → 视图状态。失败载荷不带旧数据，所以这里直接清空 data。 */
    function reducePayload(state, payload) {
      if (payload !== null && typeof payload === 'object' && payload.ok === true) {
        return { ...state, status: 'ready', data: payload, failure: null }
      }
      // 路由级 403 只带 error:'forbidden'：这是进程令牌对不上，不是网关报错
      const forbidden = payload !== null && typeof payload === 'object'
        && payload.code === undefined && payload.error === 'forbidden'
      const failure = payload !== null && typeof payload === 'object'
        ? (forbidden ? { ...payload, code: 'token_mismatch' } : payload)
        : { code: 'network', error: '供应商未返回数据', needsSetup: false }
      return { ...state, status: 'error', data: null, failure }
    }

    function useSummary() {
      const [state, setState] = useState(INITIAL)
      const alive = useRef(true)

      const apply = useCallback((payload) => {
        if (!alive.current) return
        setState((previous) => reducePayload(previous, payload))
      }, [])

      const setLink = useCallback((link) => {
        if (!alive.current) return
        setState((previous) => (previous.link === link ? previous : { ...previous, link }))
      }, [])

      /** 用户点刷新：force=1 绕过宿主缓存；结果同时推给其他标签页。 */
      const refresh = useCallback(() => {
        const token = readToken()
        if (token === '') {
          setState({
            status: 'error',
            data: null,
            failure: { code: 'missing_credentials', error: '', needsSetup: true, plugin: true },
            link: 'off',
          })
          return Promise.resolve(null)
        }
        setState((previous) => ({ ...previous, status: previous.data === null ? 'loading' : 'refreshing' }))
        return fetch(`${API}?force=1`, { headers: { [TOKEN_HEADER]: token }, cache: 'no-store' })
          .then((response) => {
            if (response.status === 403) {
              if (alive.current) {
                setState((previous) => reducePayload(previous, {
                  ok: false,
                  code: 'token_mismatch',
                  error: '页面令牌与宿主进程不一致',
                  needsSetup: false,
                }))
              }
              return null
            }
            return response.json()
          })
          .then((payload) => {
            apply(payload)
            return payload
          })
          .catch((error) => {
            if (!alive.current) return null
            setState((previous) => reducePayload(previous, {
              ok: false,
              code: 'network',
              error: String(error && error.message ? error.message : error),
              needsSetup: false,
            }))
            return null
          })
      }, [apply])

      useEffect(() => {
        alive.current = true
        let stopped = false
        let controller = null
        let reconnectTimer = null
        let attempt = 0
        let generation = 0

        async function connect() {
          if (stopped) return
          const mine = ++generation
          const token = readToken()
          if (token === '') {
            setState({
              status: 'error',
              data: null,
              failure: { code: 'missing_credentials', error: '', needsSetup: true, plugin: true },
              link: 'off',
            })
            return
          }
          controller = new AbortController()
          try {
            const response = await fetch(STREAM, {
              headers: { [TOKEN_HEADER]: token, accept: 'text/event-stream' },
              cache: 'no-store',
              credentials: 'same-origin',
              signal: controller.signal,
            })
            if (response.status === 403) {
              if (alive.current) {
                setState((previous) => reducePayload(previous, {
                  ok: false,
                  code: 'token_mismatch',
                  error: '页面令牌与宿主进程不一致',
                  needsSetup: false,
                }))
                setLink('off')
              }
              return
            }
            if (!response.ok) throw new Error(`SSE HTTP ${response.status}`)
            if (response.body === null || typeof response.body.getReader !== 'function') throw new Error('SSE 不可用')
            attempt = 0
            setLink('live')
            const reader = response.body.getReader()
            const decoder = new TextDecoder()
            const parser = createSseParser()
            for (;;) {
              const { value, done } = await reader.read()
              if (done || stopped || mine !== generation) break
              for (const event of parser.push(decoder.decode(value, { stream: true }))) {
                if (event.event !== 'summary') continue
                try {
                  apply(JSON.parse(event.data))
                } catch {
                  // 单帧坏 JSON 不掐断长连接，等下一帧覆盖
                }
              }
            }
            throw new Error('SSE closed')
          } catch (error) {
            if (stopped || mine !== generation) return
            if (error !== null && typeof error === 'object' && error.name === 'AbortError') return
            if (alive.current) {
              setState((previous) => (previous.data === null && previous.failure === null
                ? reducePayload(previous, {
                    ok: false,
                    code: 'network',
                    error: error instanceof Error && error.message !== '' ? error.message : String(error),
                    needsSetup: false,
                  })
                : previous))
            }
            setLink(attempt === 0 ? 'connecting' : 'retrying')
            const delay = SSE_BACKOFF_MS[Math.min(attempt, SSE_BACKOFF_MS.length - 1)]
            attempt += 1
            reconnectTimer = window.setTimeout(() => {
              reconnectTimer = null
              connect()
            }, delay)
          }
        }

        const onVisible = () => {
          if (typeof document === 'undefined') return
          if (document.hidden) {
            generation += 1
            controller?.abort()
            controller = null
            if (reconnectTimer !== null) {
              window.clearTimeout(reconnectTimer)
              reconnectTimer = null
            }
            setLink('connecting')
            return
          }
          if (controller === null && reconnectTimer === null) connect()
        }

        connect()
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
        return () => {
          stopped = true
          generation += 1
          controller?.abort()
          if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
        }
      }, [apply, setLink])

      return { ...state, refresh, apply }
    }

    /** 供应商清单：只用于切换控件与失效视图里的状态行。 */
    function useProviders(open) {
      const [state, setState] = useState({ status: 'idle', list: [] })
      const alive = useRef(true)

      const load = useCallback(() => {
        const token = readToken()
        if (token === '') return Promise.resolve()
        setState((previous) => ({ ...previous, status: 'loading' }))
        return fetch(SOURCE, { headers: { [TOKEN_HEADER]: token }, cache: 'no-store' })
          .then((response) => response.json())
          .then((payload) => {
            if (!alive.current) return
            const list = payload !== null && Array.isArray(payload.providers) ? payload.providers : []
            setState({ status: 'ready', list })
          })
          .catch(() => {
            if (!alive.current) return
            setState({ status: 'error', list: [] })
          })
      }, [])

      useEffect(() => {
        alive.current = true
        if (open) load()
        return () => {
          alive.current = false
        }
      }, [open, load])

      return { ...state, load }
    }

    /** 切换：POST /source，返回的快照直接顶上来（SSE 之后还会推同一份）。 */
    function useSwitchProvider(onSnapshot) {
      const [pending, setPending] = useState(null)
      const [error, setError] = useState(null)

      const switchTo = useCallback((target) => {
        const token = readToken()
        if (token === '') return Promise.resolve(null)
        const provider = typeof target === 'string' ? target : (target !== null && typeof target === 'object' ? target.id : '')
        if (provider === '') return Promise.resolve(null)
        setPending(provider)
        setError(null)
        const body = { provider }
        return fetch(SOURCE, {
          method: 'POST',
          headers: { [TOKEN_HEADER]: token, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
          .then(async (response) => {
            const payload = await response.json().catch(() => null)
            if (!response.ok) {
              throw new Error(payload !== null && typeof payload.error === 'string' ? payload.error : `HTTP ${response.status}`)
            }
            if (payload !== null && payload.snapshot !== undefined) onSnapshot(payload.snapshot)
            return payload
          })
          .catch((failure) => {
            setError(String(failure && failure.message ? failure.message : failure))
            return null
          })
          .finally(() => setPending(null))
      }, [onSnapshot])

      return { pending, error, switchTo }
    }

    /* ------------------------------------------------------------------ 分节 */

    function QuotaRing(props) {
      const ratio = Number(props.ratio)
      const size = 44
      const stroke = 3.5
      const radius = (size - stroke) / 2
      const circumference = 2 * Math.PI * radius
      const clamped = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0
      return h('svg', { className: 'ubd-ring', width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' },
        h('circle', { className: 'ubd-ring-track', cx: size / 2, cy: size / 2, r: radius, fill: 'none', 'stroke-width': stroke }),
        h('circle', {
          className: 'ubd-ring-fill',
          cx: size / 2,
          cy: size / 2,
          r: radius,
          fill: 'none',
          'stroke-width': stroke,
          'stroke-linecap': 'round',
          'stroke-dasharray': `${circumference * clamped} ${circumference}`,
          transform: `rotate(-90 ${size / 2} ${size / 2})`,
        }),
        h('text', {
          className: 'ubd-ring-text',
          x: size / 2,
          y: size / 2 + 3,
          'text-anchor': 'middle',
        }, Number.isFinite(ratio) ? `${Math.round(clamped * 100)}%` : '—'))
    }

    function SectionMetric(props) {
      return h('div', { className: 'ub-stat', title: props.title },
        h('span', { className: 'ub-stat-label' }, props.label),
        h('span', { className: 'ub-stat-value' }, props.value),
        props.hint === undefined || props.hint === '' ? null : h('span', { className: 'ub-stat-hint' }, props.hint))
    }

    function SectionDetail(props) {
      const t = props.t
      return h('button', {
        className: 'ub-detail',
        type: 'button',
        'aria-haspopup': 'dialog',
        'aria-expanded': props.expanded ? 'true' : 'false',
        'aria-label': t('open'),
        title: t('open'),
        onClick: props.onOpen,
      }, t('details'))
    }

    function SectionLoading(props) {
      return h('div', { className: 'ub-section' },
        h('div', { className: 'ub-summary' },
          h('div', { className: 'ub-summary-main' },
            h('span', { className: 'ub-summary-label' }, props.t('loading')),
            h('span', { className: 'ub-summary-value ub-summary-value-muted' }, '—')),
          h(SectionDetail, { t: props.t, expanded: props.expanded, onOpen: props.onOpen })))
    }

    /** 分节失败态：只保留坏在哪里，完整原因留在弹窗里。 */
    function SectionFailure(props) {
      const t = props.t
      const failure = props.failure ?? {}
      const plugin = failure.plugin === true
      const code = typeof failure.code === 'string' ? failure.code : 'network'
      const reload = plugin || code === 'token_mismatch'
      const missingMagpie = code === 'magpie_unavailable'
      const setup = missingMagpie && failure.setup !== null && typeof failure.setup === 'object' ? failure.setup : {}
      const name = failure.provider !== null && typeof failure.provider === 'object' ? failure.provider.name : ''
      const title = missingMagpie ? t('magpieMissingTitle') : t('failedTitle')
      const label = missingMagpie
        ? (setup.installed === true ? t('magpieNotRunning') : t('magpieNotInstalled'))
        : (reload ? (plugin ? t('codeMissingCredentials') : t('codeTokenMismatch')) : codeText(t, code))
      const detail = missingMagpie
        ? `${label} · ${t('magpieSetupShort')}`
        : (reload ? t('reloadPage') : (name === '' ? (label || t('codeNetwork')) : `${name} · ${label || t('codeNetwork')}`))
      return h('div', { className: 'ub-section' },
        h('div', { className: 'ub-summary' },
          h('div', { className: 'ub-summary-main' },
            h('span', { className: 'ub-summary-label' }, title),
            h('span', { className: 'ub-summary-meta' }, detail)),
          h(SectionDetail, { t, expanded: props.expanded, onOpen: props.onOpen })))
    }

    function SectionQuotas(props) {
      const t = props.t
      const quotas = props.quotas
      if (quotas === null || quotas === undefined) return null
      const rows = []
      if (quotas.ok === false) {
        rows.push(h('div', { className: 'ub-quota-row', key: 'quota-error' },
          h('span', { className: 'ub-quota-label' }, t('quotaUnavailable')),
          h('span', { className: 'ub-quota-value', 'data-tone': 'bad' }, '—')))
      } else {
        const cards = Array.isArray(quotas.cards) ? quotas.cards : []
        const summaries = []
        cards.forEach((card, index) => {
          const summary = quotaCardSummary(card, t)
          if (summary === null) return
          const windows = Array.isArray(card.windows) ? card.windows : []
          const usable = (typeof card.balance === 'string' && card.balance !== '') || windows.length > 0
          summaries.push({ card, index, summary, usable })
        })
        const visible = summaries.some((item) => item.usable)
          ? summaries.filter((item) => item.usable)
          : summaries
        for (const { index, summary } of visible) {
          rows.push(h('div', {
            className: 'ub-quota-row',
            key: index,
            title: summary.detail === '' ? summary.label : `${summary.label} · ${summary.detail}`,
          },
            h('span', { className: 'ub-quota-label' }, summary.label),
            h('span', { className: 'ub-quota-value', 'data-tone': summary.tone }, summary.value)))
        }
      }
      if (rows.length === 0) return null
      return h('div', { className: 'ub-quotas' },
        h('div', { className: 'ub-quotas-head' }, t('quotaTitle')),
        rows)
    }

    function SectionBody(props) {
      const t = props.t
      const expanded = props.expanded === true
      if (props.failure !== null) {
        return h(SectionFailure, { failure: props.failure, t, expanded, onOpen: props.onDetails })
      }
      if (props.data === null || typeof props.data !== 'object') {
        return h(SectionLoading, { t, expanded, onOpen: props.onDetails })
      }
      const data = props.data
      const unit = data.unit
      const caps = Array.isArray(data.caps) ? data.caps : []
      const hourly = caps.includes('hourly')
      const periods = Array.isArray(data.periods) ? data.periods : []
      const today = data.today ?? {}
      const win = data.window ?? {}
      const last7 = periods.find((item) => item.key === 'last7d')
      const last30 = periods.find((item) => item.key === 'last30d')
      const successRate = hourly
        ? (Number.isFinite(Number(win.errorRate)) ? 1 - Number(win.errorRate) : null)
        : (Number.isFinite(Number(today.errorRate)) ? 1 - Number(today.errorRate) : null)
      const speeds = Array.isArray(data.speeds) ? data.speeds : []
      // speeds 已按请求数降序：主模型的中位数才是面板默认要展示的“模型速度”。
      const primary = speeds[0] ?? null
      const primaryName = primary ? (primary.name || primary.model || '') : ''
      const speedMin = Number.isFinite(Number(data.speedMin)) && Number(data.speedMin) > 0 ? Number(data.speedMin) : 100
      const speedFilter = `${t('medianHint')} · ≥${speedMin} token`
      const speedTitle = primaryName === '' ? speedFilter : `${primaryName} · ${speedFilter}`
      const link = typeof props.link === 'string' ? props.link : 'live'
      const linkLabel = link === 'live'
        ? ''
        : (link === 'off' ? t('disconnected') : (link === 'retrying' ? t('reconnecting') : t('connecting')))
      const updatedText = linkLabel === ''
        ? `${t('updated')} ${fmtClockSeconds(data.generatedAt)}`
        : `${linkLabel} · ${t('lastUpdated')} ${fmtClockSeconds(data.generatedAt)}`
      const ttftMetric = primary !== null && primary !== undefined
        && primary.ttftMs !== null && primary.ttftMs !== undefined
        && Number.isFinite(Number(primary.ttftMs)) && Number(primary.ttftMs) > 0
        ? {
            label: t('ttftMedian'),
            value: fmtMs(primary.ttftMs),
            hint: Number.isFinite(Number(win.ttftMs)) && Number(win.ttftMs) > 0 ? `${t('todayAvg')} ${fmtMs(win.ttftMs)}` : undefined,
            title: speedTitle,
          }
        : { label: t('ttftAvg'), value: fmtMs(win.ttftMs) }
      const tpsMedian = primary !== null && primary !== undefined && Number.isFinite(Number(primary.tps)) && Number(primary.tps) > 0
      const tpsText = (() => {
        const value = fmtTps(tpsMedian ? primary.tps : win.tps)
        return value === '—' ? value : `${value} ${t('tokensPerSecond')}`
      })()
      const speedMetric = tpsMedian
        ? {
            label: t('outputSpeedMedian'),
            value: tpsText,
            hint: Number.isFinite(Number(win.tps)) ? `${t('todayAvg')} ${fmtTps(win.tps)} ${t('tokensPerSecond')}` : undefined,
            title: speedTitle,
          }
        : { label: t('outputSpeed'), value: tpsText }
      return h('div', { className: 'ub-section' },
        h('div', { className: 'ub-summary' },
          h('div', { className: 'ub-summary-main' },
            h('span', { className: 'ub-summary-label' }, t('today')),
            h('span', { className: 'ub-summary-value' }, fmtMoney(today.cost, unit)),
            h('span', {
              className: 'ub-summary-meta',
              'data-tone': successRate !== null && successRate < 0.98 ? 'bad' : (linkLabel === '' ? undefined : 'muted'),
            }, `${t('successRate')} ${successRate === null ? '—' : fmtPct(successRate)} · ${updatedText}`)),
          h(SectionDetail, { t, expanded, onOpen: props.onDetails })),
        h('div', { className: 'ub-stats' },
          primary === null
            ? null
            : h('div', { className: 'ub-speed-source' }, `${t('modelSpeed')} · ${primaryName}`),
          h(SectionMetric, ttftMetric),
          h(SectionMetric, speedMetric),
          h(SectionMetric, { label: t('tokensToday'), value: fmtTokens(today.tokens) }),
          h(SectionMetric, { label: t('requestsToday'), value: fmtCount(today.requests) }),
          h(SectionMetric, { label: t('day7'), value: fmtMoney(last7?.cost, unit) }),
          h(SectionMetric, { label: t('day30'), value: fmtMoney(last30?.cost, unit) })),
        h(SectionQuotas, { quotas: data.quotas, t }))
    }

    /* ------------------------------------------------------------------ 弹窗区块 */

    function Panel(props) {
      return h('section', {
        className: `ubd-panel${typeof props.className === 'string' && props.className !== '' ? ` ${props.className}` : ''}`,
      }, props.children)
    }

    function PanelHead(props) {
      return h('div', { className: 'ubd-panel-head' },
        h('span', { className: 'ubd-panel-title' }, props.title),
        props.meta === undefined || props.meta === '' ? null : h('span', { className: 'ubd-panel-meta' }, props.meta))
    }

    /** 近 24 小时：柱高按金额，悬停给金额 / 请求数。 */
    function HourBars(props) {
      const hours = Array.isArray(props.hours) ? props.hours : []
      const unit = props.unit
      if (hours.length === 0) return h('div', { className: 'ubd-empty' }, props.t('empty'))
      let max = 0
      let total = 0
      let requests = 0
      for (const item of hours) {
        const cost = Number(item.cost) || 0
        max = Math.max(max, cost)
        total += cost
        requests += Number(item.requests) || 0
      }
      return h(React.Fragment, null,
        h(PanelHead, {
          title: props.t('hour24'),
          meta: `${fmtMoney(total, unit)} · ${fmtCount(requests)} ${props.t('requests')}`,
        }),
        h('div', { className: 'ubd-bars' }, hours.map((item, index) => {
          const value = Number(item.cost) || 0
          const height = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100)) : 0
          return h('div', {
            className: 'ubd-bar',
            key: item.at ?? index,
            'data-now': index === hours.length - 1 ? 'true' : undefined,
          },
            h('div', { className: 'ubd-bar-fill', style: { height: `${height}%` } }),
            h('span', { className: 'ubd-bar-tip' },
              `${item.label}:00 · ${fmtMoney(value, unit)} · ${fmtCount(item.requests)} ${props.t('requests')}`))
        })),
        h('div', { className: 'ubd-axis' },
          h('span', null, hours[0] ? `${hours[0].label}:00` : ''),
          h('span', null, hours[12] ? `${hours[12].label}:00` : ''),
          h('span', null, hours[hours.length - 1] ? `${hours[hours.length - 1].label}:00` : '')))
    }

    /** 7 天柱状（hero 内的紧凑版）。 */
    function WeekSpark(props) {
      const days = Array.isArray(props.days) ? props.days : []
      const unit = props.unit
      if (days.length === 0) return null
      let peak = 0
      let total = 0
      for (const day of days) {
        peak = Math.max(peak, Number(day.cost) || 0)
        total += Number(day.cost) || 0
      }
      return h('div', { className: 'ubd-spark' },
        h('div', { className: 'ubd-spark-head' },
          h('span', { className: 'ubd-spark-title' }, props.t('day7')),
          h('span', { className: 'ubd-spark-total' }, fmtMoney(total, unit))),
        h('div', { className: 'ubd-spark-bars' }, days.map((day, index) => h('div', {
          className: 'ubd-spark-col',
          key: day.date ?? index,
          title: `${day.label} · ${fmtMoney(day.cost, unit)}`,
        }, h('div', {
          className: 'ubd-spark-bar',
          style: { height: `${Math.max(3, Math.round(((Number(day.cost) || 0) / (peak || 1)) * 100))}%` },
        })))),
        h('div', { className: 'ubd-spark-axis' },
          h('span', null, days[0]?.label ?? ''),
          h('span', null, days[Math.floor(days.length / 2)]?.label ?? ''),
          h('span', null, days[days.length - 1]?.label ?? '')))
    }

    /** 7×24 热力：颜色只跟金额比，图例复用同一套 level。 */
    function Heatmap(props) {
      const heat = Array.isArray(props.heat) ? props.heat : []
      const unit = props.unit
      if (heat.length === 0) return null
      let max = 0
      for (const day of heat) for (const cell of day.cells) max = Math.max(max, Number(cell.cost) || 0)
      const level = (value) => {
        if (!(value > 0)) return 0
        const ratio = value / (max || 1)
        if (ratio > 0.7) return 4
        if (ratio > 0.4) return 3
        if (ratio > 0.15) return 2
        return 1
      }
      return h(React.Fragment, null,
        h(PanelHead, { title: props.t('heat'), meta: props.t('week') }),
        h('div', { className: 'ubd-heat' }, heat.map((day) =>
          h('div', { className: 'ubd-heat-row', key: day.date },
            h('span', { className: 'ubd-heat-day' }, day.label),
            day.cells.map((cell) => h('span', {
              key: `${day.date}-${cell.hour}`,
              className: 'ubd-heat-cell',
              'data-level': String(level(Number(cell.cost) || 0)),
              title: `${day.date} ${String(cell.hour).padStart(2, '0')}:00 · ${fmtMoney(cell.cost, unit)} · ${fmtCount(cell.requests)}`,
            }))))),
        h('div', { className: 'ubd-heat-legend' },
          h('span', null, '0'),
          h('i', { 'data-level': '1' }), h('i', { 'data-level': '2' }),
          h('i', { 'data-level': '3' }), h('i', { 'data-level': '4' }),
          h('span', null, fmtMoney(max, unit))))
    }

    function Models(props) {
      const models = Array.isArray(props.models) ? props.models : []
      const unit = props.unit
      if (models.length === 0) return null
      let total = 0
      for (const item of models) total += Number(item.cost) || 0
      return h(React.Fragment, null,
        h(PanelHead, { title: props.t('models'), meta: `${props.meta ?? props.t('week')} · ${fmtMoney(total, unit)}` }),
        h('div', { className: 'ubd-models' }, models.slice(0, 8).map((item, index) =>
          h('div', {
            className: 'ubd-model',
            key: `${item.model || 'unknown'}-${index}`,
            title: `${item.model || '—'} · ${fmtCount(item.requests)} ${props.t('requests')} · ${fmtMoney(item.cost, unit)}`,
          },
            h('span', { className: 'ubd-model-name' }, item.model || '—'),
            h('span', { className: 'ubd-model-req' }, `${fmtCount(item.requests)} ${props.t('requests')}`),
            h('span', { className: 'ubd-model-cost' }, fmtMoney(item.cost, unit))))))
    }

    /** 模型速度：直接展示 Magpie 的 speeds（成功回复中位，排除失败/取消/短回复）。 */
    function ModelSpeeds(props) {
      const speeds = Array.isArray(props.speeds) ? props.speeds : []
      if (speeds.length === 0) return null
      const min = Number.isFinite(Number(props.speedMin)) && Number(props.speedMin) > 0 ? Number(props.speedMin) : 100
      return h(React.Fragment, null,
        h(PanelHead, { title: props.t('modelSpeed'), meta: `${props.t('medianHint')} · ≥${min} token` }),
        h('div', { className: 'ubd-speeds' },
          h('div', { className: 'ubd-speed ubd-speed-head' },
            h('span', { className: 'ubd-speed-name' }, props.t('modelLabel')),
            h('span', null, props.t('speed')),
            h('span', null, props.t('ttft')),
            h('span', null, props.t('duration')),
            h('span', null, props.t('requests'))),
          speeds.slice(0, 8).map((row, index) => h('div', {
            className: 'ubd-speed',
            key: `${row.model || row.name || 'model'}-${row.provider || ''}-${index}`,
            title: row.providerName !== '' ? `${row.name || row.model} · ${row.providerName}` : (row.name || row.model || undefined),
          },
            h('span', { className: 'ubd-speed-name' }, row.name || row.model || '—'),
            h('span', null, Number.isFinite(Number(row.tps)) && Number(row.tps) > 0 ? `${fmtTps(row.tps)} t/s` : '—'),
            h('span', null, fmtMs(row.ttftMs)),
            h('span', null, fmtMs(row.totalMs)),
            h('span', null, fmtCount(row.requests))))))
    }

    function Recent(props) {
      const list = Array.isArray(props.recent) ? props.recent : []
      const unit = props.unit
      if (list.length === 0) return null
      return h(React.Fragment, null,
        h(PanelHead, { title: props.t('recent'), meta: fmtTokens(props.tokens) }),
        h('div', { className: 'ubd-recent' }, list.slice(0, 8).map((row, index) =>
          h('div', {
            className: 'ubd-req',
            key: row.id ?? `${row.t}-${index}`,
            'data-error': row.ok === false ? 'true' : undefined,
            title: `${row.model || '—'} · ${fmtMoney(row.cost, unit)} · ${fmtMs(row.totalMs)} · ${props.t('ttft')} ${fmtMs(row.ttftMs)}`,
          },
            h('span', { className: 'ubd-req-time' }, row.timeLabel || ''),
            h('span', { className: 'ubd-req-model' }, `${row.model || '—'}${row.stream ? ' ⚡' : ''}`),
            h('span', { className: 'ubd-req-meta' },
              row.ok === false
                ? props.t('errorRate')
                : (row.tps === null || row.tps === undefined ? fmtMs(row.totalMs) : `${fmtTps(row.tps)} t/s`)),
            h('span', { className: 'ubd-req-cost' }, fmtMoney(row.cost, unit))))))
    }

    /** 周期对比：只有「今日 / 7 天 / 30 天」汇总的供应商用这个区块。 */
    function PeriodRows(props) {
      const periods = Array.isArray(props.periods) ? props.periods : []
      const unit = props.unit
      if (periods.length === 0) return null
      let max = 0
      for (const item of periods) max = Math.max(max, Number(item.cost) || 0)
      const widest = periods[periods.length - 1]
      return h(React.Fragment, null,
        h(PanelHead, {
          title: props.t('periods'),
          meta: widest?.to ?? '',
        }),
        h('div', { className: 'ubd-periods' }, periods.map((item) => h('div', {
          className: 'ubd-period',
          key: item.key,
          'data-now': item.key === 'today' ? 'true' : undefined,
        },
          h('span', { className: 'ubd-period-label' }, item.label),
          h('span', { className: 'ubd-period-bar' },
            h('span', {
              className: 'ubd-period-fill',
              style: { width: `${max > 0 ? Math.max(2, Math.round(((Number(item.cost) || 0) / max) * 100)) : 0}%` },
            })),
          h('span', { className: 'ubd-period-value' }, fmtMoney(item.cost, unit))))),
        h('div', { className: 'ubd-period-meta' },
          h('span', null, `${props.t('requestsTotal')} ${fmtCount(widest?.requests)}`),
          h('span', null, `${fmtTokens(widest?.tokens)} tok`),
          h('span', null, `${props.t('errorRate')} ${fmtPct(widest?.errorRate, 1)}`)))
    }

    function Health(props) {
      return h('span', { className: 'ubd-health-item', title: props.title },
        h('span', { className: 'ubd-health-label' }, props.label),
        h('span', { className: 'ubd-health-value', 'data-tone': props.tone }, props.value))
    }

    function QuotaWindowRow(props) {
      const t = props.t
      const window = props.window
      const fill = quotaWindowFill(window)
      const meta = quotaWindowMeta(window, t)
      return h('div', { className: 'ubd-quota-window' },
        h('div', { className: 'ubd-quota-window-head' },
          h('span', { className: 'ubd-quota-window-name' }, window.name || t('quotaTitle')),
          h('span', { className: 'ubd-quota-window-value' }, quotaWindowValue(window, t))),
        fill === null ? null : h('div', { className: 'ubd-quota-bar' },
          h('span', {
            className: 'ubd-quota-fill',
            'data-tone': fill <= 10 ? 'bad' : undefined,
            style: { width: `${fill}%` },
          })),
        meta.length === 0 ? null : h('div', { className: 'ubd-quota-window-meta' },
          meta.map((text, index) => h('span', { key: index }, text))))
    }

    function QuotaCard(props) {
      const t = props.t
      const card = props.card
      const windows = Array.isArray(card.windows) ? card.windows : []
      return h('section', { className: 'ubd-quota-card' },
        h('div', { className: 'ubd-quota-head' },
          h('span', { className: 'ubd-quota-name', title: card.name || card.provider || '' }, card.name || card.provider || '—'),
          card.plan ? h('span', { className: 'ubd-quota-plan' }, card.plan) : null),
        card.user ? h('div', { className: 'ubd-quota-user', title: card.user }, card.user) : null,
        card.balance ? h('div', { className: 'ubd-quota-balance' }, card.balance) : null,
        windows.map((window, index) => h(QuotaWindowRow, { key: `${window.name || 'window'}-${index}`, window, t })),
        card.error ? h('div', { className: 'ubd-quota-error' }, card.error) : null,
        card.readAt ? h('div', { className: 'ubd-quota-updated' }, `${t('updated')} ${fmtQuotaTime(card.readAt)}`) : null)
    }

    function QuotaPanel(props) {
      const t = props.t
      const quotas = props.quotas
      if (quotas === null || quotas === undefined) return null
      const cards = Array.isArray(quotas.cards) ? quotas.cards : []
      const readTimes = cards
        .map((card) => Date.parse(typeof card.readAt === 'string' ? card.readAt : ''))
        .filter((time) => Number.isFinite(time))
      const updated = readTimes.length > 0 ? Math.max(...readTimes) : null
      return h('div', { className: 'ubd-quotas-section' },
        h(PanelHead, {
          title: t('quotaTitle'),
          meta: updated === null ? '' : `${t('updated')} ${fmtQuotaTime(updated)}`,
        }),
        quotas.ok === false
          ? h('div', { className: 'ubd-quota-error' },
              quotas.error ? `${t('quotaUnavailable')} · ${quotas.error}` : t('quotaUnavailable'))
          : cards.length === 0
            ? h('div', { className: 'ubd-quota-empty' }, t('quotaEmpty'))
            : h('div', { className: 'ubd-quotas' },
                cards.map((card, index) => h(QuotaCard, {
                  key: `${card.provider || 'provider'}-${card.pin || index}`,
                  card,
                  t,
                }))))
    }

    /* ------------------------------------------------------------------ 供应商切换 */

    /** 分段切换器：选中态由快照/失败载荷决定，点击直接切。 */
    function ProviderSwitch(props) {
      const list = Array.isArray(props.providers) ? props.providers : []
      const selected = props.selected
      if (list.length < 2) {
        return list.length === 1
          ? h('span', { className: 'ubd-switch' }, h('button', {
              className: 'ubd-switch-btn',
              type: 'button',
              'aria-pressed': 'true',
              disabled: true,
            }, list[0].name))
          : null
      }
      return h('div', { className: 'ubd-switch', role: 'group', 'aria-label': props.t('provider') },
        list.map((provider) => {
          const active = provider.id === selected
          const busy = props.pending === provider.id
          return h('button', {
            key: provider.id,
            type: 'button',
            className: 'ubd-switch-btn',
            'aria-pressed': active ? 'true' : 'false',
            // 选中项保持可点（点击是空操作），只有切换过程中整组禁用：
            // 用 disabled 表达「当前」会把它降到 .55 透明，反而比未选中的暗。
            disabled: props.pending !== null,
            title: `${provider.name} · ${provider.baseUrl}`,
            onClick: () => {
              if (active || props.pending !== null) return
              props.onSwitch(provider)
            },
          }, busy ? props.t('switching') : provider.name)
        }))
    }

    /* ------------------------------------------------------------------ 失效视图 */

    /** 首次取数尚未返回：弹窗不能把「还没有数据」误画成失败。 */
    function LoadingView(props) {
      return h('div', { className: 'ubd-fail' },
        h('div', { className: 'ubd-fail-inner' },
          h('div', { className: 'ubd-fail-title' }, props.t('loading'))))
    }

    /**
     * 失效视图：居中一屏说清「哪里坏了 / 现在能做什么」。
     * 令牌失配与缺凭据都给出直接动作（刷新页面 / 补令牌 / 切换），不需要用户自己猜。
     */
    function FailureView(props) {
      const t = props.t
      const failure = props.failure ?? {}
      const plugin = failure.plugin === true
      const code = typeof failure.code === 'string' ? failure.code : 'network'
      const reload = plugin || code === 'token_mismatch'
      const needsSetup = isSetupCode(code) && !plugin && !reload
      const missingMagpie = code === 'magpie_unavailable'
      const setupInfo = missingMagpie && failure.setup !== null && typeof failure.setup === 'object' ? failure.setup : null
      const [copied, setCopied] = useState('')

      const copyText = (text, key) => {
        if (text === '' || typeof navigator === 'undefined' || navigator.clipboard === undefined) return
        navigator.clipboard.writeText(text).then(() => setCopied(key)).catch(() => {})
      }
      const copyError = () => copyText(typeof failure.error === 'string' ? failure.error : '', 'error')

      const title = missingMagpie
        ? t('magpieMissingTitle')
        : (reload ? (plugin ? t('tokenMissing') : t('codeTokenMismatch')) : t('failedTitle'))
      const body = reload
        ? ''
        : (typeof failure.error === 'string' ? failure.error.trim() : '')
      const hint = missingMagpie
        ? t('magpieSetupHint')
        : (reload ? t('reloadHint') : (needsSetup ? t('failedHintSetup') : t('failedHintRetry')))
      const baseUrl = typeof setupInfo?.baseUrl === 'string' && setupInfo.baseUrl !== '' ? setupInfo.baseUrl : 'http://127.0.0.1:3425'
      const keyRef = typeof setupInfo?.keyRef === 'string' && setupInfo.keyRef !== '' ? setupInfo.keyRef : 'MAGPIE_GATEWAY_KEY'
      const installCommand = typeof setupInfo?.installCommand === 'string' && setupInfo.installCommand !== ''
        ? setupInfo.installCommand
        : 'curl -fsSL https://usemagpie.ai/install.sh | sh'
      const startCommand = typeof setupInfo?.startCommand === 'string' && setupInfo.startCommand !== '' ? setupInfo.startCommand : 'magpie serve'
      const docsUrl = typeof setupInfo?.docsUrl === 'string' && setupInfo.docsUrl !== '' ? setupInfo.docsUrl : 'https://usemagpie.ai/docs/start'
      const installed = setupInfo !== null && setupInfo.installed === true
      const configText = `providers:\n  - id: magpie\n    kind: magpie\n    baseUrl: ${baseUrl}\n    keyRef: ${keyRef}`
      const commandBlock = (text, key) => h('div', { className: 'ubd-setup-code-row' },
        h('code', { className: 'ubd-setup-code' }, text),
        h('button', {
          className: 'ubd-copy',
          type: 'button',
          'aria-label': t('copy'),
          title: t('copy'),
          onClick: () => copyText(text, key),
        }, copied === key ? t('copied') : t('copy')))
      const retryLabel = missingMagpie ? (installed ? t('recheck') : t('retryAfterSetup')) : t('retry')
      const retryPrimary = reload ? 'false' : (missingMagpie ? 'false' : 'true')
      const setupBlock = setupInfo === null
        ? null
        : h('div', { className: 'ubd-setup' },
            h('div', { className: 'ubd-setup-head' },
              h('div', { className: 'ubd-setup-title' }, t('magpieSetupTitle')),
              h('a', {
                className: 'ubd-setup-link',
                href: docsUrl,
                target: '_blank',
                rel: 'noreferrer noopener',
              }, t('setupDocs'))),
            h('ol', { className: 'ubd-setup-steps' },
              installed
                ? null
                : h('li', { className: 'ubd-setup-step' },
                    h('span', null, t('setupInstall')),
                    commandBlock(installCommand, 'install')),
              h('li', { className: 'ubd-setup-step' },
                h('span', null, t('setupStart')),
                commandBlock(startCommand, 'start')),
              h('li', { className: 'ubd-setup-step' },
                h('span', null, t('setupGateway')),
                h('span', { className: 'ubd-setup-value' }, h('code', null, baseUrl))),
              h('li', { className: 'ubd-setup-step' },
                h('span', null, `${t('setupKey')}（${t('setupKeyHint')}）`),
                h('span', { className: 'ubd-setup-value' }, h('code', null, keyRef)))),
            h('div', { className: 'ubd-setup-step' }, t('setupConfig')),
            h('pre', { className: 'ubd-setup-config' }, configText),
            h('div', { className: 'ubd-setup-foot' },
              h('button', {
                className: 'ubd-action',
                type: 'button',
                onClick: () => copyText(configText, 'config'),
              }, copied === 'config' ? t('copied') : t('copyConfig'))))

      return h('div', { className: 'ubd-fail' },
        h('div', { className: 'ubd-fail-inner' },
          h('span', { className: 'ubd-fail-icon' }, h(IconAlert)),
          h('div', { className: 'ubd-fail-title' }, title),
          reload || plugin ? null : h('span', { className: 'ubd-pill', 'data-ok': 'false' },
            missingMagpie
              ? (installed ? t('magpieNotRunning') : t('magpieNotInstalled'))
              : (codeText(t, code) || code)),
          body === '' ? null : h('div', { className: 'ubd-fail-msg' }, body),
          h('div', { className: 'ubd-fail-hint' }, hint),
          setupBlock,

          h('div', { className: 'ubd-fail-actions' },
            h('button', {
              className: 'ubd-action',
              type: 'button',
              'data-primary': retryPrimary,
              disabled: props.pending !== null,
              onClick: () => props.onRetry(),
            }, retryLabel),
            reload
              ? h('button', {
                  className: 'ubd-action',
                  type: 'button',
                  'data-primary': 'true',
                  onClick: () => {
                    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') window.location.reload()
                  },
                }, t('reloadPage'))
              : null,
            body === '' ? null : h('button', {
              className: 'ubd-action',
              type: 'button',
              onClick: copyError,
            }, copied === 'error' ? t('copied') : t('copyError'))),

          props.switchError === null || props.switchError === undefined
            ? null
            : h('div', { className: 'ubd-fail-hint' }, props.switchError),

          props.providers.length === 0
            ? null
            : h('div', { className: 'ubd-fail-details' },
                h('div', { className: 'ubd-fail-details-title' }, t('detailsTitle')),
                props.providers.map((provider) => h('div', {
                  className: 'ubd-prov',
                  key: provider.id,
                  'data-selected': provider.selected === true ? 'true' : undefined,
                },
                  h('span', { className: 'ubd-prov-name' }, provider.name),
                  provider.selected === true
                    ? h('span', { className: 'ubd-prov-current' }, t('current'))
                    : h('span', null),
                  h('span', { className: 'ubd-prov-host' }, provider.baseUrl.replace(/^https?:\/\//, '')),
                  h('span', { className: 'ubd-prov-pills' },
                    h('span', { className: 'ubd-pill', 'data-ok': String(provider.credentials.key === 'configured') },
                      `${t('keyStatus')} ${provider.credentials.key === 'configured' ? t('configured') : t('missing')}`)))))))
    }

    /* ------------------------------------------------------------------ 弹窗内容 */

    function DialogContent(props) {
      const t = props.t
      const data = props.data
      const unit = data?.unit ?? 'CNY'
      const caps = Array.isArray(data?.caps) ? data.caps : []
      const hourly = caps.includes('hourly')
      const daily = caps.includes('daily')
      const heatmap = caps.includes('heatmap')
      const models = caps.includes('models')
      const recent = caps.includes('recent')
      const throughput = caps.includes('throughput')
      const periods = caps.includes('periods')

      const today = data?.today ?? {}
      const win = data?.window ?? {}
      const account = data?.account ?? {}
      const remaining = Number(account.remaining)
      const total = Number(account.total)
      const ratio = Number.isFinite(remaining) && Number.isFinite(total) && total > 0 ? remaining / total : null
      const hasBalance = Number.isFinite(remaining) && Number.isFinite(total) && total > 0
      const successRate = hourly
        ? (Number.isFinite(Number(win.errorRate)) ? 1 - Number(win.errorRate) : null)
        : (Number.isFinite(Number(today.errorRate)) ? 1 - Number(today.errorRate) : null)
      const speeds = Array.isArray(data?.speeds) ? data.speeds : []
      const primary = speeds[0] ?? null
      const speedMin = Number.isFinite(Number(data?.speedMin)) && Number(data.speedMin) > 0 ? Number(data.speedMin) : 100

      const healthItems = throughput
        ? [
            { label: t('errorRate'), value: fmtPct(win.errorRate, 2), tone: Number(win.errors) > 0 ? 'bad' : undefined },
            primary !== null && primary.ttftMs !== null && primary.ttftMs !== undefined && Number(primary.ttftMs) > 0
              ? { label: t('ttftMedian'), value: fmtMs(primary.ttftMs), title: `${primary.name || primary.model} · ${t('medianHint')}` }
              : { label: t('ttft'), value: fmtMs(win.ttftMs) },
            { label: t('ttftAvgToday'), value: fmtMs(win.ttftMs) },
            primary !== null && primary.tps !== null && primary.tps !== undefined && Number(primary.tps) > 0
              ? { label: t('outputSpeedMedian'), value: `${fmtTps(primary.tps)} t/s`, title: `${primary.name || primary.model} · ${t('medianHint')}` }
              : { label: t('outputSpeed'), value: `${fmtTps(win.tps)} t/s` },
            { label: t('outputSpeedAvg'), value: `${fmtTps(win.tps)} t/s` },
            { label: t('requestsTotal'), value: fmtCount(win.requests) },
          ]
        : [
            { label: t('successRate'), value: fmtPct(successRate, 1) },
            { label: t('requestsTotal'), value: fmtCount(today.requests) },
            { label: t('tokens'), value: fmtTokens(today.tokens) },
          ]

      const leftPanels = []
      if (hourly) leftPanels.push(h(Panel, { key: 'hours' }, h(HourBars, { hours: data.hours, unit, t })))
      if (periods) leftPanels.push(h(Panel, { key: 'periods' }, h(PeriodRows, { periods: data.periods, unit, t })))
      if (recent) leftPanels.push(h(Panel, { key: 'recent' },
        h(Recent, { recent: data.recent, unit, tokens: win.tokens, t })))

      const rightPanels = []
      if (models) {
        rightPanels.push(h(Panel, { key: 'models' },
          h(Models, { models: data.models, unit, t, meta: periods ? t('day30') : t('week') })))
      }
      if (heatmap) rightPanels.push(h(Panel, { key: 'heat' }, h(Heatmap, { heat: data.heat, unit, t })))

      const columns = rightPanels.length === 0 ? 1 : 2
      const quotas = data?.quotas ?? null
      const switchFailed = typeof props.switchError === 'string' && props.switchError !== ''
      const speedsPanel = speeds.length === 0
        ? null
        : h(Panel, { key: 'speeds', className: 'ubd-span' }, h(ModelSpeeds, { speeds, speedMin, t }))

      return h(React.Fragment, null,
        switchFailed
          ? h('div', { className: 'ubd-inline-error', role: 'alert' }, `${t('switchFailed')} · ${props.switchError}`)
          : null,
        h('div', { className: 'ubd-hero' },
          h('div', { className: 'ubd-hero-main' },
            h('div', { className: 'ubd-hero-label' }, t('today')),
            h('div', { className: 'ubd-hero-value' }, fmtMoney(today.cost, unit)),
            h('div', { className: 'ubd-hero-sub' },
              `${fmtCount(today.requests)} ${t('requests')} · ${fmtTokens(today.tokens)} tok`)),
          daily ? h(WeekSpark, { days: data.days, unit, t }) : null,
          h('div', { className: 'ubd-hero-side' },
            hasBalance ? h(QuotaRing, { ratio }) : null,
            h('div', { className: 'ubd-hero-side-text' },
              h('span', { className: 'ubd-hero-side-label' }, hasBalance ? t('balance') : t('day30')),
              h('span', { className: 'ubd-hero-side-value' }, hasBalance ? fmtMoney(account.remaining, unit) : fmtMoney(account.used, unit)),
              h('span', { className: 'ubd-hero-side-sub' },
                hasBalance
                  ? `${t('cumulative')} ${fmtMoney(account.used, unit)}`
                  : `${t('requestsToday')} ${fmtCount(today.requests)}`)))),
        h('div', { className: 'ubd-health' },
          healthItems.map((item, index) => h(Health, {
            key: `${item.label}-${index}`,
            label: item.label,
            value: item.value,
            tone: item.tone,
            title: item.title,
          }))),
        h('div', { className: 'ubd-body', 'data-cols': String(columns) },
          quotas === null ? null : h(QuotaPanel, { quotas, t }),
          speedsPanel,
          h('div', { className: 'ubd-col' }, leftPanels),
          rightPanels.length === 0 ? null : h('div', { className: 'ubd-col' }, rightPanels)))
    }

    /* ------------------------------------------------------------------ 弹窗外壳 */

    function useDialogBehavior(dialogRef, open, onClose) {
      const restoreRef = useRef(null)
      useEffect(() => {
        if (!open) return undefined
        if (typeof document === 'undefined') return undefined
        restoreRef.current = document.activeElement
        const root = dialogRef.current
        if (root !== null) {
          const target = root.querySelector('[data-modal-autofocus]') || root
          if (typeof target.focus === 'function') target.focus()
        }
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key !== 'Tab') return
          const node = dialogRef.current
          if (node === null) return
          const items = [...node.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex="0"]')]
          const first = items[0] || node
          const last = items[items.length - 1] || node
          const active = document.activeElement
          if (event.shiftKey && (active === first || active === node)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          const previous = restoreRef.current
          if (previous !== null && typeof previous.focus === 'function') previous.focus()
        }
      }, [open, onClose, dialogRef])
    }

    function Dialog(props) {
      const dialogRef = useRef(null)
      useDialogBehavior(dialogRef, props.open, props.onClose)
      if (!props.open) return null

      const t = props.t
      const failure = props.data === null ? props.failure : null
      const selected = props.data !== null && props.data.provider !== null && typeof props.data.provider === 'object'
        ? props.data.provider.id
        : (failure !== null && failure.provider !== null && typeof failure.provider === 'object' ? failure.provider.id : null)
      const providers = props.providers
      const providerName = props.data !== null && typeof props.data.provider === 'object' ? props.data.provider.name : ''
      const site = props.data !== null && props.data.site !== null && typeof props.data.site === 'object'
        ? String(props.data.site.baseUrl).replace(/^https?:\/\//, '')
        : (providers.find((item) => item.id === selected)?.baseUrl ?? '').replace(/^https?:\/\//, '')
      const notes = props.data !== null && Array.isArray(props.data.notes) ? props.data.notes.filter(Boolean).join(' · ') : ''
      const linkLabel = props.link === 'live'
        ? t('live')
        : (props.link === 'off' ? t('disconnected') : (props.link === 'retrying' ? t('reconnecting') : t('connecting')))

      const node = h('div', { className: 'ubd-root' },
        h('div', { className: 'ubd-mask', 'aria-hidden': 'true', onClick: props.onClose }),
        h('div', {
          ref: dialogRef,
          className: 'ubd-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('title'),
          'data-shortcut-modal': 'usage-board',
          tabIndex: -1,
        },
          h('header', { className: 'ubd-head' },
            h('h2', { className: 'ubd-title' }, t('title')),
            h('div', { className: 'ubd-head-main' },
              h('span', { className: 'ubd-sub' },
                site === '' ? '' : `${site} · `,
                props.data !== null ? `${t('updated')} ${fmtClockSeconds(props.data.generatedAt)} · ` : '',
                h('span', { className: 'ubd-live', 'data-live': props.link, title: t('liveHint') }, linkLabel))),
            h(ProviderSwitch, {
              providers,
              selected,
              pending: props.pending,
              onSwitch: props.onSwitch,
              t,
            }),
            h('div', { className: 'ubd-head-actions' },
              h('button', {
                className: 'ubd-btn',
                type: 'button',
                title: t('refresh'),
                'aria-label': t('refresh'),
                'data-spin': props.status === 'refreshing' ? 'true' : 'false',
                onClick: props.refresh,
              }, h(IconRefresh)),
              h('button', {
                className: 'ubd-btn',
                type: 'button',
                title: t('close'),
                'aria-label': t('close'),
                'data-modal-autofocus': '',
                onClick: props.onClose,
              }, h(IconClose)))),
          props.data === null
            ? (props.failure === null || props.failure === undefined
                ? h(LoadingView, { t })
                : h(FailureView, {
                failure: props.failure,
                providers,
                pending: props.pending,
                switchError: props.switchError,
                onRetry: props.refresh,
                t,
              }))
            : h(DialogContent, { data: props.data, t, switchError: props.switchError }),
          props.data === null || notes === '' ? null : h('footer', { className: 'ubd-foot' }, notes)),
      )
      if (createPortal === null || typeof document === 'undefined') return node
      return createPortal(node, document.body)
    }

    /* ------------------------------------------------------------------ 入口 */

    function UsageSection(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const [open, setOpen] = useState(false)
      const summary = useSummary()
      const providers = useProviders(open || summary.data === null)
      // 切换成功后宿主回一份完整快照，直接顶到本地状态（SSE 随后还会推同一份）。
      const { pending, error: switchError, switchTo } = useSwitchProvider(summary.apply)
      const openDialog = useCallback(() => setOpen(true), [])
      const closeDialog = useCallback(() => setOpen(false), [])

      return h(React.Fragment, null,
        h(SectionBody, {
          data: summary.data,
          failure: summary.failure,
          link: summary.link,
          t,
          expanded: open,
          onDetails: openDialog,
        }),
        h(Dialog, {
          open,
          onClose: closeDialog,
          data: summary.data,
          failure: summary.failure,
          status: summary.status,
          link: summary.link,
          providers: providers.list,
          pending,
          switchError,
          refresh: summary.refresh,
          onSwitch: switchTo,
          t,
        }))
    }

    return {
      inject: ['slots', 'locale'],
      testing: {
        Section: UsageSection,
        SectionBody,
        SectionFailure,
        Dialog,
        DialogContent,
        FailureView,
        LoadingView,
        ProviderSwitch,
        PeriodRows,
        HourBars,
        Heatmap,
        Models,
        ModelSpeeds,
        Recent,
        WeekSpark,
        QuotaRing,
        reducePayload,
        isSetupCode,
        codeText,
        errorText,
        copy: { zh: ZH, en: EN },
        formatters: { fmtMoney, fmtTokens, fmtCount, fmtTps, fmtMs, fmtPct, fmtClockSeconds },
        sse: { parseSseBlock, createSseParser },
      },
      apply(ctx) {
        let t
        try {
          t = ctx.locale.bind(NS)
        } catch {
          t = (key) => key
        }
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'usage-board: copy')
        ctx.effect(installStyles, 'usage-board: styles')

        ctx.effect(
          () => ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register(
            {
              name: 'conversation.session.panel.section',
              id: SECTION_ID,
              order: 25,
              label: () => t('sectionLabel'),
              locale: NS,
              inject: () => ({ t }),
            },
            UsageSection,
          )),
          'usage-board: session panel section',
        )
      },
    }
  },
})
