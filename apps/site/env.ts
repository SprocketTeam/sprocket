import { defineEnv, string, url } from "void/env";

export default defineEnv({
  BETTER_AUTH_SECRET: string().optional(),
  BETTER_AUTH_URL: url().optional(),
  // Defaults to the production domain (`DOMAIN` in @sprocket/course); set to test elsewhere.
  AUTH_COOKIE_DOMAIN: string().optional(),
  // Where the studio is, for deleting an account's studio data. Defaults from the cookie domain.
  STUDIO_URL: url().optional(),
  // Comma-separated: elevated staff while nobody in `staff_member` is (ADR 0119). Nobody else can use these addresses.
  STAFF_EMAILS: string().optional(),
  // Sign-up shows a waitlist after this many accounts (1000).
  ACCOUNT_LIMIT: string().optional(),
  // "true" opens the courses. Until then Academy asks who wants to hear about them. The studio has the same setting.
  COURSES_OPEN: string().optional(),
  // "true" shows the organization pages and lets anyone set one up (ADR 0049).
  ORGANIZATIONS_OPEN: string().optional(),
  // The same long random text here and in the studio. Sign in with Sprocket is off without it (ADR 0065).
  APPS_SECRET: string().optional(),
  // "true" lets people under 13 ask a parent for an account (ADR 0079). Always on in development.
  CHILD_ACCOUNTS_OPEN: string().optional(),
  // Sends email. Development writes emails to the log instead, unless EMAIL_IN_DEV is "true".
  RESEND_API_KEY: string().optional(),
  EMAIL_IN_DEV: string().optional(),
  AUTH_GOOGLE_CLIENT_ID: string().optional(),
  AUTH_GOOGLE_CLIENT_SECRET: string().optional(),
  AUTH_GITHUB_CLIENT_ID: string().optional(),
  AUTH_GITHUB_CLIENT_SECRET: string().optional(),
});
