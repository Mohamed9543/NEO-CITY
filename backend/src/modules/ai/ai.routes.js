import mongoose from 'mongoose';
import { z } from 'zod';
import { paginate, present } from '../../repositories/base.js';
import { conflict, notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { id, idParams, pageQuery } from '../../utils/schemas.js';
import { aiStatus, ask } from './ai.service.js';

const MAX_MESSAGES = 60;
const CONTEXT = 12;
const Conversation = mongoose.model('Conversation', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  session: mongoose.Schema.Types.ObjectId, // demo conversations only
  title: String,
  messages: [new mongoose.Schema({ role: { type: String, enum: ['user', 'assistant'] }, content: String, model: String, toolsUsed: [String], at: { type: Date, default: Date.now } }, { _id: false })],
}, { timestamps: true }));

// Demo visitors share one account, so their conversations belong to the session that started them.
const owner = (req) => ({ user: req.user._id, ...(req.user.isDemo && { session: req.session._id }) });
const own = async (req, id = req.input.params.id) => {
  const conversation = await Conversation.findOne({ _id: id, ...owner(req) });
  if (!conversation) throw notFound('Conversation');
  return conversation;
};

export default defineRoutes('/ai', 'NEO AI', [
  { method: 'get', path: '/status', permission: 'ai:use', summary: 'Whether NEO AI is available', handler: () => aiStatus() },
  {
    method: 'post', path: '/chat', permission: 'ai:use', limit: { max: 12 }, summary: 'Ask a question', body: z.object({ conversation: id.optional(), message: z.string().trim().min(2, 'Write a question first.').max(2000) }),
    handler: async (req) => {
      const { conversation: conversationId, message } = req.input.body;
      const conversation = conversationId ? await own(req, conversationId) : new Conversation({ ...owner(req), title: message.slice(0, 70) });
      if (conversation.messages.length >= MAX_MESSAGES) throw conflict('This conversation is full. Start a new one.');
      const history = [...conversation.messages.slice(-CONTEXT).map(({ role, content }) => ({ role, content })), { role: 'user', content: message }];
      const answer = await ask(req.user, history);
      conversation.messages.push({ role: 'user', content: message }, { role: 'assistant', content: answer.text, model: answer.model, toolsUsed: answer.toolsUsed });
      await conversation.save();
      return present(conversation);
    },
  },
  { method: 'get', path: '/conversations', permission: 'ai:use', summary: 'Your conversations', query: z.object(pageQuery), handler: (req) => paginate(Conversation, owner(req), { ...req.input.query, sort: { updatedAt: -1 }, select: 'title createdAt updatedAt' }) },
  { method: 'get', path: '/conversations/:id', permission: 'ai:use', summary: 'One conversation', params: idParams, handler: async (req) => present(await own(req)) },
  { method: 'delete', path: '/conversations/:id', permission: 'ai:use', summary: 'Delete a conversation', params: idParams, handler: async (req) => { await (await own(req)).deleteOne(); return null; } },
]);
