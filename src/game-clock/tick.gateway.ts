import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

export interface TickEvent {
  tick: number;
  ts: string;
}

export interface BuildCompleteEvent {
  cityId: string;
  buildingType: string;
  newLevel: number;
}

export interface ResearchCompleteEvent {
  researchType: string;
  newLevel: number;
}

export interface HospitalCompleteEvent {
  cityId: string;
  unitSlug: string;
  count: number;
}

export interface TrainingCompleteEvent {
  cityId: string;
  unitSlug: string;
  count: number;
}

export interface BattleReportEvent {
  reportId: string;
  marchId: string;
  attackerId: string;
  defenderId: string | null;
  outcome: 'attacker_victory' | 'defender_victory' | 'draw' | 'retreat';
  roundsFought: number;
  targetX: number;
  targetY: number;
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

  emitResearchComplete(playerRoom: string, event: ResearchCompleteEvent): void {
    this.server?.to(playerRoom).emit('research.complete', event);
  }

  emitHospitalComplete(playerRoom: string, event: HospitalCompleteEvent): void {
    this.server?.to(playerRoom).emit('hospital.complete', event);
  }

  emitTrainingComplete(playerRoom: string, event: TrainingCompleteEvent): void {
    this.server?.to(playerRoom).emit('training.complete', event);
  }

  emitBattleReport(playerRoom: string, event: BattleReportEvent): void {
    this.server?.to(playerRoom).emit('battle.report', event);
  }
}
