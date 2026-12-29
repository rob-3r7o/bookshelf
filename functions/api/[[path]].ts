import { answer, type Env } from '../../server/api.ts';

export const onRequest: PagesFunction<Env> = ({ request, env }) => answer(request, env);
