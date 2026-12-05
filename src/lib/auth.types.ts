export type AuthenticatedUser = {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  fullName: string | null;
};

export type AuthSessionState = {
  user: AuthenticatedUser | null;
  recoveryEmail: string | null;
};
