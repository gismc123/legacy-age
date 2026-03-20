import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { GameClockService } from '../../game-clock/game-clock.service';
import { SKIP_ENVELOPE_KEY } from '../decorators/skip-envelope.decorator';

export interface EnvelopedResponse<T> {
  ok: boolean;
  data: T;
  meta: {
    tick: number | null;
    ts: string;
  };
}

@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, EnvelopedResponse<T>> {
  constructor(
    private readonly reflector: Reflector,
    private readonly gameClockService: GameClockService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<EnvelopedResponse<T>> {
    const skipEnvelope = this.reflector.getAllAndOverride<boolean>(SKIP_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skipEnvelope) {
      return next.handle() as Observable<EnvelopedResponse<T>>;
    }

    return next.handle().pipe(
      map((data: T) => ({
        ok: true,
        data,
        meta: {
          tick: this.gameClockService.getCurrentTick(),
          ts: new Date().toISOString(),
        },
      })),
    );
  }
}
