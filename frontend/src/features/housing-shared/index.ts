// Shared housing module: types, API hooks, date/person helpers and UI used by several housing screens.
export * from './types'
export * from './api'
export * from './dates'
export * from './person'
export { PersonCard, ShiftMark } from './PersonCard'
export { BedCard, StayStatusBadge } from './BedCard'
export { RuleCheckView, ViolationList, WarningList, needsReason, formatRule, useRuleText } from './RuleCheckView'
export { StructureSelect, loadSavedSelection, saveSelection, type StructureValue } from './StructureSelect'
