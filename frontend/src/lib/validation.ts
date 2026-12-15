export function passwordPolicyError(password: string): string | null {
  if (password.length < 12) {
    return "Password must be at least 12 characters.";
  }
  if (password.length > 128) {
    return "Password must be at most 128 characters.";
  }
  if (password.trim() !== password) {
    return "Password must not start or end with whitespace.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must contain at least one letter and one number.";
  }
  return null;
}

export function requiredText(value: string, label: string): string | null {
  if (!value.trim()) return `${label} is required.`;
  return null;
}
