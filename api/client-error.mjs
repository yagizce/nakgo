import clientError from '../server/client-error.cjs';
// İstemci hatalarını Sentry'ye aktarır; SENTRY_DSN yoksa sessizce 204 döner.
export const POST=clientError.createHandler();
