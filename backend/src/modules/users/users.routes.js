import { z } from 'zod';
import { forbidden } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { personName } from '../../utils/schemas.js';
import { ALERT_CATEGORIES, presentUser, User } from './user.model.js';

const profile = z.object({
  name: personName.optional(),
  preferences: z.object({
    defaultCity: z.string().max(60).optional(),
    graphics: z.enum(['auto', 'low', 'medium', 'high', 'ultra']).optional(),
    reducedMotion: z.boolean().optional(),
    units: z.enum(['metric', 'imperial']).optional(),
    notifications: z.object({
      enabled: z.boolean().optional(),
      minSeverity: z.enum(['info', 'low', 'medium', 'high', 'critical']).optional(),
      categories: z.array(z.enum(ALERT_CATEGORIES)).max(10).optional(),
    }).optional(),
  }).optional(),
});

export default defineRoutes('/users', 'Users', [
  {
    method: 'patch', path: '/me', authenticated: true, summary: 'Update your profile and preferences', body: profile,
    handler: async (req) => {
      if (req.user.isDemo) throw forbidden('The shared demo account cannot be changed.', 'DEMO_ACCOUNT');
      const { name, preferences = {} } = req.input.body;
      const set = name ? { name } : {};
      for (const [key, value] of Object.entries(preferences)) {
        if (key === 'notifications') for (const [k, v] of Object.entries(value)) set[`preferences.notifications.${k}`] = v;
        else set[`preferences.${key}`] = value;
      }
      return presentUser(await User.findByIdAndUpdate(req.user._id, { $set: set }, { returnDocument: 'after', runValidators: true }).lean());
    },
  },
]);
