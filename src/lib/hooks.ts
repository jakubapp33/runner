import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db, getSetting } from '../db/db'
import type { Goal, HrSettings, Run } from '../types'
import { recordHistory } from './records'
import { hrProfile } from './zones'

/** wszystkie biegi, od najnowszego */
export function useRuns(): Run[] | undefined {
  return useLiveQuery(() => db.runs.orderBy('start').reverse().toArray(), [])
}

export function useSetting<T>(key: string): T | undefined {
  return useLiveQuery(() => getSetting<T>(key), [key])
}

export function useHr(runs: Run[] | undefined) {
  const hr = useSetting<HrSettings>('hr')
  return useMemo(() => hrProfile(hr, runs ?? []), [hr, runs])
}

export function useRecords(runs: Run[] | undefined) {
  return useMemo(() => (runs ? recordHistory(runs) : undefined), [runs])
}

export function useGoals(): Goal[] {
  return useSetting<Goal[]>('goals') ?? []
}
