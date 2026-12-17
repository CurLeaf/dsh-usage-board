/**
 * 本机 Magpie 环境探测：面板的「未检测到 Magpie」空态需要知道两件事——
 * magpie 可执行文件在不在、配置里的网关能不能连上。两者分开报告，
 * 提示里才能说清是「没装」还是「装了但网关没运行」。
 *
 * 只在取数失败时调用，不在每个刷新周期里探测；成功路径零开销。
 */

import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

/** 网关根地址：兼容配置里写了 /v1 的情况。 */
export function magpieRootUrl(value) {
  return String(value).replace(/\/+$/, '').replace(/\/v1$/, '')
}

/** 是否是本机地址；远程网关连不上时只报网络错误，不推断成没装 Magpie。 */
export function isLocalUrl(value) {
  try {
    const host = new URL(String(value)).hostname.toLowerCase()
    return host === 'localhost' || host === '::1' || host === '[::1]' || host.startsWith('127.')
  } catch {
    return false
  }
}

function executable(file, platform) {
  try {
    accessSync(file, platform === 'win32' ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * 在 PATH、`MAGPIE_BIN` 和几个常见安装目录里找 magpie 可执行文件。
 * 找不到返回 null；找到返回绝对路径。
 * @param {{ env?: Record<string, string | undefined>, home?: string, platform?: NodeJS.Platform }} [options]
 * @returns {string | null}
 */
export function findMagpieBinary(options = {}) {
  const env = options.env ?? process.env
  const home = options.home ?? homedir()
  const platform = options.platform ?? process.platform
  const names = platform === 'win32' ? ['magpie.exe', 'magpie.cmd', 'magpie'] : ['magpie']

  const explicit = typeof env.MAGPIE_BIN === 'string' ? env.MAGPIE_BIN.trim() : ''
  if (explicit !== '' && executable(explicit, platform)) return explicit

  const dirs = []
  const push = (dir) => {
    const value = typeof dir === 'string' ? dir.trim().replace(/^"|"$/g, '') : ''
    if (value !== '' && !dirs.includes(value)) dirs.push(value)
  }
  for (const dir of String(env.PATH ?? '').split(delimiter)) push(dir)
  push(join(home, '.local', 'bin'))
  push(join(home, '.cargo', 'bin'))

  for (const dir of dirs) {
    for (const name of names) {
      const file = join(dir, name)
      if (executable(file, platform)) return file
    }
  }
  return null
}

/**
 * 不带凭据探测网关是否在监听。任何 Magpie 的 HTTP 响应（包括 401）
 * 都算“在”；只有连接失败/超时才算不在。
 * @param {string} baseUrl
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<boolean>}
 */
export async function magpieGatewayReachable(baseUrl, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 1_500
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  if (typeof fetchImpl !== 'function') return false
  try {
    const response = await fetchImpl(`${magpieRootUrl(baseUrl)}/v1/magpie/usage?period=today`, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    // 只看有没有 HTTP 响应；把连接尽快还给网关。
    try {
      await response.body?.cancel?.()
    } catch {
      // 已经读完/被取消，忽略
    }
    return response.status !== 404
  } catch {
    return false
  }
}
