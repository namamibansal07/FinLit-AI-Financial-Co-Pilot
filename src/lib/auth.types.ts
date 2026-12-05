export type AuthenticatedUser = {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  fullName: string | null;
};
