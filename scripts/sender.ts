import { io, Socket } from 'socket.io-client';
import readline from 'readline';
import { randomUUID } from 'crypto';

const args = process.argv.slice(2);
const getArg = (key: string) => {
  const index = args.indexOf(key);
  return index !== -1 ? args[index + 1] : undefined;
};

const userId = getArg('--user');
const recipientId = getArg('--to');
const conversationId = getArg('--conversation') ?? 'default-room';

if (!userId || !recipientId) {
  console.error('Usage: npx ts-node scripts/sender.ts --user <senderId> --to <recipientId> [--conversation <id>]');
  process.exit(1);
}

const socket: Socket = io('ws://localhost:3000', { auth: { userId } });

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: `${userId} › `
});

let lastMessageId: string | null = null;

socket.on('connect', () => {
  console.log(`Connected as sender "${userId}". Recipient: "${recipientId}"`);
  console.log('Type a message and press Enter.');
  console.log('Commands: /resend <clientMessageId>, /exit, /help');
  rl.prompt();
});

socket.on('connect_error', (err) => {
  console.error('Connection error:', err.message);
});

socket.on('send_ack', (payload) => {
  console.log('[send_ack]', payload);
});

socket.on('message_status_update', (payload) => {
  console.log('[status_update]', payload);
  rl.prompt();
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) {
    rl.prompt();
    return;
  }

  if (trimmed === '/exit') {
    cleanup();
    return;
  }

  if (trimmed === '/help') {
    console.log('Commands:');
    console.log('  <text>                 send message to recipient');
    console.log('  /resend <clientId>     resend same clientMessageId to demonstrate idempotency');
    console.log('  /exit                  quit');
    rl.prompt();
    return;
  }

  if (trimmed.startsWith('/resend ')) {
    const [, clientMessageId] = trimmed.split(' ');
    if (!clientMessageId) {
      console.log('Usage: /resend <clientMessageId>');
    } else {
      sendMessage(`(retry) ${Date.now()}`, clientMessageId);
    }
    return;
  }

  sendMessage(trimmed);
});

socket.on('disconnect', () => {
  console.log('Socket disconnected.');
});

function sendMessage(text: string, clientMessageId?: string) {
  const messageId = clientMessageId ?? randomUUID();
  lastMessageId = messageId;

  console.log(`Sending "${text}" (clientMessageId: ${messageId})`);
  socket.emit(
    'send_message',
    {
      clientMessageId: messageId,
      conversationId,
      recipientId,
      body: text
    },
    (ack: unknown) => {
      console.log('[ACK]', ack);
      rl.prompt();
    }
  );
}

function cleanup() {
  socket.close();
  rl.close();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
