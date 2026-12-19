/**
 * 桌面观察灰度来源：只读桌面顶层名称，写 daily/inbox.json。
 * 这是 task-77 的桌面来源，从已移除的 user-insight 扫描里抽出来独立存在。
 * @module dsh-daily/desktop-source
 */
import { execFile } from 'node:child_process'
import { lstat, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, parse } from 'node:path'
import { promisify } from 'node:util'
import { localDate } from './job.js'
import { enqueueInbox } from './inbox.js'

const clip = (value, max = 200) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : ''

/** 桌面路径：优先系统 API，失败退回用户目录。 */
export async function systemDesktop(signal) {
  if (process.platform !== 'win32') return join(homedir(), 'Desktop')
  const { stdout } = await promisify(execFile)('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)',
  ], { windowsHide: true, signal, timeout: 5000 })
  return stdout.trim() || join(homedir(), 'Desktop')
}

/** 桌面条目类型只按名字判，不读内容。 */
export function desktopType(name, isDirectory) {
  if (isDirectory === true) return '文件夹'
  const lower = String(name ?? '').toLowerCase()
  if (lower.endsWith('.lnk')) return '快捷方式'
  if (lower.endsWith('.zip') || lower.endsWith('.7z') || lower.endsWith('.rar')) return '压缩包'
  const dot = lower.lastIndexOf('.')
  return dot > 0 ? lower.slice(dot + 1).toUpperCase() + ' 文件' : '文件'
}

async function visibleWindowsEntries(path, signal) {
  const { stdout } = await promisify(execFile)('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ErrorActionPreference = "Stop"; Get-ChildItem -LiteralPath $env:DIVA_INSIGHT_DIRECTORY -Name | Select-Object -First 512',
  ], { env: { ...process.env, DIVA_INSIGHT_DIRECTORY: path }, windowsHide: true, signal, timeout: 5000 })
  return new Set(stdout.split(/\r?\n/).filter(Boolean))
}

/** 读桌面顶层条目：只读名称/类型/mtime；不读文件内容。 */
export async function readDesktopEntries(path, signal) {
  if (!path) throw new Error('Directory unavailable')
  const root = await realpath(path)
  if (root === parse(root).root) throw new Error('Invalid directory scope')
  const visible = process.platform === 'win32' ? await visibleWindowsEntries(root, signal) : null
  const entries = []
  const dir = await opendir(root)
  let visited = 0
  for await (const entry of dir) {
    signal.throwIfAborted()
    if (++visited > 512) break
    if (visible && !visible.has(entry.name)) continue
    if (entry.name.startsWith('.') || /^(node_modules|desktop\.ini|thumbs\.db)$/i.test(entry.name)) continue
    if (!entry.isFile() && !entry.isDirectory()) continue
    const target = join(root, entry.name)
    const metadata = await lstat(target).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (!metadata || metadata.isSymbolicLink()) continue
    const label = clip(entry.name)
    if (!label) continue
    entries.push({ key: entry.name, label, location: label, stamp: metadata.mtimeMs, type: desktopType(entry.name, entry.isDirectory()) })
  }
  return entries.sort((a, b) => b.stamp - a.stamp || a.key.localeCompare(b.key)).slice(0, 32)
}

/**
 * 把桌面观察写进 inbox（灰度来源）。
 * @param {{root:string, now?:number, timeZone?:string, desktop?:Function}} input
 */
export async function observeDesktop({ root, now = Date.now(), timeZone = 'Asia/Shanghai', desktop = systemDesktop } = {}) {
  const entries = await readDesktopEntries(await desktop(), AbortSignal.timeout(20_000))
  if (entries.length === 0) return { ok: true, added: 0 }
  const result = await enqueueInbox(root, {
    date: localDate(now, timeZone),
    items: entries.map(row => ({
      source: 'desktop',
      ref: 'desktop:' + hashRef(row.key),
      at: new Date(typeof row.stamp === 'number' ? row.stamp : now).toISOString(),
      title: row.label,
      text: '桌面条目（仅文件名）',
      meta: { type: row.type, location: row.location },
    })),
  })
  return { ok: true, added: result.added }
}

function hashRef(value) {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0
  }
  return (h2.toString(16) + h1.toString(16)).padStart(16, '0').slice(0, 16)
}
