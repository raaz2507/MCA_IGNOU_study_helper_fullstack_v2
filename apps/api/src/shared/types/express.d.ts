import type { UserRole } from "@gyanpath/shared";

export interface AuthenticatedUser {
	id: string;
	username: string;
	role: UserRole;
}

declare global {
	namespace Express {
		interface Request {
			user?: AuthenticatedUser;
		}
	}
}
