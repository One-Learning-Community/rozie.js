/**
 * Source-level type gate for the labels module: the English defaults the table resolves
 * (`ResolvedLabels`, inferred from DEFAULT_LABELS) are exactly the public `DataTableLabels`
 * shape, so a key or signature cannot drift between the runtime defaults and the type
 * consumers program against.
 */
import type { DataTableLabels, ResolvedLabels } from '../../src/helpers/labels';
import type { Expect, Same } from './assert';

export type LabelsSourceAssertions = [Expect<Same<ResolvedLabels, DataTableLabels>>];
