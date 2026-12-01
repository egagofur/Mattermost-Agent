import * as fs from 'fs';
import * as path from 'path';

export interface ProfileConfig {
  name: string;
  url: string;
  provider: 'api' | 'playwright';
  token?: string;
  teamId?: string;
  teamName?: string;
  defaultFrom?: string;
  browserProfileDir: string;
  createdAt: string;
  updatedAt: string;
}

export interface AddProfileInput {
  name: string;
  url: string;
  provider?: 'api' | 'playwright';
  token?: string;
  teamId?: string;
  teamName?: string;
  defaultFrom?: string;
  setActive?: boolean;
}

const PROFILE_NAME_REGEX = /^[a-zA-Z0-9_-]+$/;

export class ProfileManager {
  private readonly baseDir: string;
  private readonly profilesDir: string;
  private readonly activeFile: string;

  constructor(homeDir: string = process.env.HOME || '') {
    this.baseDir = path.join(homeDir, '.mattermost');
    this.profilesDir = path.join(this.baseDir, 'profiles');
    this.activeFile = path.join(this.baseDir, 'active-profile');
  }

  private validateName(name: string): void {
    if (!name || !PROFILE_NAME_REGEX.test(name)) {
      throw new Error(
        `Invalid profile name '${name}'. Use only letters, numbers, hyphens, and underscores.`
      );
    }
  }

  public getProfileDir(name: string): string {
    this.validateName(name);
    return path.join(this.profilesDir, name);
  }

  public getActiveProfileName(): string | undefined {
    if (!fs.existsSync(this.activeFile)) return undefined;
    const raw = fs.readFileSync(this.activeFile, 'utf-8').trim();
    return raw || undefined;
  }

  public getProfile(name: string): ProfileConfig | undefined {
    this.validateName(name);
    const configPath = path.join(this.getProfileDir(name), 'config.json');
    if (!fs.existsSync(configPath)) return undefined;
    return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as ProfileConfig;
  }

  public addProfile(input: AddProfileInput): ProfileConfig {
    this.validateName(input.name);
    const profileDir = this.getProfileDir(input.name);
    const browserDir = path.join(profileDir, 'browser');
    fs.mkdirSync(browserDir, { recursive: true });

    const existing = this.getProfile(input.name);
    const now = new Date().toISOString();
    const provider: 'api' | 'playwright' =
      input.provider || (input.token ? 'api' : 'playwright');

    const config: ProfileConfig = {
      name: input.name,
      url: input.url.replace(/\/+$/, ''),
      provider,
      token: input.token,
      teamId: input.teamId,
      teamName: input.teamName,
      defaultFrom: input.defaultFrom,
      browserProfileDir: browserDir,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    fs.writeFileSync(
      path.join(profileDir, 'config.json'),
      JSON.stringify(config, null, 2) + '\n',
      'utf-8'
    );

    if (input.setActive || !this.getActiveProfileName()) {
      this.useProfile(input.name);
    }

    return config;
  }

  public listProfiles(): { profiles: ProfileConfig[]; activeProfile?: string } {
    const activeProfile = this.getActiveProfileName();
    if (!fs.existsSync(this.profilesDir)) {
      return { profiles: [], activeProfile };
    }

    const entries = fs.readdirSync(this.profilesDir, { withFileTypes: true });
    const profiles: ProfileConfig[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const cfg = this.getProfile(entry.name);
      if (cfg) profiles.push(cfg);
    }
    profiles.sort((a, b) => a.name.localeCompare(b.name));
    return { profiles, activeProfile };
  }

  public useProfile(name: string): ProfileConfig {
    const profile = this.getProfile(name);
    if (!profile) {
      throw new Error(`Profile '${name}' does not exist. Run 'mattermost profile list' to see available profiles.`);
    }
    fs.mkdirSync(this.baseDir, { recursive: true });
    fs.writeFileSync(this.activeFile, `${name}\n`, 'utf-8');
    return profile;
  }

  public removeProfile(name: string): boolean {
    this.validateName(name);
    const profileDir = this.getProfileDir(name);
    if (!fs.existsSync(profileDir)) return false;

    fs.rmSync(profileDir, { recursive: true, force: true });
    if (this.getActiveProfileName() === name && fs.existsSync(this.activeFile)) {
      fs.unlinkSync(this.activeFile);
    }
    return true;
  }

  public resolveProfileEnv(profileName?: string): Record<string, string | undefined> {
    const targetName = profileName || this.getActiveProfileName();
    if (!targetName) return {};

    const profile = this.getProfile(targetName);
    if (!profile) {
      if (profileName) {
        throw new Error(`Profile '${profileName}' was not found.`);
      }
      return {};
    }

    const channelsYml = path.join(this.getProfileDir(targetName), 'channels.yml');
    return {
      MATTERMOST_URL: profile.url,
      MATTERMOST_PROVIDER: profile.provider,
      MATTERMOST_TOKEN: profile.token,
      MATTERMOST_TEAM_ID: profile.teamId,
      MATTERMOST_TEAM_NAME: profile.teamName,
      MATTERMOST_DEFAULT_FROM: profile.defaultFrom,
      MATTERMOST_BROWSER_PROFILE_DIR: profile.browserProfileDir,
      ...(fs.existsSync(channelsYml) ? { MATTERMOST_CHANNELS_CONFIG: channelsYml } : {}),
    };
  }
}
