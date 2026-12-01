import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SendMessageActionSchema, ReplyToMessageActionSchema } from '../src/application/mattermost/dto/action-schemas';
import { MattermostApiClient } from '../src/infrastructure/mattermost/api/client';
import { MattermostAutomationService } from '../src/application/mattermost/services/automation-service';
import { MattermostProvider } from '../src/domain/mattermost/providers/mattermost-provider.interface';
import { MattermostValidationError } from '../src/domain/mattermost/errors';

describe('File & Image Attachment Upload (#9)', () => {
  let tempDir: string;
  let sampleFile: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-upload-test-'));
    sampleFile = path.join(tempDir, 'report.txt');
    fs.writeFileSync(sampleFile, 'hello attachment', 'utf-8');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('validates files array in SendMessageActionSchema and ReplyToMessageActionSchema', () => {
    const sendRes = SendMessageActionSchema.parse({
      action: 'send_message',
      channel: 'town-square',
      message: 'See attached',
      files: [sampleFile],
    });
    expect(sendRes.files).toEqual([sampleFile]);

    const replyRes = ReplyToMessageActionSchema.parse({
      action: 'reply_to_message',
      channel: 'town-square',
      rootId: 'post_123',
      message: 'Reply with file',
      files: [sampleFile],
    });
    expect(replyRes.files).toEqual([sampleFile]);
  });

  it('throws MattermostValidationError when attachment file does not exist', async () => {
    const mockProvider = {
      getChannel: vi.fn().mockResolvedValue({ id: 'chan_1', name: 'town-square', displayName: 'Town Square', type: 'O' }),
      sendMessage: vi.fn(),
    } as unknown as MattermostProvider;

    const service = new MattermostAutomationService({
      provider: mockProvider,
      config: {
        MATTERMOST_URL: 'https://mm.example.com',
        MATTERMOST_PROVIDER: 'api',
        MATTERMOST_TOKEN: 'tok',
        MATTERMOST_BROWSER_PROFILE_DIR: tempDir,
        MATTERMOST_HEADLESS: true,
        LOG_LEVEL: 'error',
      },
    });

    await expect(
      service.sendMessage({
        channel: 'chan_1234567890123456789012',
        message: 'Missing file',
        files: [path.join(tempDir, 'does-not-exist.png')],
      })
    ).rejects.toThrow(MattermostValidationError);
  });

  it('forwards validated file paths to provider.sendMessage', async () => {
    const channelId = 'chan1234567890123456789012';
    const sendMessageMock = vi.fn().mockResolvedValue({
      id: 'post_with_file',
      channelId,
      userId: 'usr_1',
      message: 'Here is the file',
      fileIds: ['file_1'],
      createdAt: new Date(),
    });

    const mockProvider = {
      getChannel: vi.fn().mockResolvedValue({ id: channelId, name: 'town-square', displayName: 'Town Square', type: 'O' }),
      listChannels: vi.fn().mockResolvedValue([{ id: channelId, name: 'town-square', displayName: 'Town Square', type: 'O' }]),
      sendMessage: sendMessageMock,
    } as unknown as MattermostProvider;

    const service = new MattermostAutomationService({
      provider: mockProvider,
      config: {
        MATTERMOST_URL: 'https://mm.example.com',
        MATTERMOST_PROVIDER: 'api',
        MATTERMOST_TOKEN: 'tok',
        MATTERMOST_BROWSER_PROFILE_DIR: tempDir,
        MATTERMOST_HEADLESS: true,
        LOG_LEVEL: 'error',
      },
    });

    const res = await service.sendMessage({
      channel: channelId,
      message: 'Here is the file',
      files: [sampleFile],
    });

    expect(res.fileIds).toEqual(['file_1']);
    expect(sendMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [path.resolve(sampleFile)],
      })
    );
  });

  it('uploads files via MattermostApiClient.uploadFiles and attaches file_ids in createPost', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ file_infos: [{ id: 'file_abc123' }] }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'post_999',
            channel_id: 'chan_1',
            user_id: 'usr_1',
            message: 'Attached',
            file_ids: ['file_abc123'],
            create_at: Date.now(),
            update_at: Date.now(),
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const client = new MattermostApiClient({
      baseUrl: 'https://mm.example.com',
      token: 'secret-token',
    });

    const fileIds = await client.uploadFiles('chan_1', [sampleFile]);
    expect(fileIds).toEqual(['file_abc123']);

    const post = await client.createPost('chan_1', 'Attached', undefined, fileIds);
    expect(post.file_ids).toEqual(['file_abc123']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
