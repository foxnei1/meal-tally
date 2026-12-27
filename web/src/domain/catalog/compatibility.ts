import * as v from 'valibot'
import { sha256 } from './generated'

// Reviewed upgrades only. A new catalog must opt in after verifying the old
// ingredient IDs, units, yields, nutrition and all previously valid portions.
// m1a.2 changes descriptions and offers a fallback for otherwise blocked snacks.
const predecessors: Record<string, string[]> = {
  b43109d72352f26ceef0f696d930aee9ac0759dc80b3577919e317ced01ea864: [
    '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec',
  ],
}

// Plan and snapshot identifiers must agree on publish. Keep the original
// quantities and revisions, including when restoring an older backup.
export const readableCatalog = v.picklist([sha256, ...(predecessors[sha256] ?? [])])
export const storedCatalog = v.pipe(
  readableCatalog,
  v.transform(() => sha256),
)
