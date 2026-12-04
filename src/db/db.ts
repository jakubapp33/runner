import Dexie, { type EntityTable } from 'dexie'
import type { Run, Streams } from '../types'

export interface SettingRow {
  key: string
  value: unknown
}

export const db = new Dexie('runner') as Dexie & {
  runs: EntityTable<Run, 'id'>
  streams: EntityTable<Streams, 'id'>
  settings: EntityTable<SettingRow, 'key'>
}

db.version(1).stores({
  runs: 'id, start, date',
  streams: 'id',
  settings: 'key',
})

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined
}

export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value })
}

export async function delSetting(key: string) {
  await db.settings.delete(key)
}

/** klucze, które nigdy nie trafiają do kopii zapasowej (klucz i token zostają tylko w telefonie) */
const PRIVATE_KEYS = ['garmin', 'garminToken', 'strava', 'tokens', 'apiLog']

/** kopia zapasowa do JSON */
export async function exportAll() {
  const settings = (await db.settings.toArray()).filter((r) => !PRIVATE_KEYS.includes(r.key))
  return {
    app: 'runner',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { runs: await db.runs.toArray(), streams: await db.streams.toArray(), settings },
  }
}

export async function importAll(json: unknown) {
  const j = json as { app?: string; data?: { runs?: Run[]; streams?: Streams[]; settings?: SettingRow[] } }
  if (j?.app !== 'runner' || !j.data || !Array.isArray(j.data.runs)) throw new Error('To nie jest plik kopii zapasowej Runnera.')
  await db.transaction('rw', db.runs, db.streams, db.settings, async () => {
    await db.runs.clear()
    await db.streams.clear()
    await db.runs.bulkPut(j.data!.runs!)
    if (Array.isArray(j.data!.streams)) await db.streams.bulkPut(j.data!.streams)
    for (const r of j.data!.settings ?? []) if (!PRIVATE_KEYS.includes(r.key)) await db.settings.put(r)
  })
}
