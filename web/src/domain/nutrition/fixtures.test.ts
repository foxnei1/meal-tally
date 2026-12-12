import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { catalog, sha256, version } from '../catalog/generated'
import { preview } from './schedule'
import { calibrate } from './calibration'
import { solve } from './household'

const fixtures = resolve('../reference/python/tests/fixtures')
const load = (file: string) => readFileSync(resolve(fixtures, file), 'utf8')
const manifest = JSON.parse(load('manifest.json'))
it('uses precisely the versioned Python food catalog', () => {
  const raw = load(manifest.catalog.path)
  expect(manifest.format_version).toBe(1)
  expect(Object.keys(manifest.cases)).toHaveLength(39)
  expect(sha256).toBe(createHash('sha256').update(raw.replaceAll('\r\n', '\n')).digest('hex'))
  expect(sha256).toBe(manifest.catalog.sha256_lf)
  expect(version).toBe(manifest.catalog.version)
  expect(catalog).toStrictEqual(JSON.parse(raw))
})
describe('Python parity', () => {
  for (const [id, operation] of Object.entries(manifest.cases)) {
    it(id, () => {
      const { input, expected } = JSON.parse(load(id + '.json'))
      const original = structuredClone(input)
      const stop = input.interrupt_before
      let result
      switch (operation) {
        case 'preview':
          result = preview(input.week)
          break
        case 'calibrate':
          result = calibrate(input)
          break
        case 'solve':
          result = solve(
            input.catalog ?? catalog,
            input.week,
            (name, day) => stop?.member === name && stop.day === day,
          )
          break
        default:
          throw Error('Unrecognized fixture operation in ' + id)
      }
      expect(result).toStrictEqual(expected)
      expect(input).toStrictEqual(original)
    })
  }
})
