export type MessageState = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface MessagePayload {
  clientMessageId: string;
  conversationId: string;
  recipientId: string;
  body: string;
}

export interface MessageDeliveryAck {
  messageId: string;
}

export interface ReadReceiptPayload {
  messageIds: string[];
}

export interface MessageRecord {
  messageId: string;
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  body: string;
  state: MessageState;
  createdAt: string;
  updatedAt: string;
  retryCount: number;
  stateHistory: Array<{
    state: MessageState;
    at: string;
    meta?: Record<string, unknown>;
  }>;
}
