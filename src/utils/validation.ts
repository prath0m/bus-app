// Same rule as the server's User model. The old pattern only allowed 2-3
// letter domain endings, so addresses like name@company.info were rejected.
export const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

export const MIN_PASSWORD_LENGTH = 6;
