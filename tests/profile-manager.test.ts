import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ProfileManager } from '../src/infrastructure/mattermost/services/profile-manager';

describe('ProfileManager (#10)', () => {
  let tempHome: string;
  let pm: ProfileManager;

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-profile-home-'));
    pm = new ProfileManager(tempHome);
  });

  afterEach(() => {
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('adds, lists, switches, and removes profiles with isolated browser directories', () => {
    const work = pm.addProfile({
      name: 'work',
      url: 'https://mm.work.com/',
      provider: 'playwright',
      defaultFrom: 'AI Agent',
    });
    expect(work.url).toBe('https://mm.work.com');
    expect(work.browserProfileDir).toBe(path.join(tempHome, '.mattermost', 'profiles', 'work', 'browser'));
    expect(fs.existsSync(work.browserProfileDir)).toBe(true);
    expect(pm.getActiveProfileName()).toBe('work'); // First profile auto-activated

    const community = pm.addProfile({
      name: 'community',
      url: 'https://community.mattermost.com',
      token: 'pat_123',
    });
    expect(community.provider).toBe('api');

    const { profiles, activeProfile } = pm.listProfiles();
    expect(profiles.map((p) => p.name)).toEqual(['community', 'work']);
    expect(activeProfile).toBe('work');

    pm.useProfile('community');
    expect(pm.getActiveProfileName()).toBe('community');

    const env = pm.resolveProfileEnv();
    expect(env.MATTERMOST_URL).toBe('https://community.mattermost.com');
    expect(env.MATTERMOST_PROVIDER).toBe('api');
    expect(env.MATTERMOST_TOKEN).toBe('pat_123');

    const workEnv = pm.resolveProfileEnv('work');
    expect(workEnv.MATTERMOST_URL).toBe('https://mm.work.com');
    expect(workEnv.MATTERMOST_PROVIDER).toBe('playwright');

    expect(pm.removeProfile('community')).toBe(true);
    expect(pm.getActiveProfileName()).toBeUndefined();
    expect(pm.getProfile('community')).toBeUndefined();
  });

  it('rejects invalid profile names and missing profiles', () => {
    expect(() => pm.addProfile({ name: 'bad/name', url: 'https://mm.test' })).toThrow();
    expect(() => pm.useProfile('missing')).toThrow();
    expect(() => pm.resolveProfileEnv('missing')).toThrow();
  });
});
