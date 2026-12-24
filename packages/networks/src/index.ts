// The networks of the server, in one list: the gateway mounts them, scripts/services.ts
// starts their services, /api/download allows their media servers and the worker keeps
// them up to date, all from here. To add one: `bun run new-network` (docs/ADDING_A_NETWORK.md).
import type { NetworkApi } from '@social-apis/core/server'
import { instagramApi } from '@social-apis/instagram'
import { telegramApi } from '@social-apis/telegram'
import { threadsApi } from '@social-apis/threads'
import { tiktokApi } from '@social-apis/tiktok'
import { xApi } from '@social-apis/x'

export const NETWORK_APIS: NetworkApi[] = [threadsApi, instagramApi, xApi, tiktokApi, telegramApi]
