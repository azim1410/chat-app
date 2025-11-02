import { v4 as uuid } from 'uuid';
import {
  MessagePayload,
  MessageRecord,
  MessageState
} from '../interfaces/message';

const nowIso = () => new Date().toISOString();

export class MessageService {
  private messages = new Map<string, MessageRecord>();
  private messagesByClientId = new Map<string, string>();
  private pendingDeliveries = new Map<string, string[]>();

  sendMessage(senderId: string, payload: MessagePayload): MessageRecord {
    const clientKey = this.buildClientKey(senderId, payload.clientMessageId);

    if (this.messagesByClientId.has(clientKey)) {
      const existingId = this.messagesByClientId.get(clientKey)!;
      return this.messages.get(existingId)!;
    }

    const timestamp = nowIso();
    const message: MessageRecord = {
      messageId: uuid(),
      clientMessageId: payload.clientMessageId,
      conversationId: payload.conversationId,
      senderId,
      recipientId: payload.recipientId,
      body: payload.body,
      state: 'SENT',
      createdAt: timestamp,
      updatedAt: timestamp,
      retryCount: 0,
      stateHistory: [{ state: 'SENT', at: timestamp }]
    };

    this.messages.set(message.messageId, message);
    this.messagesByClientId.set(clientKey, message.messageId);

    return message;
  }

  markDelivered(messageId: string, meta?: Record<string, unknown>): MessageRecord | null {
    return this.transition(messageId, 'DELIVERED', meta);
  }

  markRead(messageId: string, meta?: Record<string, unknown>): MessageRecord | null {
    return this.transition(messageId, 'READ', meta);
  }

  markFailed(messageId: string, meta?: Record<string, unknown>): MessageRecord | null {
    return this.transition(messageId, 'FAILED', meta);
  }

  getMessage(messageId: string): MessageRecord | null {
    return this.messages.get(messageId) ?? null;
  }

  queuePending(recipientId: string, messageId: string): void {
    const queue = this.pendingDeliveries.get(recipientId) ?? [];
    queue.push(messageId);
    this.pendingDeliveries.set(recipientId, queue);
  }

  popPending(recipientId: string): MessageRecord[] {
    const queue = this.pendingDeliveries.get(recipientId) ?? [];
    this.pendingDeliveries.set(recipientId, []);
    return queue
      .map((id) => this.messages.get(id))
      .filter((message): message is MessageRecord => Boolean(message));
  }

  private transition(messageId: string, newState: MessageState, meta?: Record<string, unknown>): MessageRecord | null {
    const message = this.messages.get(messageId);
    if (!message || message.state === newState) return message ?? null;

    const timestamp = nowIso();
    message.state = newState;
    message.updatedAt = timestamp;
    message.stateHistory.push({ state: newState, at: timestamp, meta });
    return message;
  }

  private buildClientKey(senderId: string, clientMessageId: string): string {
    return `${senderId}:${clientMessageId}`;
  }
}
