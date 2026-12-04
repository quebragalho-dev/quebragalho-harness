/** Committed install icon dimensions and the generator's SVG crop and safe-zone scale. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import {
  APP_ICON_VARIANTS, ICON_OUTPUT_DIRECTORY, MASKABLE_ARTWORK_SCALE, TILE_SOURCE,
  faviconDocument, maskableDocument, roundedDocument, tileDocument,
} from '../scripts/render-app-icons.ts'
import { pngSize } from './png-size.ts'

describe('web install icons', () => {
  it('renders the QG tile with a dark square background and rounded launcher corners', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    const sample = async (svg: string, x: number, y: number) => {
      const { data, info } = await sharp(Buffer.from(svg)).resize(256, 256).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const offset = (y * info.width + x) * 4
      return [...data.subarray(offset, offset + 4)]
    }
    expect(await sample(tileDocument(source), 0, 0)).toEqual([5, 5, 5, 255])
    expect((await sample(roundedDocument(source), 0, 0))[3]).toBe(0)
  })

  it('ships both favicons from the rounded source tile', async () => {
    const expected = `${await faviconDocument(await readFile(TILE_SOURCE, 'utf8'))}\n`
    for (const file of ['favicon.svg', 'favicon-dark.svg']) {
      expect(await readFile(join(ICON_OUTPUT_DIRECTORY, file), 'utf8')).toBe(expected)
    }
  })

  it('ships every declared variant at its declared edge', async () => {
    for (const variant of APP_ICON_VARIANTS) {
      expect(pngSize(await readFile(join(ICON_OUTPUT_DIRECTORY, variant.file))))
        .toEqual([variant.size, variant.size])
    }
  })

  it('crops the desktop shadow and scales only the maskable artwork', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    const tile = tileDocument(source)
    const maskable = maskableDocument(source)
    expect(tile).toContain('viewBox="40 32 1024 1024"')
    expect(tile).not.toContain('<g filter="url(#filter0_d_1637_371)">')
    expect(tile).not.toContain(`scale(${MASKABLE_ARTWORK_SCALE})`)
    expect(tile).toContain('<g id="tile-artwork">')
    expect(tile).toContain('fill="#050505"')
    expect(tile).toContain(source.match(/<defs>[\s\S]*<\/defs>/u)![0])
    expect(maskable).toContain(`transform="translate(552 544) scale(${MASKABLE_ARTWORK_SCALE}) translate(-552 -544)"`)
  })

  it('rounds the full tile with the macOS corner geometry and unscaled artwork', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    const rounded = roundedDocument(source)
    const macos = await readFile(new URL('../../desktop/resources/icon-macos.svg', import.meta.url), 'utf8')
    expect(rounded).toContain('viewBox="40 32 1024 1024"')
    expect(rounded).toContain('<g clip-path="url(#install-tile-clip)">')
    expect(rounded).toContain('<clipPath id="install-tile-clip"><rect x="40" y="32" width="1024" height="1024" rx="230"/></clipPath>')
    expect(rounded).not.toContain('<g filter="url(#filter0_d_1637_371)">')
    expect(rounded).not.toContain(`scale(${MASKABLE_ARTWORK_SCALE})`)
    expect(rounded).toContain('fill="#050505"')
    expect(rounded).toContain('<g id="tile-artwork">')
    const corner = rounded.match(/<clipPath\b[^>]*><rect\b[^>]*\brx="([^"]+)"/u)![1]
    const tileRects = [...macos.matchAll(/<rect\b[^>]*\bwidth="1024"[^>]*\bheight="1024"[^>]*>/gu)]
    expect(tileRects).toHaveLength(1)
    expect(tileRects[0]![0].match(/\brx="([^"]+)"/u)?.[1]).toBe(corner)
  })

  it('clips the tile when another group precedes it', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    const precedingGroup = '<g><rect width="1" height="1"/></g>'
    const rounded = roundedDocument(source.replace(
      '<g filter="url(#filter0_d_1637_371)">',
      `${precedingGroup}<g filter="url(#filter0_d_1637_371)">`,
    ))
    expect(rounded).toContain(`${precedingGroup}<g clip-path="url(#install-tile-clip)">`)
  })

  it('preserves attributes on the source definitions', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    expect(roundedDocument(source.replace('<defs>', '<defs id="tile-definitions">')))
      .toContain('<defs id="tile-definitions"><clipPath id="install-tile-clip">')
  })

  it('rejects a source without the definitions needed by the rounded tile', async () => {
    const source = await readFile(TILE_SOURCE, 'utf8')
    expect(() => roundedDocument(source.replace(/<defs>[\s\S]*<\/defs>/u, '')))
      .toThrow(/no definitions element/)
  })

  it('rejects non-PNG bytes and incomplete image headers', () => {
    expect(() => pngSize(Buffer.from('<svg/>'))).toThrow(/PNG IHDR/)
    expect(() => pngSize(Buffer.alloc(33))).toThrow(/PNG IHDR/)
  })

  it('fails loudly on a source without the tile it transforms', () => {
    expect(() => tileDocument('')).toThrow(/no root element/)
    expect(() => tileDocument('<svg></svg>')).toThrow(/no shadowed tile group/)
    expect(() => maskableDocument('<svg><g filter="url(#filter0_d_1637_371)"></g></svg>'))
      .toThrow(/no artwork group/)
  })
})
