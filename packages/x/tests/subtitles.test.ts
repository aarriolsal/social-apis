import { expect, test } from 'bun:test'
import { joinVtt, parseSubtitleTracks, playlistSegments } from '../src/subtitles'

test('subtitles: tracks of the HLS playlist, their pieces and one WebVTT without X tags', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-MEDIA:NAME="Audio",TYPE=AUDIO,GROUP-ID="audio-32000",URI="/v/1/a.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="en (auto-generated)",DEFAULT=NO,URI="/v/1/s0/b.m3u8",LANGUAGE="en",CHARACTERISTICS="twitter.auto-generated"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Español",URI="/v/1/s1/c.m3u8",LANGUAGE="es"',
  ].join('\n')
  expect(parseSubtitleTracks(master, 'https://video.twimg.com/v/1/pl/m.m3u8?tag=1')).toEqual([
    { language: 'en', name: 'en', auto: true, uri: 'https://video.twimg.com/v/1/s0/b.m3u8' },
    { language: 'es', name: 'Español', auto: false, uri: 'https://video.twimg.com/v/1/s1/c.m3u8' },
  ])
  expect(
    playlistSegments(
      '#EXTM3U\n#EXTINF:13.3,\n/subtitles/1/a.vtt\n#EXTINF:4,\n/subtitles/1/b.vtt\n#EXT-X-ENDLIST',
      'https://video.twimg.com/x',
    ),
  ).toEqual(['https://video.twimg.com/subtitles/1/a.vtt', 'https://video.twimg.com/subtitles/1/b.vtt'])
  expect(
    joinVtt([
      'WEBVTT\n\n00:00:00.120 --> 00:00:04.105\n<X-word-ms ms=260,360 index=1>Will space</X-word-ms>\n',
      'WEBVTT\r\n\r\n00:00:05.000 --> 00:00:06.000\r\nthe answer',
    ]),
  ).toBe('WEBVTT\n\n00:00:00.120 --> 00:00:04.105\nWill space\n\n00:00:05.000 --> 00:00:06.000\nthe answer\n')
})
