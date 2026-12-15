/**
 * Name pieces shared by the main process and the renderer.
 *
 * The patronymic (Russian/Ukrainian/Bulgarian отчество, e.g. "Петрович") is
 * stored apart from the given name so statistics, nickname matching and the
 * cleanup wizard keep seeing the bare given name, while every displayed full
 * name carries it right after the given name: "Иван Петрович Иванов", or in
 * Hungarian order "Ivanov Ivan Petrovics".
 */

const clean = (s?: string | null): string => (s ?? '').trim()

/** Given name(s) followed by the patronymic, skipping whichever is empty. */
export function givenWithPatronymic(given?: string | null, patronymic?: string | null): string {
  return [clean(given), clean(patronymic)].filter(Boolean).join(' ')
}

/** Given-first display name ("Иван Петрович Иванов"); '' when every part is empty. */
export function displayName(p: { givenName?: string | null; surname?: string | null; patronymic?: string | null }): string {
  return [givenWithPatronymic(p.givenName, p.patronymic), clean(p.surname)].filter(Boolean).join(' ')
}

/** Display name in the requested order: Hungarian puts the surname first. */
export function orderedDisplayName(
  p: { givenName?: string | null; surname?: string | null; patronymic?: string | null },
  surnameFirst: boolean
): string {
  const given = givenWithPatronymic(p.givenName, p.patronymic)
  const surname = clean(p.surname)
  return (surnameFirst ? [surname, given] : [given, surname]).filter(Boolean).join(' ')
}

const fold = (s?: string | null): string =>
  clean(s).toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** True only when BOTH people carry a patronymic and they are not the same one
 *  (accent- and case-insensitive) — i.e. their fathers had different names. */
export function patronymicsDiffer(a?: string | null, b?: string | null): boolean {
  const fa = fold(a)
  const fb = fold(b)
  return !!fa && !!fb && fa !== fb
}

/** "Иван Петрович" + _PATR "Петрович" → "Иван"; a given part that does not
 *  end with the patronymic is kept untouched. */
export function splitPatronymic(given: string, patronymic: string | null): string {
  const g = given.trim()
  const p = patronymic?.trim()
  if (!p) return g
  if (g === p) return ''
  if (!g.endsWith(p)) return g
  const rest = g.slice(0, g.length - p.length)
  return /\s$/.test(rest) ? rest.trim() : g
}
