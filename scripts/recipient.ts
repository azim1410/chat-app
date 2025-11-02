import { io, Socket } from 'socket.io-client';
import readline from 'readline';

const args = process.argv.slice(2);
const getArg = (key: string) => {
  const index = args.indexOf(key);
  return index !== -1 ? args[index + 1] : undefined;
};

const userId = getArg('--user');
if (!userId) {
  console.error('Usage: npx ts-node scripts/recipient.ts --user <recipientId>');
  process.exit(1);
}

const socket: Socket = io('ws://localhost:3000', { auth: { userId } });

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: `${userId} (recipient) › `
});

const inbox = new Map<string, { body: string; from: string }>();

socket.on('connect', () => {
  console.log(`Connected as recipient "${userId}". Waiting for messages...`);
  console.log('Commands: read <messageId>, list, /exit, /help');
  rl.prompt();
});

socket.on('incoming_message', (message) => {
  console.log('\n[incoming_message]', message);
  inbox.set(message.messageId, { body: message.body, from: message.senderId });
  socket.emit('delivered_ack', { messageId: message.messageId });
  console.log(`Auto-confirmed delivery for message ${message.messageId}. Use "read ${message.messageId}" to send read receipt.`);
  rl.prompt();
});

socket.on('message_status_update', (payload) => {
  console.log('[status_update]', payload);
  rl.prompt();
});

socket.on('connect_error', (err) => {
  console.error('Connection error:', err.message);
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
    console.log('  read <messageId>    send read receipt');
    console.log('  list                show messages in inbox');
    console.log('  /exit               quit');
    rl.prompt();
    return;
  }

  if (trimmed === 'list') {
    if (inbox.size === 0) {
      console.log('Inbox is empty');
    } else {
      inbox.forEach((value, key) => {
        console.log(`- ${key}: "${value.body}" from ${value.from}`);
      });
    }
    rl.prompt();
    return;
  }

  if (trimmed.startsWith('read ')) {
    const [, messageId] = trimmed.split(' ');
    if (!messageId) {
      console.log('Usage: read <messageId>');
    } else {
      sendReadReceipt([messageId]);
    }
    return;
  }

  console.log(`Unknown command: ${trimmed}`);
  rl.prompt();
});

function sendReadReceipt(messageIds: string[]) {
  console.log(`Sending read receipt for ${messageIds.join(', ')}`);
  socket.emit('read_receipt', { messageIds });
  rl.prompt();
}

function cleanup() {
  socket.close();
  rl.close();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
