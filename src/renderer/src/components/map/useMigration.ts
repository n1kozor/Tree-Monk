import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useScopeRootId } from '@/components/common/ScopePicker'
import { assignBranches, buildMigration, type MigrationData } from '@/lib/migration'
import { useAppStore } from '@/store/useAppStore'
import type { AtlasPoint } from '@shared/types'
import { migrationFrames, type MigrationFrame } from './features'

const ROOT_KEY = 'tm_mig_root'
/** Years that pass in a second. */
const SPEEDS = [2, 4, 8, 16]

export interface Migration {
  on: boolean
  setOn: (on: boolean) => void
  /** Whose ancestors move. */
  rootId: string | undefined
  setRootId: (id: string) => void
  data: MigrationData | null
  /** The year shown; while it plays, only about right. */
  year: number
  setYear: (year: number) => void
  playing: boolean
  toggle: () => void
  speed: number
  nextSpeed: () => void
  /** What the map has to show right now; null while there is nothing to play. */
  frame: () => MigrationFrame | null
}

/**
 * How somebody's ancestors moved, played year by year.
 *
 * The clock runs outside of React: it hands every frame to `show`, and only now and
 * then says what year it is.
 */
export function useMigration(
  points: readonly AtlasPoint[],
  show: (frame: MigrationFrame, year: number) => void
): Migration {
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const startingId = useScopeRootId()
  const [on, setOn] = useState(false)
  const [chosenId, setChosenId] = useState(() => localStorage.getItem(ROOT_KEY) ?? '')
  const rootId = peopleById.has(chosenId) ? chosenId : startingId
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(SPEEDS[1])
  const [year, setShownYear] = useState(0)
  const clock = useRef(0)

  const data = useMemo(
    () =>
      on && rootId && peopleById.has(rootId)
        ? buildMigration([...points], assignBranches(rootId, new Set(peopleById.keys()), families))
        : null,
    [on, rootId, peopleById, families, points]
  )
  const frameAt = useMemo(() => data && migrationFrames(data), [data])

  const setYear = useCallback(
    (next: number): void => {
      clock.current = next
      setShownYear(Math.round(next))
      if (frameAt) show(frameAt(next), next)
    },
    [frameAt, show]
  )

  // Somebody else's ancestors, or other data: back to the beginning.
  useEffect(() => {
    if (!data?.span) return
    setYear(data.span.min)
    setPlaying(false)
  }, [data, setYear])

  useEffect(() => {
    if (!playing || !data?.span || !frameAt) return
    const { max } = data.span
    let last = performance.now()
    let ticks = 0
    let raf = requestAnimationFrame(function step(now) {
      // After a pause of the window, go on from where it stood.
      const seconds = Math.min((now - last) / 1000, 0.1)
      last = now
      clock.current = Math.min(max, clock.current + Math.max(0, seconds) * speed)
      show(frameAt(clock.current), clock.current)
      if (++ticks % 8 === 0) setShownYear(Math.round(clock.current))
      if (clock.current >= max) setPlaying(false)
      else raf = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(raf)
      setShownYear(Math.round(clock.current))
    }
  }, [playing, speed, data, frameAt, show])

  return {
    on,
    setOn: (next) => {
      setOn(next)
      setPlaying(false)
    },
    rootId,
    setRootId: (id) => {
      setChosenId(id)
      localStorage.setItem(ROOT_KEY, id)
    },
    data,
    year,
    setYear,
    playing,
    toggle: () => {
      if (!playing && data?.span && clock.current >= data.span.max) setYear(data.span.min)
      setPlaying(!playing)
    },
    speed,
    nextSpeed: () => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]),
    frame: () => frameAt?.(clock.current) ?? null
  }
}
