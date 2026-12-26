// CSS variables in a `style` (`--network`, `--progress`…): React's types only list the
// standard properties, so they're added here for every component instead of a cast in each.
import 'react'

declare module 'react' {
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined
  }
}
