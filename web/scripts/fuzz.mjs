import { randomInt } from 'node:crypto'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string' },
    seed: { type: 'string' },
    path: { type: 'string' },
    list: { type: 'boolean' },
    help: { type: 'boolean' },
  },
})
function number(value, name, min) {
  if (!/^-?\d+$/.test(value) || Number(value) < min || Number(value) > 2147483647)
    throw Error('Invalid --' + name + ' (expected an integer between ' + min + ' and 2147483647)')
  return Number(value)
}
const seed = values.seed === undefined ? randomInt(2147483648) : number(values.seed, 'seed', -2147483648)
const runs = values.runs === undefined ? undefined : number(values.runs, 'runs', 1)
// Load the same TypeScript/JSON modules as the app in process. No dev
// server listener, application plugins, credentials or browser storage.
const server = await createServer({
  configFile: false,
  envDir: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const { targets: regular, probes } = await server.ssrLoadModule('/src/fuzz/targets.ts')
  const targets = { ...regular, ...probes }
  if (values.list || values.help) {
    console.log('npm run fuzz -- [target ...] [--runs N] [--seed N] [--path shrink:path]')
    for (const [label, group] of Object.entries({
      'Default targets': regular,
      'Audit probes (known failures, request by name)': probes,
    })) {
      console.log(label)
      for (const [name, target] of Object.entries(group))
        console.log(name.padEnd(14), String(target.runs).padStart(6), target.description)
    }
  } else {
    const selected = positionals.length ? positionals : Object.keys(regular)
    for (const name of selected)
      if (!Object.hasOwn(targets, name)) throw Error('Unknown target ' + name + '. Try --list.')
    if (
      values.path !== undefined &&
      (values.seed === undefined || selected.length !== 1 || !/^\d+(:\d+)*$/.test(values.path))
    )
      throw Error('--path requires one target, an explicit seed and a numeric path')
    if (values.path !== undefined) for (const step of values.path.split(':')) number(step, 'path', 0)
    console.log('Seed', seed)
    for (const name of selected) {
      const target = targets[name]
      const numRuns = runs ?? target.runs
      const start = performance.now()
      const result = await target.run({
        numRuns,
        seed,
        path: values.path,
        endOnFailure: values.path !== undefined,
      })
      if (!result.numRuns) throw Error('No input at this path. Check the seed, path and generator version.')
      const elapsed = ((performance.now() - start) / 1000).toFixed(2)
      console.log(
        result.failed ? 'FAIL' : 'PASS',
        name,
        result.numRuns + (result.numRuns === 1 ? ' case in ' : ' cases in ') + elapsed + 's',
      )
      if (result.failed) {
        process.exitCode = 1
        console.error(
          'Reduced input (' + result.numShrinks + ' shrinks)',
          JSON.stringify(result.counterexample),
        )
        console.error(
          result.errorInstance instanceof Error
            ? result.errorInstance.message
            : (result.errorInstance ?? 'Generator did not complete'),
        )
        const path = result.counterexamplePath ? ' --path ' + result.counterexamplePath : ''
        console.error(
          'Replay with npm run fuzz -- ' + name + ' --seed=' + seed + ' --runs ' + numRuns + path,
        )
      }
    }
  }
} finally {
  await server.close()
}
