import { Hono, type Context } from 'hono';
import {
  fetchPost,
  fetchPostParents,
  fetchPostRelated,
  fetchPostReplies,
  fetchSearchPosts,
  fetchSearchProfiles,
  fetchTag,
  fetchTagProfiles,
  fetchTagThreads,
  fetchUserInterests,
  fetchUserLinks,
  fetchUserMedia,
  fetchUserProfile,
  fetchUserProfileThreads,
  fetchUserReplies,
  fetchUserReposts,
  toPostId,
} from './fetch';
import {
  mapPostParents,
  mapPostRelated,
  mapPostReplies,
  mapPostResponse,
  mapSearchPosts,
  mapSearchProfiles,
  mapTagProfiles,
  mapUserInterests,
  mapUserLinks,
  mapUserMedia,
  mapUserReplies,
  mapUserReposts,
  mapUserThreads,
} from './map';

// Mounted by the API server under /api/threads.
export const threadsRoutes = new Hono();

const wantsRaw = (context: Context) => ['1', 'true'].includes(context.req.query('raw') ?? '');

// Sends `data` as JSON, or a 404 when Threads had nothing for that id.
const respond = (context: Context, data: unknown, notFoundMessage: string) => {
  if (data == null) return context.json({ error: notFoundMessage }, 404);
  return context.json(data);
};

// Like `respond`, but maps the Threads response to a compact shape unless `?raw=1`.
const respondMapped = <T>(
  context: Context,
  data: T | null,
  map: (data: T) => unknown,
  notFoundMessage: string
) => respond(context, data == null || wantsRaw(context) ? data : map(data), notFoundMessage);

// ---------------------------------------------------------------- users

// User profile by username
threadsRoutes.get('/users', async (context) => {
  const userName = context.req.query('userName');
  if (!userName) return context.json({ error: 'Missing userName' }, 400);

  const data = await fetchUserProfile({ userName });
  return respond(context, data, 'User not found');
});

// User profile by id
threadsRoutes.get('/users/:userId', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserProfile({ userId });
  return respond(context, data, 'User not found');
});

// The user's threads (the "Threads" tab)
threadsRoutes.get('/users/:userId/threads', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserProfileThreads({ userId });
  return respondMapped(context, data, (response) => mapUserThreads({ userId, response }), 'User not found');
});

// The replies the user has posted (the "Replies" tab)
threadsRoutes.get('/users/:userId/replies', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserReplies({ userId });
  return respondMapped(context, data, (response) => mapUserReplies({ userId, response }), 'User not found');
});

// The user's posts with photos or videos (the "Media" tab)
threadsRoutes.get('/users/:userId/media', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserMedia({ userId });
  return respondMapped(context, data, (response) => mapUserMedia({ userId, response }), 'User not found');
});

// The threads the user has reposted (the "Reposts" tab)
threadsRoutes.get('/users/:userId/reposts', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserReposts({ userId });
  return respondMapped(context, data, (response) => mapUserReposts({ userId, response }), 'User not found');
});

// Topics the user shows on their profile
threadsRoutes.get('/users/:userId/interests', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserInterests({ userId });
  return respondMapped(context, data, mapUserInterests, 'User not found');
});

// Links in the user's bio
threadsRoutes.get('/users/:userId/links', async (context) => {
  const userId = context.req.param('userId');

  const data = await fetchUserLinks({ userId });
  return respondMapped(context, data, mapUserLinks, 'User not found');
});

// ---------------------------------------------------------------- posts

// Posts accept a numeric id or the code from their URL (/@user/post/<code>).
const postIdParam = (context: Context) => toPostId(context.req.param('postId') ?? '');
const invalidPost = (context: Context) => context.json({ error: 'Invalid post id or code' }, 400);

// A single post
threadsRoutes.get('/posts/:postId', async (context) => {
  const postId = postIdParam(context);
  if (!postId) return invalidPost(context);

  const data = await fetchPost({ postId });
  return respondMapped(context, data, mapPostResponse, 'Post not found');
});

// Replies to a post
threadsRoutes.get('/posts/:postId/replies', async (context) => {
  const postId = postIdParam(context);
  if (!postId) return invalidPost(context);

  const data = await fetchPostReplies({ postId });
  return respondMapped(context, data, (response) => mapPostReplies({ postId, response }), 'Post not found');
});

// The posts above a reply, from the root post to its direct parent
threadsRoutes.get('/posts/:postId/parents', async (context) => {
  const postId = postIdParam(context);
  if (!postId) return invalidPost(context);

  const data = await fetchPostParents({ postId });
  return respondMapped(context, data, (response) => mapPostParents({ postId, response }), 'Post not found');
});

// Threads related to a post (shown to logged-out visitors)
threadsRoutes.get('/posts/:postId/related', async (context) => {
  const postId = postIdParam(context);
  if (!postId) return invalidPost(context);

  const data = await fetchPostRelated({ postId });
  return respondMapped(context, data, (response) => mapPostRelated({ postId, response }), 'Post not found');
});

// ---------------------------------------------------------------- search

// Threads matching a keyword (https://www.threads.com/search?q=...)
threadsRoutes.get('/search', async (context) => {
  const query = context.req.query('q')?.trim();
  if (!query) return context.json({ error: 'Missing q' }, 400);

  const data = await fetchSearchPosts({ query });
  return respondMapped(context, data, (response) => mapSearchPosts({ query, response }), 'Not found');
});

// Profiles matching a keyword
threadsRoutes.get('/search/users', async (context) => {
  const query = context.req.query('q')?.trim();
  if (!query) return context.json({ error: 'Missing q' }, 400);

  const data = await fetchSearchProfiles({ query });
  return respondMapped(context, data, (response) => mapSearchProfiles({ query, response }), 'Not found');
});

// ---------------------------------------------------------------- tags

// A hashtag page (https://www.threads.com/tag/:tag): thread counts and top threads
threadsRoutes.get('/tags/:tag', async (context) => {
  const tag = context.req.param('tag');

  const data = wantsRaw(context) ? await fetchTagThreads({ tag }) : await fetchTag({ tag });
  return context.json(data);
});

// Profiles related to a hashtag (the "Profiles" tab of the tag page)
threadsRoutes.get('/tags/:tag/profiles', async (context) => {
  const tag = context.req.param('tag');

  const response = await fetchTagProfiles({ tag });
  return context.json(wantsRaw(context) ? response : mapTagProfiles({ tag, response }));
});
