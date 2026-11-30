import {
  createMockMontage,
  createMockProject,
  linkFor,
  MOCK_PROJECT_ID,
  mockAccount,
  mockBundles,
  mockProjects,
  mockSongs,
  mockTemplates,
  mockTrackUrl,
  mockUsers,
} from './fixtures';

let active = mockAccount;

const empty = { items: [], nextOffset: null };
const invite = { token: 'MOCK01', role: 'contributor' as const };
const systemMedia = {
  items: [
    {
      name: 'onboarding-1',
      mediaId: '00000000-0000-4000-8000-000000000011',
      url: '__MEDIA__/onboarding-1.jpg',
      width: 1080,
      height: 1440,
      captions: {
        ru: 'Everyone leaves the party with their own photos.',
        en: 'Everyone leaves the party with their own photos.',
      },
    },
    {
      name: 'onboarding-2',
      mediaId: '00000000-0000-4000-8000-000000000012',
      url: '__MEDIA__/onboarding-2.jpg',
      width: 1080,
      height: 1440,
      captions: {
        ru: 'All the shots live in one memory.',
        en: 'All the shots live in one memory.',
      },
    },
    {
      name: 'onboarding-3',
      mediaId: '00000000-0000-4000-8000-000000000014',
      url: '__MEDIA__/onboarding-4.jpg',
      width: 1080,
      height: 1440,
      captions: {
        ru: 'Friends add their photos without reminders.',
        en: 'Friends add their photos without reminders.',
      },
    },
    {
      name: 'onboarding-4',
      mediaId: '00000000-0000-4000-8000-000000000015',
      url: '__MEDIA__/onboarding-5.jpg',
      width: 1080,
      height: 1440,
      captions: {
        ru: 'A concert or a wedding becomes a film.',
        en: 'A concert or a wedding becomes a film.',
      },
    },
    {
      name: 'onboarding-5',
      mediaId: '00000000-0000-4000-8000-000000000013',
      url: '__MEDIA__/onboarding-3.jpg',
      width: 1080,
      height: 1440,
      captions: {
        ru: 'The finished film stays with you.',
        en: 'The finished film stays with you.',
      },
    },
  ],
};

const bundleOf = (projectId: string) => mockBundles[projectId];

const findItem = (projectId: string, itemId: string) =>
  bundleOf(projectId)?.gallery.items.find((one) => one.item.id === itemId);

const findMontage = (projectId: string, montageId: string) =>
  bundleOf(projectId)?.montages.find((one) => one.id === montageId);

const findMovie = (projectId: string, movieId: string) =>
  bundleOf(projectId)?.movies.find((one) => one.id === movieId);

export function mockResponse(method: string, path: string, body?: unknown): unknown | undefined {
  const plain = path.split('?')[0] ?? path;
  if (plain === '/health') return { status: 'ok' };
  const url = plain.replace(/^\/v1/, '');
  const payload = (body ?? {}) as Record<string, unknown>;
  const parts = url.split('/').filter(Boolean);

  if (method === 'GET') {
    if (url === '/me') return active;
    if (url === '/dev/users') return mockUsers;
    if (url === '/me/avatar') return { url: null };
    if (url === '/auth/sessions') return empty;
    if (url === '/me/contacts' || url === '/me/contacts/suggestions') return empty;
    if (url === '/me/username/available') return { available: true };
    if (url === '/system/media') return systemMedia;
    if (url === '/songs/library') return { items: mockSongs, nextOffset: null };
    if (url === '/projects') return { items: mockProjects, nextOffset: null };
    if (parts[0] === 'projects' && parts.length === 2) return bundleOf(parts[1] ?? '')?.project;
    if (parts[0] === 'projects' && parts[2] === 'gallery') {
      return bundleOf(parts[1] ?? '')?.gallery ?? { items: [], nextCursor: null };
    }
    if (parts[0] === 'projects' && parts[2] === 'items' && parts[3]) {
      return findItem(parts[1] ?? '', parts[3]);
    }
    if (parts[0] === 'projects' && parts[2] === 'members') {
      return { items: bundleOf(parts[1] ?? '')?.members ?? [], nextOffset: null };
    }
    if (parts[0] === 'projects' && parts[2] === 'labels') {
      return { items: bundleOf(parts[1] ?? '')?.labels ?? [], nextOffset: null };
    }
    if (parts[0] === 'projects' && parts[2] === 'songs') {
      return { items: mockSongs, nextOffset: null };
    }
    if (parts[0] === 'songs' && parts[1]) {
      const found = mockSongs.find((song) => song.id === parts[1]);
      return found ? { ...found, url: mockTrackUrl } : undefined;
    }
    if (parts[0] === 'projects' && parts[2] === 'montage-templates') return mockTemplates;
    if (parts[0] === 'projects' && parts[2] === 'invite') return invite;
    if (parts[0] === 'projects' && parts[2] === 'montages' && parts[3]) {
      return findMontage(parts[1] ?? '', parts[3]);
    }
    if (parts[0] === 'projects' && parts[2] === 'montages') {
      return { items: bundleOf(parts[1] ?? '')?.montages ?? [], nextOffset: null };
    }
    if (parts[0] === 'projects' && parts[2] === 'movies' && parts[3]) {
      return findMovie(parts[1] ?? '', parts[3]);
    }
    if (parts[0] === 'projects' && parts[2] === 'movies') {
      return { items: bundleOf(parts[1] ?? '')?.movies ?? [], nextOffset: null };
    }
    if (parts[0] === 'projects' && parts[2] === 'analyze') {
      return {
        items: (bundleOf(parts[1] ?? '')?.gallery.items ?? []).map((one) => ({
          itemId: one.item.id,
          mediaId: one.item.originalId,
          kind: one.media.kind,
          status: one.item.analysis ? 'done' : 'none',
          error: null,
          analysis: one.item.analysis,
        })),
      };
    }
    return undefined;
  }

  if (method === 'POST') {
    if (url === '/projects') {
      const title = typeof payload.title === 'string' ? payload.title.trim() : '';
      if (!title) return undefined;
      return createMockProject({
        title,
        description: typeof payload.description === 'string' ? payload.description : undefined,
        eventStart:
          typeof payload.eventStart === 'string' ? payload.eventStart : new Date().toISOString(),
        eventEnd: typeof payload.eventEnd === 'string' ? payload.eventEnd : null,
        storageBytes: typeof payload.storageBytes === 'number' ? payload.storageBytes : undefined,
      });
    }
    if (parts[0] === 'projects' && parts[2] === 'download-links') {
      const wanted = Array.isArray(payload.items) ? payload.items : [];
      const items = wanted.flatMap((entry) => {
        if (!entry || typeof entry.itemId !== 'string') return [];
        const link = linkFor(entry.itemId, entry.variant);
        return link ? [link] : [];
      });
      return { items };
    }
    if (parts[0] === 'projects' && parts[2] === 'analyze' && parts[3] === 'preview') {
      const ids = Array.isArray(payload.itemIds) ? payload.itemIds : [];
      return { queued: ids.length, tokens: ids.length };
    }
    if (parts[0] === 'projects' && parts[2] === 'analyze' && parts.length === 3) {
      const ids = Array.isArray(payload.itemIds) ? payload.itemIds : [];
      return { queued: ids.length, tokens: ids.length };
    }
    if (url === '/auth/email/start') {
      const email = typeof payload.email === 'string' ? payload.email : '';
      const registered = email === mockAccount.email || mockUsers.some((user) => user.email === email);
      return { ok: true, code: '123456', registered };
    }
    if (url === '/auth/email/verify') {
      if (payload.code !== '123456') return undefined;
      const email = typeof payload.email === 'string' ? payload.email : active.email;
      active = mockUsers.find((user) => user.email === email) ?? mockAccount;
      return { token: 'mock-token', user: active };
    }
    if (url === '/auth/logout') return { ok: true };
    if (parts[0] === 'auth' && parts[1] === 'sessions' && parts[3] === 'revoke')
      return { ok: true };
    if (url === '/me/push-tokens') return { ok: true };
    if (url === '/invites/app') return { token: invite.token, maxUses: null };
    if (url === '/invites/check') {
      return payload.token === invite.token ? { ok: true } : undefined;
    }
    if (url === '/invites/accept') {
      return payload.token === invite.token ? mockProjects[0] : undefined;
    }
    if (url === '/me/contacts') {
      const bob = mockBundles[MOCK_PROJECT_ID]?.members[1];
      return bob
        ? { id: bob.userId, username: bob.username, name: bob.name, profileMediaId: null }
        : undefined;
    }
    if (parts[0] === 'projects' && parts[2] === 'montages' && parts[4] === 'retry') {
      const found = findMontage(parts[1] ?? '', parts[3] ?? '');
      if (!found) return undefined;
      if (found.status === 'failed') {
        found.status = 'queued';
        found.error = null;
      }
      return found;
    }
    if (parts[0] === 'projects' && parts[2] === 'montages' && parts[3] === 'preview') {
      const bundle = bundleOf(parts[1] ?? '');
      const config = (payload.config ?? {}) as { includeItemIds?: string[] };
      const picked = new Set(config.includeItemIds ?? []);
      const tokens =
        bundle?.gallery.items.filter((one) => picked.has(one.item.id) && one.item.analysis === null)
          .length ?? 0;
      return { problems: [], tokens };
    }
    if (parts[0] === 'projects' && parts[2] === 'montages') {
      const config = (payload.config ?? {}) as {
        targetSeconds: number;
        prompt: string | null;
        dimensions: { width: number; height: number };
        musicIds: string[];
        includeItemIds: string[];
        name?: string | null;
      };
      return createMockMontage(parts[1] ?? '', config, config.name ?? null);
    }
    if (parts[0] === 'projects' && parts[2] === 'contribution') {
      return { status: payload.status ?? 'done' };
    }
    if (parts[0] === 'projects' && parts[2] === 'members') {
      return bundleOf(parts[1] ?? '')?.members[1];
    }
    if (parts[0] === 'projects' && parts[2] === 'labels' && parts[4] === 'items') {
      return { attached: 1 };
    }
    if (parts[0] === 'projects' && parts[2] === 'labels') {
      return bundleOf(parts[1] ?? '')?.labels[0];
    }
    if (parts[0] === 'projects' && parts[2] === 'invite') return invite;
    return { ok: true };
  }

  if (method === 'PATCH') {
    if (parts[0] === 'projects' && parts[2] === 'movies' && parts[3]) {
      const found = findMovie(parts[1] ?? '', parts[3]);
      return found ? { ...found, name: payload.name ?? found.name } : undefined;
    }
    if (parts[0] === 'projects' && parts[2] === 'items' && parts[3]) {
      const found = findItem(parts[1] ?? '', parts[3]);
      return found
        ? { ...found, item: { ...found.item, comment: payload.comment ?? null } }
        : undefined;
    }
    if (parts[0] === 'projects' && parts[2] === 'members' && parts[3]) {
      const found = bundleOf(parts[1] ?? '')?.members.find((one) => one.userId === parts[3]);
      return found ? { ...found, role: payload.role ?? found.role } : undefined;
    }
    return bundleOf(parts[1] ?? '')?.project ?? { ok: true };
  }

  if (method === 'DELETE') return { ok: true };
  return undefined;
}
