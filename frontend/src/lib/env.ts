export const clientEnv = {
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1').replace(/\/+$/, ''),
} as const;
