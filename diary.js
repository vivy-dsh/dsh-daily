/**
 * daily/diary/<date>.json —— 日记权威（daily 自己的文件）；mempalace 只是镜像。
 * @module dsh-daily/diary
 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from './job.js'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const dirOf = root => join(root, 'daily', 'diary')
const pathOf = (root, date) => join(dirOf(root), date + '.json')

export async function readDiary(root, date) {
  if (!DATE.test(String(date ?? ''))) return null
  try {
    const saved = JSON.parse(await readFile(pathOf(root, date), 'utf8'))
    if (saved === null || typeof saved !== 'object' || typeof saved.text !== 'string' || saved.text.trim() === '') return null
    return { date, text: saved.text.trim(), at: typeof saved.at === 'string' ? saved.at : null, source: 'conversation' }
  } catch { return null }
}

export async function writeDiary(root, { date, text, at } = {}) {
  if (!DATE.test(String(date ?? ''))) throw new Error('diary date 要写成 YYYY-MM-DD')
  const body = String(text ?? '').trim()
  if (body === '') return { ok: false, reason: 'empty' }
  const value = { date, text: body.slice(0, 4000), at: typeof at === 'string' ? at : new Date().toISOString(), source: 'conversation' }
  await writeJsonAtomic(pathOf(root, date), value)
  return { ok: true, value }
}

/** 最近 N 天日记，日期倒序。 */
export async function listDiary(root, limit = 30) {
  const dates = []
  try {
    for (const name of await readdir(dirOf(root))) {
      const date = name.endsWith('.json') ? name.slice(0, -5) : ''
      if (DATE.test(date)) dates.push(date)
    }
  } catch { return [] }
  const out = []
  for (const date of dates.sort().reverse().slice(0, Math.max(1, Math.min(100, Number(limit) || 30)))) {
    const entry = await readDiary(root, date)
    if (entry !== null) out.push(entry)
  }
  return out
}
