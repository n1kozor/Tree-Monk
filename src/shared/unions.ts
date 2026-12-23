import { dateSortKey } from '@shared/dates'
import type { Family, Person } from '@shared/types'

const UNKNOWN = dateSortKey(null)

/**
 * Somebody's marriages and partnerships, the first one first: by the wedding, or else
 * by the birth of the first child. Where neither is known the partner's age has to do,
 * but those from a GEDCOM file stay in the order the file gave them. One that is known
 * to be, say, the second marriage takes the second place.
 */
export function inOrderOfMarriage(
  unions: readonly Family[],
  personId: string,
  byId: ReadonlyMap<string, Person>
): Family[] {
  if (unions.length < 2) return [...unions]
  const bornOn = (id: string | null): number => dateSortKey(id ? byId.get(id)?.birthDate : null)
  const known = (f: Family): number => dateSortKey(f.marriageDate, 0) || Math.min(UNKNOWN, ...f.childIds.map(bornOn))
  const guess = (f: Family): number =>
    Math.min(UNKNOWN, bornOn(f.husbandId === personId ? f.wifeId : f.husbandId) + 25 * 10_000)

  const began = new Map(unions.map((f) => [f, known(f)]))
  const undated = unions.filter((f) => began.get(f) === UNKNOWN)
  for (const f of undated) began.set(f, guess(f))
  // One of whom nothing is known goes with the next in the file, and none before the one it follows there.
  const filed = undated.filter((f) => f.gedcomId)
  for (let i = filed.length - 2; i >= 0; i--)
    if (began.get(filed[i]) === UNKNOWN) began.set(filed[i], began.get(filed[i + 1])!)
  for (let i = 1; i < filed.length; i++)
    began.set(filed[i], Math.max(began.get(filed[i - 1])!, began.get(filed[i])!))

  // The numbers somebody gave say more than the dates; the others take the places left.
  const taken = new Set(unions.map((f) => f.marriageOrder))
  const place = new Map<Family, number>()
  let free = 1
  for (const f of [...unions].sort((a, b) => began.get(a)! - began.get(b)!)) {
    if (!f.marriageOrder) while (taken.has(free)) free++
    place.set(f, f.marriageOrder || free++)
  }
  return [...place.keys()].sort((a, b) => place.get(a)! - place.get(b)!)
}
