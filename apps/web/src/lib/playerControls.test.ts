import { expect, test } from 'bun:test'
import { splitControls } from './playerControls'

const controls = [
  { id: 'sound', important: true },
  { id: 'subtitles', important: false },
  { id: 'download', important: false },
  { id: 'expand', important: true },
  { id: 'fullscreen', important: false },
]
const ids = (list: { id: string }[]) => list.map((control) => control.id)
const sizes = { button: 30, time: 80, fixed: 50 }

test('controls: all in the row while they fit, the time first to go', () => {
  expect(splitControls(controls, 50 + 80 + 5 * 30, sizes)).toEqual({ inline: controls, menu: [], time: true })
  expect(splitControls(controls, 50 + 5 * 30 + 10, sizes)).toEqual({ inline: controls, menu: [], time: false })
})

test('controls: when they do not fit, the not important ones go to the menu, in order', () => {
  // Room for 4: «⋯», the 2 important ones and the first other one.
  const four = splitControls(controls, 50 + 4 * 30, sizes)
  expect(ids(four.inline)).toEqual(['sound', 'subtitles', 'expand'])
  expect(ids(four.menu)).toEqual(['download', 'fullscreen'])
  // Tiny: the important ones stay all the same.
  const tiny = splitControls(controls, 60, sizes)
  expect(ids(tiny.inline)).toEqual(['sound', 'expand'])
  expect(ids(tiny.menu)).toEqual(['subtitles', 'download', 'fullscreen'])
})
