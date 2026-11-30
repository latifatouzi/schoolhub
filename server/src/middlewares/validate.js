import { HttpError } from '../utils.js';

/** validate(schema, 'body' | 'query' | 'params') — remplace la source par la version validée/nettoyée. */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] = issue.message;
    return next(new HttpError(400, 'Données invalides.', { fields }));
  }
  req[source] = result.data;
  next();
};
