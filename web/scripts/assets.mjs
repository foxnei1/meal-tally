import { mkdir, copyFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const dir = new URL('../public/cove/', import.meta.url)
const source = new URL('../../docs/design/assets/', import.meta.url)
const catalog = JSON.parse(
  await readFile(new URL('../../reference/python/catalog.json', import.meta.url), 'utf8'),
)
const originals = { greek: 'greek-chicken', lentil: 'lentil-salad', oat_snack: 'banana-parfait' }

await mkdir(new URL('thumb/', dir), { recursive: true })
for (const file of ['manrope.woff2', 'manrope-OFL.txt'])
  await copyFile(new URL(file, source), new URL(file, dir))

for (const id of Object.keys(catalog.meals)) {
  const file = id + '.webp'
  const photo = fileURLToPath(new URL(file, dir))
  if (originals[id]) {
    await sharp(fileURLToPath(new URL(originals[id] + '.png', source)))
      .resize({ width: 960, withoutEnlargement: true })
      .webp({ quality: 84 })
      .toFile(photo)
  } else {
    await copyFile(new URL('../assets/meals/' + file, import.meta.url), photo)
  }
  await sharp(photo)
    .resize(192, 192)
    .webp({ quality: 78 })
    .toFile(fileURLToPath(new URL('thumb/' + file, dir)))
}
