// What Telegram gives logged out: HTML pages (t.me/<name>, t.me/s/<name>, widgets). The
// API's ?raw=1 returns them as they came, with the address they came from.
export type TelegramPage = {
  // Where Telegram answered from (after redirects).
  url: string
  html: string
}
