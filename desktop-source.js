/**
 * 桌面观察来源：只读桌面顶层条目的名称/类型/mtime/size，写 daily/inbox.json。
 *
 * 2026-12-20：从「每次把当前桌面全量入队」改成「快照差量」——
 * - 第一次运行（没有 `daily/desktop-state.json`）只建基线，不把现有桌面灌进 inbox；
 * - 之后只有新增/变化的条目入队；同一个文件的变化用新的 ref，subject 保持稳定
 *   （`desktop:<nameHash>`），供 curator 更新同一条事实；
 * - 删除只更新快照，不产生事实事件（避免把「桌面没有这个文件了」误当用户结论）。
 * - 每次最多发出 20 条最新变化；超出的留到下一轮（不推进它们的快照）。
 *
 * 只读；不读文件内容。内容深挖由 `desktop-probe.js` 在 watch 判定为 fact 候选后按需做。
 * @module dsh-daily/desktop-source
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, parse } from 'node:path'
import { promisify } from 'node:util'
import { localDate, readJsonFile, writeJsonAtomic } from './job.js'
import { enqueueInbox } from './inbox.js'

const SNAPSHOT_VERSION = 1
const MAX_DESKTOP_ENTRIES = 512
/** 每次最多送进 inbox 的变更数；其余留到下一轮。 */
export const MAX_DESKTOP_CHANGES_PER_RUN = 20
const IGNORED_NAME = /^(?:desktop\.ini|thumbs\.db|node_modules|~\$.*)$/i
const IGNORED_SUFFIX = /\.(?:tmp|crdownload|part)$/i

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

function desktopExtension(name, isDirectory) {
  if (isDirectory === true) return ''
  const lower = String(name ?? '').toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot > 0 ? lower.slice(dot + 1) : ''
}

async function visibleWindowsEntries(path, signal) {
  const { stdout } = await promisify(execFile)('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ErrorActionPreference = "Stop"; Get-ChildItem -LiteralPath $env:DIVA_INSIGHT_DIRECTORY -Name | Select-Object -First 512',
  ], { env: { ...process.env, DIVA_INSIGHT_DIRECTORY: path }, windowsHide: true, signal, timeout: 5000 })
  return new Set(stdout.split(/\r?\n/).filter(Boolean))
}

/** 读桌面顶层条目：只读名称/类型/mtime/size；不读文件内容。 */
export async function readDesktopEntries(path, signal) {
  if (!path) throw new Error('Directory unavailable')
  const root = await realpath(path)
  if (root === parse(root).root) throw new Error('Invalid directory scope')
  const visible = process.platform === 'win32' ? await visibleWindowsEntries(root, signal) : null
  const entries = []
  const dir = await opendir(root)
  let visited = 0
  for await (const entry of dir) {
    signal?.throwIfAborted?.()
    if (++visited > MAX_DESKTOP_ENTRIES) break
    if (visible && !visible.has(entry.name)) continue
    if (entry.name.startsWith('.') || IGNORED_NAME.test(entry.name) || IGNORED_SUFFIX.test(entry.name)) continue
    if (!entry.isFile() && !entry.isDirectory()) continue
    const target = join(root, entry.name)
    const metadata = await lstat(target).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (!metadata || metadata.isSymbolicLink()) continue
    const label = clip(entry.name)
    if (!label) continue
    const isDir = entry.isDirectory()
    entries.push({
      key: entry.name,
      label,
      location: label,
      stamp: metadata.mtimeMs,
      size: isDir ? 0 : metadata.size,
      isDir,
      type: desktopType(entry.name, isDir),
      extension: desktopExtension(entry.name, isDir),
    })
  }
  return entries.sort((a, b) => b.stamp - a.stamp || a.key.localeCompare(b.key)).slice(0, MAX_DESKTOP_ENTRIES)
}

function snapshotPath(root) {
  return join(root, 'daily', 'desktop-state.json')
}

function snapshotEntryOf(row) {
  return { mtimeMs: row.stamp, size: row.size, isDir: row.isDir }
}

function sameSnapshot(previous, row) {
  return previous !== null && typeof previous === 'object'
    && previous.mtimeMs === row.stamp && previous.size === row.size && previous.isDir === row.isDir
}

/** 读快照；不存在或坏文件都返回 null（下一次观察只重建基线，不会把现有桌面全量入队）。 */
async function readDesktopSnapshot(root) {
  const file = snapshotPath(root)
  if (!existsSync(file)) return null
  const raw = await readJsonFile(file, null)
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)
    || raw.entries === null || typeof raw.entries !== 'object' || Array.isArray(raw.entries)) return null
  const entries = {}
  for (const [key, value] of Object.entries(raw.entries)) {
    if (typeof key !== 'string' || key === '' || value === null || typeof value !== 'object') continue
    const mtimeMs = Number(value.mtimeMs)
    const size = Number(value.size)
    if (!Number.isFinite(mtimeMs) || !Number.isFinite(size)) continue
    entries[key] = { mtimeMs, size, isDir: value.isDir === true }
  }
  if (Object.keys(raw.entries).length > 0 && Object.keys(entries).length === 0) return null
  return { version: SNAPSHOT_VERSION, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null, entries }
}

async function writeDesktopSnapshot(root, entries, at) {
  await writeJsonAtomic(snapshotPath(root), { version: SNAPSHOT_VERSION, updatedAt: at, entries })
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

/**
 * 把桌面的新增/变化写进 inbox（快照差量；第一次只建基线）。
 * @param {{root:string, now?:number, timeZone?:string, desktop?:Function}} input
 */
export async function observeDesktop({ root, now = Date.now(), timeZone = 'Asia/Shanghai', desktop = systemDesktop } = {}) {
  const entries = await readDesktopEntries(await desktop(), AbortSignal.timeout(20_000))
  const current = new Map(entries.map(row => [row.key, row]))
  const snapshot = await readDesktopSnapshot(root)
  const at = new Date(now).toISOString()

  if (snapshot === null) {
    const baseline = {}
    for (const row of entries) baseline[row.key] = snapshotEntryOf(row)
    await writeDesktopSnapshot(root, baseline, at)
    return { ok: true, added: 0, duplicates: 0, initialized: true, changed: 0, deferred: 0, removed: 0 }
  }

  const previous = snapshot.entries
  const changed = entries.filter(row => {
    const prior = previous[row.key]
    return prior === undefined || !sameSnapshot(prior, row)
  })
  changed.sort((a, b) => b.stamp - a.stamp || a.key.localeCompare(b.key))
  const emit = changed.slice(0, MAX_DESKTOP_CHANGES_PER_RUN)

  const nextEntries = { ...previous }
  let removed = 0
  for (const key of Object.keys(previous)) {
    if (current.has(key)) continue
    delete nextEntries[key]
    removed += 1
  }
  for (const row of emit) nextEntries[row.key] = snapshotEntryOf(row)

  const items = emit.map(row => {
    const subject = 'desktop:' + hashRef(row.key)
    const ref = subject + '@' + Math.max(0, Math.round(row.stamp)) + ':' + row.size
    const prior = previous[row.key]
    return {
      source: 'desktop',
      ref,
      subject,
      at: new Date(typeof row.stamp === 'number' && Number.isFinite(row.stamp) ? row.stamp : now).toISOString(),
      title: row.label,
      text: '桌面条目（仅文件名）',
      meta: {
        change: prior === undefined ? 'added' : 'changed',
        ext: row.extension,
        size: row.size,
        isDir: row.isDir,
        mtimeMs: row.stamp,
        type: row.type,
        location: row.location,
      },
    }
  })

  let result = { ok: true, added: 0, duplicates: 0 }
  if (items.length > 0) result = await enqueueInbox(root, { date: localDate(now, timeZone), items })
  if (emit.length > 0 || removed > 0) await writeDesktopSnapshot(root, nextEntries, at)

  return {
    ok: true,
    added: result.added,
    duplicates: result.duplicates,
    initialized: false,
    changed: changed.length,
    deferred: Math.max(0, changed.length - emit.length),
    removed,
  }
}