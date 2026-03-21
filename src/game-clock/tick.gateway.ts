import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

export interface TickEvent {
  tick: number;
  ts: string;
}

export interface BuildCompleteEvent {
  cityId: string;
  buildingTypeId: number;
  newLevel: number;
}

export interface BattleReportEvent {
  reportId: string;
  attackerId: string;
  defenderId: string;
}

@WebSocketGateway({ cors: true })
export class TickGateway {
  @WebSocketServer()
  server!: Server;

  emitTick(tick: number): void {
    this.server?.emit('tick', { tick, ts: new Date().toISOString() } satisfies TickEvent);
  }

  emitBuildComplete(playerRoom: string, event: BuildCompleteEvent): void {
    this.server?.to(playerRoom).emit('build.complete', event);
  }

  emitBattleReport(playerRoom: string, event: BattleReportEvent): void {
    this.server?.to(playerRoom).emit('battle.report', event);
  }
}
