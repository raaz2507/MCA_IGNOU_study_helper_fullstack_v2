export const UserRole = {
	USER: "USER",
	EDITOR: "EDITOR",
	MODERATOR: "MODERATOR",
	ADMIN: "ADMIN"
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];
export const USER_ROLES = Object.values(UserRole) as [UserRole, ...UserRole[]];

export const UserStatus = {
	PENDING: "PENDING",
	ACTIVE: "ACTIVE",
	SUSPENDED: "SUSPENDED"
} as const;

export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];
export const USER_STATUSES = Object.values(UserStatus) as [UserStatus, ...UserStatus[]];
