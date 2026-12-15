import type { UserDoc } from './models/User.js';
import type { ApiTokenDoc } from './models/ApiToken.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc;
      /** Set when the request was authenticated with an API token instead of a session. */
      apiToken?: ApiTokenDoc;
    }
  }
}

export {};
