export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Не знайдено') => new HttpError(404, what, 'not_found');
export const forbidden = (msg = 'Недостатньо прав') => new HttpError(403, msg, 'forbidden');
export const unauthorized = (msg = 'Потрібен вхід') => new HttpError(401, msg, 'unauthorized');
export const badRequest = (msg: string, code = 'bad_request') => new HttpError(400, msg, code);
