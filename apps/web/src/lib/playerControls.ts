// How a video player's buttons share its controls row: all of them in it when they fit; when
// not, the important ones stay and the others go to its «⋯» menu (the first declared stay out of
// it while there's room). The time goes first, before any button.

// What each thing takes in the row, in pixels (a button and the gap after it; the time; the
// row's padding and the play button, always there).
export type ControlSizes = { button: number; time: number; fixed: number }
export const CONTROL_SIZES: ControlSizes = { button: 34, time: 84, fixed: 54 }

export const splitControls = <T extends { important: boolean }>(controls: T[], width: number, sizes: ControlSizes = CONTROL_SIZES) => {
  const room = (withTime: boolean) => Math.floor((width - sizes.fixed - (withTime ? sizes.time : 0)) / sizes.button)
  if (controls.length <= room(true)) return { inline: controls, menu: [] as T[], time: true }
  if (controls.length <= room(false)) return { inline: controls, menu: [] as T[], time: false }
  // One place for «⋯»; the important ones always stay, even when they don't quite fit.
  let spare = room(false) - 1 - controls.filter((control) => control.important).length
  const inline: T[] = []
  const menu: T[] = []
  for (const control of controls) {
    if (control.important) inline.push(control)
    else if (spare > 0) {
      inline.push(control)
      spare--
    } else menu.push(control)
  }
  return { inline, menu, time: false }
}
