// A video's time as players show it: 0:07, 3:25, 1:02:09.
export const playerTime = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '0:00'
  const whole = Math.floor(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = String(whole % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}
