/**
 * Source-level type gate for the public prop / column-config types (helpers/publicTypes.ts):
 * each public type is held equal to the runtime list that decides what the table accepts, so
 * a key or a value cannot be added on one side and forgotten on the other.
 *
 * - The keys of a `columns` config entry ↔ KNOWN_COLUMN_KEYS (the dev-only unknown-key guard).
 * - `DataTableEditorType` ↔ EDITOR_KINDS (the editor values the column builders accept).
 * - The built-in filter / sort names ↔ table-core 9's own `BuiltInFilterFn` / `BuiltInSortFn`.
 *   (tests/columnRules.test.ts pins the same lists to the runtime `filterFns` / `sortFns` maps.)
 */
import type { BuiltInFilterFn, BuiltInSortFn } from '@tanstack/table-core';
import type { DataTableColumnConfig, DataTableEditorType } from '../../src/helpers/publicTypes';
import type { EditorKind, KNOWN_COLUMN_KEYS } from '../../src/helpers/columnDefUtils';
import type { FILTER_FN_NAMES, SORTING_FN_NAMES } from '../../src/helpers/columnRuleUtils';
import type { Expect, Same } from './assert';

// Every key any `columns` entry may carry, read off the config union itself (each member's own
// keys, distributed), so a key added to or dropped from a leaf or a group member moves this side.
type AllKeys<T> = T extends unknown ? keyof T : never;
type ConfigKeys = AllKeys<DataTableColumnConfig>;
type KnownKeys = typeof KNOWN_COLUMN_KEYS extends ReadonlySet<infer K> ? K : never;

export type PublicTypesSourceAssertions = [
  // The config type and the runtime unknown-key guard name the same keys.
  Expect<Same<ConfigKeys, KnownKeys>>,
  // The closed editor union is exactly what the column builders accept.
  Expect<Same<DataTableEditorType, EditorKind>>,
  // The built-in rule-name lists are exactly table-core 9's built-ins.
  Expect<Same<(typeof FILTER_FN_NAMES)[number], BuiltInFilterFn>>,
  Expect<Same<(typeof SORTING_FN_NAMES)[number], BuiltInSortFn>>,
];
