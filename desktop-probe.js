/**
 * 桌面深挖：只在 watch 已经判定为 fact 候选、且会写事实时调用。
 * 只读；只支持文本类文件；不认识的文件只给元数据，不解析二进制。
 * 摘录只在内存中传给 curator，不落盘（facts / watch-shadow / 日志都不存原文）。
 * @module dsh-daily/desktop-probe
 */
import { lstat, open, realpath } from 'node:fs/promises'
import { basename, join, sep } from 'node:path'
import { systemDesktop } from './desktop-source.js'

export const MAX_PROBE_BYTES = 64 * 1024
export const MAX_PROBE_CHARS = 2000
export const PROBE_EXTENSIONS = new Set([
  'md', 'txt', 'json', 'yaml', 'yml', 'csv', 'log',
  'js', 'ts', 'tsx', 'mjs', 'py', 'html', 'css',
])

/** 疑似凭据/密钥的文件名不读内容。 */
const SENSITIVE_NAME = /^(?:\.env(?:\..*)?|id_(?:rsa|ed25519)(?:\.pub)?|.*\.(?:pem|key|p12|pfx|kdbx)|.*(?:credential|password|secret|token).*)$/i

function extensionOf(name) {
  const lower = String(name ?? '').toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot > 0 ? lower.slice(dot + 1) : ''
}

/**
 * 读一个桌面文本文件的有限摘录。
 * @param {object} item inbox 里的 desktop 条目（需带 meta.change / meta.location 等）。
 * @param {{desktopRoot?: string|null, signal?: AbortSignal}} [options] 测试可注入桌面目录。
 * @returns {Promise<{ok:true, text:string, truncated:boolean, ext:string, bytes:number}|{ok:false, reason:string}>}
 */
export async function probeDesktopItem(item, { desktopRoot = null, signal = undefined } = {}) {
  try {
    if (item === null || typeof item !== 'object' || item.source !== 'desktop') return { ok: false, reason: 'not_desktop' }
    const meta = item.meta !== null && typeof item.meta === 'object' ? item.meta : {}
    if (meta.isDir === true) return { ok: false, reason: 'directory' }
    if (meta.change !== 'added' && meta.change !== 'changed') return { ok: false, reason: 'no_change_meta' }
    const name = typeof meta.location === 'string' && meta.location !== ''
      ? meta.location
      : (typeof item.title === 'string' ? item.title : '')
    if (name === '' || name !== basename(name) || name.includes('/') || name.includes('\\') || name === '.' || name === '..') {
      return { ok: false, reason: 'bad_name' }
    }
    if (name.startsWith('.')) return { ok: false, reason: 'hidden' }
    if (SENSITIVE_NAME.test(name)) return { ok: false, reason: 'sensitive' }
    const extension = extensionOf(name)
    if (!PROBE_EXTENSIONS.has(extension)) return { ok: false, reason: 'unsupported_type' }
    signal?.throwIfAborted?.()

    const root = await realpath(desktopRoot ?? await systemDesktop(signal))
    const target = join(root, name)
    const stats = await lstat(target)
    if (!stats.isFile() || stats.isSymbolicLink()) return { ok: false, reason: 'not_file' }
    if (stats.size > MAX_PROBE_BYTES) return { ok: false, reason: 'too_large' }
    const real = await realpath(target)
    const prefix = root.endsWith(sep) ? root : root + sep
    if (!real.startsWith(prefix)) return { ok: false, reason: 'outside' }
    signal?.throwIfAborted?.()

    const handle = await open(real, 'r')
    try {
      const buffer = Buffer.alloc(MAX_PROBE_BYTES + 1)
      const { bytesRead } = await handle.read(buffer, 0, MAX_PROBE_BYTES + 1, 0)
      if (bytesRead > MAX_PROBE_BYTES) return { ok: false, reason: 'too_large' }
      const data = buffer.subarray(0, bytesRead)
      if (data.includes(0)) return { ok: false, reason: 'binary' }
      const text = data.toString('utf8').replace(/^\uFEFF/, '').trim()
      if (text === '') return { ok: false, reason: 'empty' }
      return {
        ok: true,
        text: text.slice(0, MAX_PROBE_CHARS),
        truncated: text.length > MAX_PROBE_CHARS,
        ext: extension,
        bytes: bytesRead,
      }
    } finally {
      await handle.close()
    }
  } catch {
    return { ok: false, reason: 'read_failed' }
  }
}