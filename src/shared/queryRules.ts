import type { QueryField, QueryOperator, QueryRule } from './types'

const ABOUT_TEXT: readonly QueryOperator[] = [
  'contains',
  'notContains',
  'startsWith',
  'equals',
  'notEquals',
  'isEmpty',
  'notEmpty'
]
const ABOUT_YEAR: readonly QueryOperator[] = ['lt', 'equals', 'gt', 'notEquals', 'isEmpty', 'notEmpty']
const ABOUT_CHOICE: readonly QueryOperator[] = ['equals', 'notEquals']

/** What can be asked about each field. */
export const OPERATORS: Record<QueryField, readonly QueryOperator[]> = {
  surname: ABOUT_TEXT,
  givenName: ABOUT_TEXT,
  patronymic: ABOUT_TEXT,
  sex: ABOUT_CHOICE,
  birthYear: ABOUT_YEAR,
  birthPlace: ABOUT_TEXT,
  deathYear: ABOUT_YEAR,
  deathPlace: ABOUT_TEXT,
  occupation: ABOUT_TEXT,
  fsId: ABOUT_TEXT
}

/** "Is empty" is a question by itself; the others need something to compare with. */
export const needsValue = (operator: QueryOperator): boolean => operator !== 'isEmpty' && operator !== 'notEmpty'

/** Half-written rules are left out of account. */
export const isComplete = ({ operator, value }: QueryRule): boolean => !needsValue(operator) || value.trim() !== ''

/** The rule with another field. How it compares, and with what, stays where that makes sense. */
export function withField(rule: QueryRule, field: QueryField): QueryRule {
  if (OPERATORS[field] === OPERATORS[rule.field]) return { ...rule, field }
  return { field, operator: OPERATORS[field][0], value: field === 'sex' ? 'M' : '' }
}
