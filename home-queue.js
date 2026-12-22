/**
 * Per-home, in-process serial queue.
 *
 * One DSH_HOME is assumed to belong to one host process. This protects
 * asynchronous read/modify/write operations from interleaving inside that
 * process; it is not a cross-process file lock.
 *
 * @returns {(home: string, task: () => Promise<unknown>) => Promise<unknown>}
 */
import { resolve } from 'node:path'

export function createHomeQueue() {
  const queues = new Map()

  return function runSerialized(home, task) {
    const key = resolve(String(home))
    const previous = queues.get(key) ?? Promise.resolve()
    let release
    const gate = new Promise(resolveGate => { release = resolveGate })
    const tail = previous.then(() => gate)
    queues.set(key, tail)
    return (async () => {
      try {
        await previous
        return await task()
      } finally {
        release()
        if (queues.get(key) === tail) queues.delete(key)
      }
    })()
  }
}
