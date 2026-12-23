import type { TFunction } from 'i18next'

/**
 * What kind of event it is, in the user's language. FamilySearch writes "Residence"
 * and "CivilMarriage"; a kind nobody has translated stays as it was written.
 */
export const eventTypeName = (t: TFunction, type: string): string =>
  t(
    [type, type.charAt(0).toLowerCase() + type.slice(1), type.toLowerCase()].map((name) => `events.type.${name}`),
    { defaultValue: type }
  )
