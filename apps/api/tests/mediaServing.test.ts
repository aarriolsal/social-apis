import { describe, expect, test } from 'bun:test'
import { byteRange, startedStream } from '../src/mediaServing'

const read = async (stream: ReadableStream<Uint8Array>) => new TextDecoder().decode(await new Response(stream).arrayBuffer())

describe('serving a copy', () => {
  test('the part of a file the browser asks for', () => {
    expect(byteRange(undefined, 100)).toBeNull()
    expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
    expect(byteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=50-1000', 100)).toEqual({ start: 50, end: 99 })
    expect(byteRange('bytes=100-', 100)).toBe('unsatisfiable')
    expect(byteRange('bytes=0-1,5-6', 100)).toBeNull()
    expect(byteRange('items=0-1', 100)).toBeNull()
  })

  test('a stream that already started gives every byte', async () => {
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('ab'))
        controller.enqueue(new TextEncoder().encode('cd'))
        controller.close()
      },
    })
    expect(await read(await startedStream(source))).toBe('abcd')
    expect(await read(await startedStream(new ReadableStream({ start: (controller) => controller.close() })))).toBe('')
  })

  test('a storage that fails, fails before the answer starts', async () => {
    const failing = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error('not answering')
      },
    })
    await expect(startedStream(failing)).rejects.toThrow('not answering')
  })
})
