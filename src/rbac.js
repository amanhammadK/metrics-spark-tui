export const ROLES = ["admin", "analyst", "viewer"];

export const PERMISSIONS = {
  admin: ["read", "write", "manage", "export", "embed", "alerts", "api"],
  analyst: ["read", "write", "export", "alerts"],
  viewer: ["read", "export"],
};

export function hasPermission(role, permission) {
  const perms = PERMISSIONS[role] || PERMISSIONS.viewer;
  return perms.includes(permission);
}

export function assertPermission(role, permission) {
  if (!hasPermission(role, permission)) {
    throw new Error(`Role "${role}" is not allowed to ${permission}`);
  }
}

export function effectiveRole(requested) {
  return ROLES.includes(requested) ? requested : "viewer";
}