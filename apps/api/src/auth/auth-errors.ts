import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';

const messages: Record<number, string> = {
  400: 'Requête d’authentification invalide.',
  401: 'Identifiants ou session invalides.',
  403: 'Origine refusée.',
  413: 'Requête trop volumineuse.',
  429: 'Réessayez plus tard.',
  500: 'Erreur interne.',
};

export function authError(
  res: ServerResponse,
  status: number,
  message = messages[status],
) {
  res.statusCode = message ? status : 500;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      statusCode: res.statusCode,
      message: message ?? messages[500],
    }),
  );
}

@Catch()
export class AuthErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    authError(
      host.switchToHttp().getResponse<ServerResponse>(),
      error instanceof HttpException ? error.getStatus() : 500,
    );
  }
}
