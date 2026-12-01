import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HostSyncService } from '../src/infrastructure/mattermost/services/host-sync-service';

describe('HostSyncService', () => {
  let tempHome: string;
  let tempPkg: string;

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-host-home-'));
    tempPkg = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-host-pkg-'));

    fs.mkdirSync(path.join(tempPkg, 'skills', 'mattermost-agent'), { recursive: true });
    fs.writeFileSync(
      path.join(tempPkg, 'skills', 'mattermost-agent', 'SKILL.md'),
      '# Mattermost Agent Skill\nTest skill content\n',
      'utf-8'
    );
    fs.mkdirSync(path.join(tempPkg, 'dist', 'mcp'), { recursive: true });
    fs.writeFileSync(path.join(tempPkg, 'dist', 'mcp', 'index.js'), '// mcp entry\n', 'utf-8');
  });

  afterEach(() => {
    fs.rmSync(tempHome, { recursive: true, force: true });
    fs.rmSync(tempPkg, { recursive: true, force: true });
  });

  it('syncs SKILL.md and MCP configs for detected hosts without clobbering existing servers', () => {
    // Create detected host dirs + pre-existing configs
    fs.mkdirSync(path.join(tempHome, '.agents'), { recursive: true });
    fs.mkdirSync(path.join(tempHome, '.gemini', 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(tempHome, '.gemini', 'config', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { other: { command: 'npx', args: ['other'] } } }, null, 2)
    );

    fs.mkdirSync(path.join(tempHome, '.codex'), { recursive: true });
    fs.writeFileSync(
      path.join(tempHome, '.codex', 'config.toml'),
      '[mcp_servers.context7]\ncommand = "npx"\nargs = [ "-y", "ctx7" ]\n'
    );

    fs.mkdirSync(path.join(tempHome, '.config', 'opencode'), { recursive: true });
    fs.writeFileSync(
      path.join(tempHome, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({ mcp: { semble: { type: 'local', enabled: true, command: ['semble'] } } }, null, 2)
    );

    const service = new HostSyncService({
      homeDir: tempHome,
      packageRoot: tempPkg,
      nodePath: '/usr/local/bin/node',
    });

    const results = service.sync();
    const geminiRes = results.find((r) => r.host === 'gemini');
    const codexRes = results.find((r) => r.host === 'codex');
    const opencodeRes = results.find((r) => r.host === 'opencode');
    const cursorRes = results.find((r) => r.host === 'cursor');

    expect(geminiRes?.skillsSynced.length).toBe(2);
    expect(geminiRes?.mcpUpdated).toBeDefined();
    expect(geminiRes?.backupCreated).toBeDefined();

    expect(codexRes?.skillsSynced.length).toBe(1);
    expect(codexRes?.mcpUpdated).toBeDefined();

    expect(opencodeRes?.skillsSynced.length).toBe(1);
    expect(opencodeRes?.mcpUpdated).toBeDefined();

    // Cursor dir was not created, so skipped
    expect(cursorRes?.detected).toBe(false);
    expect(cursorRes?.skippedReason).toBeDefined();

    // Verify existing entries preserved
    const geminiJson = JSON.parse(
      fs.readFileSync(path.join(tempHome, '.gemini', 'config', 'mcp_config.json'), 'utf-8')
    );
    expect(geminiJson.mcpServers.other).toBeDefined();
    expect(geminiJson.mcpServers.mattermost.command).toBe('/usr/local/bin/node');

    const codexToml = fs.readFileSync(path.join(tempHome, '.codex', 'config.toml'), 'utf-8');
    expect(codexToml).toContain('[mcp_servers.context7]');
    expect(codexToml).toContain('[mcp_servers.mattermost]');

    const opencodeJson = JSON.parse(
      fs.readFileSync(path.join(tempHome, '.config', 'opencode', 'opencode.json'), 'utf-8')
    );
    expect(opencodeJson.mcp.semble).toBeDefined();
    expect(opencodeJson.mcp.mattermost.command).toEqual([
      '/usr/local/bin/node',
      path.join(tempPkg, 'dist', 'mcp', 'index.js'),
    ]);

    // Status check
    const statuses = service.getStatus(['gemini', 'codex', 'opencode', 'agents']);
    expect(statuses.every((s) => s.skillInstalled)).toBe(true);
    expect(statuses.filter((s) => s.mcpConfigPath).every((s) => s.mcpConfigured)).toBe(true);
  });
});
