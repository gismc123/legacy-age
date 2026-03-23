import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { BattleService } from './battle.service';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

const VALID_OUTCOMES = new Set(['attacker_victory', 'defender_victory', 'draw', 'retreat']);

@ApiTags('battles')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1')
export class BattleController {
  constructor(private readonly battleService: BattleService) {}

  // ── GET /v1/battles/:id ──────────────────────────────────────────────────

  @Get('battles/:battleId')
  @ApiOperation({ summary: 'Get full battle report by ID (round-by-round log)' })
  getBattle(
    @Param('battleId', ParseUUIDPipe) battleId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.battleService.getBattle(player.sub, battleId);
  }

  // ── GET /v1/cities/:id/battles ───────────────────────────────────────────

  @Get('cities/:cityId/battles')
  @ApiOperation({ summary: 'Paginated battle history for a city (attacker or defender)' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'outcome',
    required: false,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
  })
  getCityBattles(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('outcome') outcome: string | undefined,
    @CurrentPlayer() player: JwtPayload,
  ) {
    const safeOutcome = outcome && VALID_OUTCOMES.has(outcome) ? outcome : undefined;
    return this.battleService.getCityBattles(player.sub, cityId, page, limit, safeOutcome);
  }

  // ── GET /v1/players/me/battles ───────────────────────────────────────────

  @Get('players/me/battles')
  @ApiOperation({ summary: 'Paginated battle history for the authenticated player' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'outcome',
    required: false,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
  })
  getPlayerBattles(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('outcome') outcome: string | undefined,
    @CurrentPlayer() player: JwtPayload,
  ) {
    const safeOutcome = outcome && VALID_OUTCOMES.has(outcome) ? outcome : undefined;
    return this.battleService.getPlayerBattles(player.sub, page, limit, safeOutcome);
  }
}
