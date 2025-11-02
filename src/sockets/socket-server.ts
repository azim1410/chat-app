import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { MessageService } from '../services/message.service';
import { logger } from '../utils/logger';
import {
  MessagePayload,
  MessageDeliveryAck,
  ReadReceiptPayload,
  MessageRecord
} from '../interfaces/message';

type SocketAck = (response: unknown) => void;

interface AuthedSocket extends Socket {
  userId: string;
}

export const createSocketServer = (server: HttpServer, messageService: MessageService): Server => {
  const io = new Server(server, {
    cors: { origin: '*' }
  });

  const userSockets = new Map<string, AuthedSocket>();

  io.use((socket, next) => {
    const { userId } = socket.handshake.auth;
    if (!userId) {
      return next(new Error('userId is required'));
    }
    (socket as AuthedSocket).userId = String(userId);
    return next();
  });

  io.on('connection', (socket) => {
    const authedSocket = socket as AuthedSocket;
    const { userId } = authedSocket;
    logger.info(`User connected: ${userId}`);

    userSockets.set(userId, authedSocket);

    const pending = messageService.popPending(userId);
    pending.forEach((message) => authedSocket.emit('incoming_message', presentMessage(message)));

    authedSocket.on('send_message', (payload: MessagePayload, ack: SocketAck = () => {}) => {
      handleSendMessage(authedSocket, payload, ack);
    });

    authedSocket.on('delivered_ack', (payload: MessageDeliveryAck) => {
      handleDeliveredAck(authedSocket, payload);
    });

    authedSocket.on('read_receipt', (payload: ReadReceiptPayload) => {
      handleReadReceipt(authedSocket, payload);
    });

    authedSocket.on('sync_pending', () => {
      const queued = messageService.popPending(userId);
      queued.forEach((message) => authedSocket.emit('incoming_message', presentMessage(message)));
    });

    authedSocket.on('disconnect', () => {
      logger.info(`User disconnected: ${userId}`);
      const currentSocket = userSockets.get(userId);
      if (currentSocket && currentSocket.id === authedSocket.id) {
        userSockets.delete(userId);
      }
    });
  });

  const handleSendMessage = (socket: AuthedSocket, payload: MessagePayload, ack: SocketAck) => {
    if (!payload?.clientMessageId || !payload?.recipientId || !payload?.body || !payload?.conversationId) {
      ack({ status: 'error', message: 'Invalid payload' });
      return;
    }

    try {
      const message = messageService.sendMessage(socket.userId, payload);
      ack({
        status: 'ok',
        messageId: message.messageId,
        state: message.state,
        stateHistory: message.stateHistory
      });
      deliverOrQueue(message);
    } catch (error) {
      logger.error('send_message error', error);
      ack({ status: 'error', message: 'Internal server error' });
    }
  };

  const handleDeliveredAck = (socket: AuthedSocket, payload: MessageDeliveryAck) => {
    const message = messageService.markDelivered(payload.messageId, { by: socket.userId });
    if (message) notifySender(message);
  };

  const handleReadReceipt = (socket: AuthedSocket, payload: ReadReceiptPayload) => {
    payload.messageIds.forEach((messageId) => {
      const message = messageService.getMessage(messageId);
      if (!message || message.recipientId !== socket.userId) return;

      const updated = messageService.markRead(messageId, { by: socket.userId });
      if (updated) notifySender(updated);
    });
  };

  const deliverOrQueue = (message: MessageRecord) => {
    const recipientSocket = userSockets.get(message.recipientId);
    if (recipientSocket) {
      recipientSocket.emit('incoming_message', presentMessage(message));
    } else {
      messageService.queuePending(message.recipientId, message.messageId);
    }
  };

  const notifySender = (message: MessageRecord) => {
    const senderSocket = userSockets.get(message.senderId);
    if (senderSocket) {
      senderSocket.emit('message_status_update', {
        messageId: message.messageId,
        clientMessageId: message.clientMessageId,
        state: message.state,
        updatedAt: message.updatedAt,
        stateHistory: message.stateHistory
      });
    }
  };

  return io;
};

function presentMessage(message: MessageRecord) {
  return {
    messageId: message.messageId,
    clientMessageId: message.clientMessageId,
    conversationId: message.conversationId,
    senderId: message.senderId,
    recipientId: message.recipientId,
    body: message.body,
    state: message.state,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    stateHistory: message.stateHistory
  };
}
