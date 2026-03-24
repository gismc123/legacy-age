import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { BattleService } from './battle.service';
import { BattleDetailDto, BattleListResponseDto } from './dto/battle.dto';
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
  @ApiOperation({ summary: 'Get full battle report by ID including round-by-round combat log' })
  @ApiParam({ name: 'battleId', type: String, description: 'Battle UUID' })
  @ApiOkResponse({
    type: BattleDetailDto,
    description: 'Full battle report with rounds and casualties',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'Battle not found' })
  @ApiForbiddenResponse({
    description: 'Authenticated player is neither the attacker nor defender',
  })
  getBattle(
    @Param('battleId', ParseUUIDPipe) battleId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.battleService.getBattle(player.sub, battleId);
  }

  // ── GET /v1/cities/:id/battles ───────────────────────────────────────────

  @Get('cities/:cityId/battles')
  @ApiOperation({ summary: 'Paginated battle history for a city (as attacker or defender)' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'Page number (1-based)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Results per page (max 100)',
  })
  @ApiQuery({
    name: 'outcome',
    required: false,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
    description: 'Filter battles by outcome',
  })
  @ApiOkResponse({
    type: BattleListResponseDto,
    description: 'Paginated battle list for this city',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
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
  @ApiOperation({ summary: 'Paginated battle history for the authenticated player (all cities)' })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'Page number (1-based)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Results per page (max 100)',
  })
  @ApiQuery({
    name: 'outcome',
    required: false,
    enum: ['attacker_victory', 'defender_victory', 'draw', 'retreat'],
    description: 'Filter battles by outcome',
  })
  @ApiOkResponse({
    type: BattleListResponseDto,
    description: 'Paginated battle list for the authenticated player',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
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
