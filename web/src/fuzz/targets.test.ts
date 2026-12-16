import { it } from 'vitest'
import { targets } from './targets'

const seed = 20261215
it.each(Object.entries(targets))(
  'fuzz smoke test for %s',
  async (name, target) => {
    const numRuns = Math.max(2, Math.ceil(target.runs / 25))
    const result = await target.run({ seed, numRuns })
    if (result.failed) {
      const path = result.counterexamplePath ? ' --path ' + result.counterexamplePath : ''
      throw new Error(
        'Reduced input ' +
          JSON.stringify(result.counterexample) +
          '\nReplay with npm run fuzz -- ' +
          name +
          ' --seed ' +
          seed +
          ' --runs ' +
          numRuns +
          path,
        { cause: result.errorInstance },
      )
    }
  },
  30000,
)
