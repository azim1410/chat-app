import http from 'http';
import app from './app';
import { createSocketServer } from './sockets/socket-server';
import { env } from './config/env';
import { logger } from './utils/logger';
import { MessageService } from './services/message.service';

const server = http.createServer(app);
const messageService = new MessageService();
createSocketServer(server, messageService);

server.listen(env.port, () => {
  logger.info(`Chat message service listening on port ${env.port}`);
});