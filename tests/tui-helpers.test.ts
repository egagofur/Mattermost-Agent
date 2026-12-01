import { describe, it, expect } from 'vitest';
import {
  formatChannelChoice,
  formatThreadChoice,
  formatThreadMessages,
} from '../src/cli/tui';

describe('TUI Helpers (#11)', () => {
  it('formats channel choices cleanly', () => {
    const choice = formatChannelChoice({
      alias: 'engineering',
      channelName: 'engineering',
      team: 'core',
      enabled: true,
      description: 'Engineering updates',
    });
    expect(choice).toEqual({
      value: 'engineering',
      label: '#engineering',
      hint: 'Engineering updates',
    });
  });

  it('formats thread choices with index, snippet, and reply count', () => {
    const choice = formatThreadChoice({
      index: 1,
      rootId: 'root_123',
      channelId: 'chan_1',
      authorId: 'usr_1',
      createdAt: new Date(),
      relativeTime: '5m ago',
      messageSnippet: 'Deploy   v1.3.0\nfinished',
      fullMessage: 'Deploy v1.3.0 finished',
      replyCount: 2,
    });
    expect(choice.value).toBe('root_123');
    expect(choice.label).toBe(':1 Deploy v1.3.0 finished');
    expect(choice.hint).toBe('2 replies • 5m ago');
  });

  it('formats sequential thread messages for display', () => {
    const output = formatThreadMessages([
      { username: 'ega', message: 'Hello', createAt: 1700000000000 },
      { username: 'bot', message: 'Hi there', createAt: 1700000060000 },
    ]);
    expect(output).toContain('@ega');
    expect(output).toContain('Hello');
    expect(output).toContain('---');
    expect(output).toContain('@bot');
    expect(output).toContain('Hi there');
  });
});
