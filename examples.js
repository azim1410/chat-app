




async function sendWithRetry(message) {
  updateLocal(message.clientId, { state: 'SENDING' });
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await socket.emitWithAck('send_message', message);
      return; // server will drive further state updates
    } catch (err) {
      await wait(backoff(attempt));
    }
  }
  updateLocal(message.clientId, { state: 'FAILED', reason: 'Network error' });
}


socket.on('send_message', async (payload, ack) => {
  const doc = await messages.insertOne({
    ...payload,
    senderId: socket.userId,
    state: 'SENT',
    createdAt: new Date()
  });
  ack({ messageId: doc.insertedId, state: 'SENT' });
  deliverToRecipient(doc);
});