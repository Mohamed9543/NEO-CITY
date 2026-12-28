// The single source of authorization. Roles are assigned to users; permissions are never sent by clients.
export const PERMISSIONS = {
  'city:read': 'View the city, its districts and infrastructure',
  'telemetry:read': 'View traffic, energy, environment and sensor data',
  'infrastructure:write': 'Create and edit infrastructure and change its status',
  'infrastructure:archive': 'Archive infrastructure',
  'simulations:read': 'View simulations and results',
  'simulations:run': 'Create and control simulations',
  'ai:use': 'Use NEO AI',
  'reports:read': 'View and export reports',
  'reports:create': 'Generate reports',
  'alerts:read': 'View alerts',
  'alerts:manage': 'Acknowledge, assign and resolve alerts',
  'admin:users': 'Manage users, roles and sessions',
  'admin:audit': 'Read the audit log',
  'admin:system': 'View and change system configuration',
};

const VIEWER = ['city:read', 'telemetry:read', 'simulations:read', 'reports:read', 'alerts:read', 'ai:use'];
const OPERATOR = [...VIEWER, 'alerts:manage', 'infrastructure:write'];
const URBAN_ANALYST = [...VIEWER, 'simulations:run', 'reports:create'];
const CITY_ADMIN = [...new Set([...OPERATOR, ...URBAN_ANALYST, 'infrastructure:archive', 'admin:users', 'admin:audit'])];

export const ROLE_PERMISSIONS = {
  SUPER_ADMIN: Object.keys(PERMISSIONS),
  CITY_ADMIN,
  URBAN_ANALYST,
  OPERATOR,
  VIEWER,
};
export const ROLES = Object.keys(ROLE_PERMISSIONS);
export const can = (role, permission) => ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
// Only a super admin may create, change or remove administrators.
export const canManageRole = (actorRole, role) => actorRole === 'SUPER_ADMIN' || (actorRole === 'CITY_ADMIN' && !['SUPER_ADMIN', 'CITY_ADMIN'].includes(role));
