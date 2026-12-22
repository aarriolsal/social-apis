import type { ThreadsSearchPostsResponse } from './types';

// Each tab of the search and tag pages. Since there is no pagination, asking all
// of them and merging is the way to get more threads: about 45 distinct ones
// for a keyword instead of 20.
export const SEARCH_SOURCES = {
  top: { surface: null, recent: false },
  recent: { surface: null, recent: true },
  tag_top: { surface: 'tags', recent: false },
  tag_recent: { surface: 'tags', recent: true },
} as const;

export type SearchSource = keyof typeof SEARCH_SOURCES;
// 'all' merges every source of the page; 'top' and 'recent' ask a single tab.
export type SearchSort = 'all' | 'top' | 'recent';
export const SEARCH_SORTS: SearchSort[] = ['all', 'top', 'recent'];

export type SearchResponses = Partial<Record<SearchSource, ThreadsSearchPostsResponse>>;
