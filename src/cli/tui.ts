import {
  confirm,
  intro,
  isCancel,
  note,
  outro,
  select,
  spinner,
  text,
} from '@clack/prompts';
import { MattermostAutomationService } from '../application/mattermost/services/automation-service';
import {
  ChannelConfigLoader,
  NormalizedChannelMapping,
} from '../infrastructure/mattermost/services/channel-config-loader';
import { ThreadSummary } from '../infrastructure/mattermost/services/thread-service';

export function formatChannelChoice(ch: NormalizedChannelMapping): {
  value: string;
  label: string;
  hint?: string;
} {
  return {
    value: ch.alias,
    label: `#${ch.alias}`,
    hint: ch.description || (ch.team ? `team: ${ch.team}` : undefined),
  };
}

export function formatThreadChoice(t: ThreadSummary): {
  value: string;
  label: string;
  hint?: string;
} {
  const snippet = (t.messageSnippet || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return {
    value: t.rootId,
    label: `:${t.index} ${snippet || '(no text)'}`,
    hint: `${t.replyCount} repl${t.replyCount === 1 ? 'y' : 'ies'} • ${t.relativeTime}`,
  };
}

export function formatThreadMessages(
  posts: Array<{ username: string; message: string; createAt: number }>
): string {
  return posts
    .map((p) => {
      const ts = new Date(p.createAt).toLocaleString();
      return `@${p.username} (${ts}):\n${p.message}`;
    })
    .join('\n\n---\n\n');
}

export async function runMattermostTui(
  service: MattermostAutomationService,
  defaultFrom = 'AI Agent'
): Promise<void> {
  intro('Mattermost Agent Interactive TUI');

  const loader = new ChannelConfigLoader();
  let useAttribution = true;
  let currentChannel: string | undefined;

  const s = spinner();
  s.start('Connecting to Mattermost...');
  try {
    const me = await service.whoami();
    s.stop(`Authenticated as @${me.username}`);
  } catch (err) {
    s.stop('Authentication failed');
    throw err;
  }

  while (true) {
    if (!currentChannel) {
      const channels = loader.getAllMappings().filter((c) => c.enabled);
      if (channels.length === 0) {
        note('No enabled channels found in channels.yml. Run `mattermost sync` first.', 'Channels');
        break;
      }

      const selected = await select({
        message: 'Select a channel',
        options: [
          ...channels.map(formatChannelChoice),
          { value: '__exit__', label: 'Exit TUI' },
        ],
      });

      if (isCancel(selected) || selected === '__exit__') {
        break;
      }
      currentChannel = String(selected);
    }

    const action = await select({
      message: `Channel #${currentChannel} — choose an action`,
      options: [
        { value: 'threads', label: 'Browse threads & reply' },
        { value: 'send', label: 'Send new message' },
        {
          value: 'toggle_from',
          label: `Sender attribution: ${useAttribution ? `ON (${defaultFrom})` : 'OFF'}`,
        },
        { value: 'switch', label: 'Switch channel' },
        { value: 'exit', label: 'Exit TUI' },
      ],
    });

    if (isCancel(action) || action === 'exit') {
      break;
    }

    if (action === 'switch') {
      currentChannel = undefined;
      continue;
    }

    if (action === 'toggle_from') {
      useAttribution = !useAttribution;
      continue;
    }

    if (action === 'send') {
      const msg = await text({
        message: `Message to #${currentChannel}`,
        placeholder: 'Type your message...',
        validate: (v) => (!v || !v.trim() ? 'Message cannot be empty' : undefined),
      });
      if (isCancel(msg)) continue;

      const ok = await confirm({
        message: `Send to #${currentChannel}${useAttribution ? ` (as ${defaultFrom})` : ''}?`,
      });
      if (isCancel(ok) || !ok) continue;

      const sendSpin = spinner();
      sendSpin.start('Sending message...');
      const res = await service.sendMessage({
        channel: currentChannel,
        message: String(msg),
        from: useAttribution ? defaultFrom : '',
      });
      sendSpin.stop(`Message sent (ID: ${res.id})`);
      continue;
    }

    if (action === 'threads') {
      const threadSpin = spinner();
      threadSpin.start(`Loading threads in #${currentChannel}...`);
      const threadList = await service.getThreads({ channel: currentChannel, limit: 20 });
      threadSpin.stop(`Loaded ${threadList.threads.length} thread(s)`);

      if (threadList.threads.length === 0) {
        note('No recent threads found in this channel.', `#${currentChannel}`);
        continue;
      }

      const chosenRoot = await select({
        message: 'Select a thread to view / reply',
        options: [
          ...threadList.threads.map(formatThreadChoice),
          { value: '__back__', label: '← Back' },
        ],
      });

      if (isCancel(chosenRoot) || chosenRoot === '__back__') continue;

      const viewSpin = spinner();
      viewSpin.start('Loading thread messages...');
      const threadView = await service.getThread(String(chosenRoot), 50);
      viewSpin.stop(`Thread (${threadView.posts.length} posts)`);

      note(formatThreadMessages(threadView.posts), `Thread ${chosenRoot}`);

      const replyText = await text({
        message: 'Quick reply (leave empty or Esc to go back)',
        placeholder: 'Write a reply...',
      });
      if (isCancel(replyText) || !String(replyText).trim()) continue;

      const sendReply = await confirm({
        message: `Post reply to thread${useAttribution ? ` (as ${defaultFrom})` : ''}?`,
      });
      if (isCancel(sendReply) || !sendReply) continue;

      const replySpin = spinner();
      replySpin.start('Posting reply...');
      const replyRes = await service.replyToMessage({
        channel: currentChannel,
        rootId: String(chosenRoot),
        message: String(replyText),
        from: useAttribution ? defaultFrom : '',
      });
      replySpin.stop(`Reply sent (ID: ${replyRes.id})`);
    }
  }

  outro('Goodbye!');
}
