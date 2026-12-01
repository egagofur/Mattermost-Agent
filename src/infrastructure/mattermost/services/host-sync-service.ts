import * as fs from 'fs';
import * as path from 'path';
import { getPackageRoot } from '../../../config/paths';

export type HostId =
  | 'agents'
  | 'gemini'
  | 'claude'
  | 'codex'
  | 'cursor'
  | 'opencode'
  | 'windsurf';

export interface HostSpec {
  id: HostId;
  label: string;
  detectDir: string;
  skillPaths: string[];
  mcpConfig?: {
    path: string;
    format: 'mcpServers-json' | 'opencode-json' | 'codex-toml';
  };
}

export interface HostSyncOptions {
  homeDir?: string;
  packageRoot?: string;
  nodePath?: string;
  forceAll?: boolean;
  dryRun?: boolean;
  hosts?: HostId[];
}

export interface HostSyncResultItem {
  host: HostId;
  label: string;
  detected: boolean;
  skillsSynced: string[];
  mcpUpdated?: string;
  backupCreated?: string;
  skippedReason?: string;
}

export interface HostStatusItem {
  host: HostId;
  label: string;
  detected: boolean;
  skillInstalled: boolean;
  skillPaths: { path: string; exists: boolean }[];
  mcpConfigured: boolean;
  mcpConfigPath?: string;
}

export function getHostSpecs(homeDir: string = process.env.HOME || ''): HostSpec[] {
  return [
    {
      id: 'agents',
      label: 'Shared Agents (~/.agents)',
      detectDir: path.join(homeDir, '.agents'),
      skillPaths: [path.join(homeDir, '.agents', 'skills', 'mattermost-agent', 'SKILL.md')],
    },
    {
      id: 'gemini',
      label: 'Antigravity / Gemini CLI',
      detectDir: path.join(homeDir, '.gemini'),
      skillPaths: [
        path.join(homeDir, '.gemini', 'config', 'skills', 'mattermost-agent', 'SKILL.md'),
        path.join(homeDir, '.gemini', 'antigravity', 'skills', 'mattermost-agent', 'SKILL.md'),
      ],
      mcpConfig: {
        path: path.join(homeDir, '.gemini', 'config', 'mcp_config.json'),
        format: 'mcpServers-json',
      },
    },
    {
      id: 'claude',
      label: 'Claude Code',
      detectDir: path.join(homeDir, '.claude'),
      skillPaths: [path.join(homeDir, '.claude', 'skills', 'mattermost-agent', 'SKILL.md')],
      mcpConfig: {
        path: path.join(homeDir, '.claude.json'),
        format: 'mcpServers-json',
      },
    },
    {
      id: 'codex',
      label: 'OpenAI Codex CLI',
      detectDir: path.join(homeDir, '.codex'),
      skillPaths: [path.join(homeDir, '.codex', 'skills', 'mattermost-agent', 'SKILL.md')],
      mcpConfig: {
        path: path.join(homeDir, '.codex', 'config.toml'),
        format: 'codex-toml',
      },
    },
    {
      id: 'cursor',
      label: 'Cursor IDE',
      detectDir: path.join(homeDir, '.cursor'),
      skillPaths: [path.join(homeDir, '.cursor', 'skills', 'mattermost-agent', 'SKILL.md')],
      mcpConfig: {
        path: path.join(homeDir, '.cursor', 'mcp.json'),
        format: 'mcpServers-json',
      },
    },
    {
      id: 'opencode',
      label: 'OpenCode',
      detectDir: path.join(homeDir, '.config', 'opencode'),
      skillPaths: [path.join(homeDir, '.config', 'opencode', 'skills', 'mattermost-agent', 'SKILL.md')],
      mcpConfig: {
        path: path.join(homeDir, '.config', 'opencode', 'opencode.json'),
        format: 'opencode-json',
      },
    },
    {
      id: 'windsurf',
      label: 'Windsurf IDE',
      detectDir: path.join(homeDir, '.codeium', 'windsurf'),
      skillPaths: [path.join(homeDir, '.codeium', 'windsurf', 'skills', 'mattermost-agent', 'SKILL.md')],
      mcpConfig: {
        path: path.join(homeDir, '.codeium', 'windsurf', 'mcp_config.json'),
        format: 'mcpServers-json',
      },
    },
  ];
}

function createBackup(filePath: string): string {
  const backupPath = `${filePath}.mattermost-backup-${Date.now()}`;
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

function upsertTomlMattermostServer(
  rawToml: string,
  nodePath: string,
  mcpEntryPath: string
): { updated: string; changed: boolean } {
  const escapedNode = nodePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const escapedEntry = mcpEntryPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const block = `[mcp_servers.mattermost]\ncommand = "${escapedNode}"\nargs = [ "${escapedEntry}" ]\n`;

  const sectionRegex = /^\[mcp_servers\.mattermost\][\s\S]*?(?=^\[|(?![\s\S]))/m;
  if (sectionRegex.test(rawToml)) {
    const existing = rawToml.match(sectionRegex)?.[0] || '';
    if (existing.trim() === block.trim()) {
      return { updated: rawToml, changed: false };
    }
    const updated = rawToml.replace(sectionRegex, block);
    return { updated, changed: true };
  }

  const sep = rawToml.length > 0 && !rawToml.endsWith('\n') ? '\n\n' : rawToml.length > 0 ? '\n' : '';
  return { updated: `${rawToml}${sep}${block}`, changed: true };
}

export class HostSyncService {
  private readonly homeDir: string;
  private readonly packageRoot: string;
  private readonly nodePath: string;

  constructor(options: HostSyncOptions = {}) {
    this.homeDir = options.homeDir ?? process.env.HOME ?? '';
    this.packageRoot = options.packageRoot ?? getPackageRoot();
    this.nodePath = options.nodePath ?? process.execPath;
  }

  public getSkillSourcePath(): string {
    return path.join(this.packageRoot, 'skills', 'mattermost-agent', 'SKILL.md');
  }

  public getMcpEntryPath(): string {
    return path.join(this.packageRoot, 'dist', 'mcp', 'index.js');
  }

  public getStatus(hosts?: HostId[]): HostStatusItem[] {
    const specs = getHostSpecs(this.homeDir).filter((s) => !hosts || hosts.includes(s.id));
    return specs.map((spec) => {
      const detected = fs.existsSync(spec.detectDir);
      const skillPaths = spec.skillPaths.map((p) => ({
        path: p,
        exists: fs.existsSync(p),
      }));
      const skillInstalled = skillPaths.some((s) => s.exists);
      let mcpConfigured = false;
      if (spec.mcpConfig && fs.existsSync(spec.mcpConfig.path)) {
        try {
          const raw = fs.readFileSync(spec.mcpConfig.path, 'utf-8');
          if (spec.mcpConfig.format === 'codex-toml') {
            mcpConfigured = /^\[mcp_servers\.mattermost\]/m.test(raw);
          } else {
            const parsed = JSON.parse(raw);
            if (spec.mcpConfig.format === 'opencode-json') {
              mcpConfigured = Boolean(parsed?.mcp?.mattermost);
            } else {
              mcpConfigured = Boolean(parsed?.mcpServers?.mattermost);
            }
          }
        } catch {
          mcpConfigured = false;
        }
      }
      return {
        host: spec.id,
        label: spec.label,
        detected,
        skillInstalled,
        skillPaths,
        mcpConfigured,
        mcpConfigPath: spec.mcpConfig?.path,
      };
    });
  }

  public sync(options: HostSyncOptions = {}): HostSyncResultItem[] {
    const skillSourcePath = this.getSkillSourcePath();
    if (!fs.existsSync(skillSourcePath)) {
      throw new Error(`Canonical SKILL.md not found at: ${skillSourcePath}`);
    }
    const skillContent = fs.readFileSync(skillSourcePath, 'utf-8');
    const mcpEntryPath = this.getMcpEntryPath();
    const specs = getHostSpecs(this.homeDir).filter(
      (s) => !options.hosts || options.hosts.includes(s.id)
    );

    const results: HostSyncResultItem[] = [];

    for (const spec of specs) {
      const detected = fs.existsSync(spec.detectDir);
      if (!detected && !options.forceAll) {
        results.push({
          host: spec.id,
          label: spec.label,
          detected: false,
          skillsSynced: [],
          skippedReason: `Host directory not found (${spec.detectDir})`,
        });
        continue;
      }

      const item: HostSyncResultItem = {
        host: spec.id,
        label: spec.label,
        detected,
        skillsSynced: [],
      };

      for (const targetSkillPath of spec.skillPaths) {
        const existingContent = fs.existsSync(targetSkillPath)
          ? fs.readFileSync(targetSkillPath, 'utf-8')
          : null;
        if (existingContent !== skillContent) {
          if (!options.dryRun) {
            fs.mkdirSync(path.dirname(targetSkillPath), { recursive: true });
            fs.writeFileSync(targetSkillPath, skillContent, 'utf-8');
          }
          item.skillsSynced.push(targetSkillPath);
        }
      }

      if (spec.mcpConfig) {
        const mcpPath = spec.mcpConfig.path;
        if (spec.mcpConfig.format === 'codex-toml') {
          const raw = fs.existsSync(mcpPath) ? fs.readFileSync(mcpPath, 'utf-8') : '';
          const { updated, changed } = upsertTomlMattermostServer(
            raw,
            this.nodePath,
            mcpEntryPath
          );
          if (changed) {
            if (!options.dryRun) {
              if (fs.existsSync(mcpPath)) {
                item.backupCreated = createBackup(mcpPath);
              } else {
                fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
              }
              fs.writeFileSync(mcpPath, updated, 'utf-8');
            }
            item.mcpUpdated = mcpPath;
          }
        } else {
          let parsed: Record<string, any> = {};
          if (fs.existsSync(mcpPath)) {
            const raw = fs.readFileSync(mcpPath, 'utf-8').trim();
            if (raw) {
              parsed = JSON.parse(raw);
            }
          }

          let changed = false;
          if (spec.mcpConfig.format === 'opencode-json') {
            parsed.mcp = parsed.mcp || {};
            const desired = {
              type: 'local',
              enabled: true,
              command: [this.nodePath, mcpEntryPath],
            };
            const prev = parsed.mcp.mattermost;
            if (
              !prev ||
              prev.type !== desired.type ||
              prev.enabled !== desired.enabled ||
              JSON.stringify(prev.command) !== JSON.stringify(desired.command)
            ) {
              parsed.mcp.mattermost = { ...prev, ...desired };
              changed = true;
            }
          } else {
            parsed.mcpServers = parsed.mcpServers || {};
            const prev = parsed.mcpServers.mattermost;
            const desiredCommand = this.nodePath;
            const desiredArgs = [mcpEntryPath];
            if (
              !prev ||
              prev.command !== desiredCommand ||
              JSON.stringify(prev.args) !== JSON.stringify(desiredArgs)
            ) {
              parsed.mcpServers.mattermost = {
                ...prev,
                command: desiredCommand,
                args: desiredArgs,
              };
              changed = true;
            }
          }

          if (changed) {
            if (!options.dryRun) {
              if (fs.existsSync(mcpPath)) {
                item.backupCreated = createBackup(mcpPath);
              } else {
                fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
              }
              fs.writeFileSync(mcpPath, JSON.stringify(parsed, null, 2) + '\n', 'utf-8');
            }
            item.mcpUpdated = mcpPath;
          }
        }
      }

      results.push(item);
    }

    return results;
  }
}
