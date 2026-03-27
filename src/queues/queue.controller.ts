import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { QueueService } from './queue.service';
import { HospitalService } from './hospital.service';
import { EnqueueBuildDto } from './dto/enqueue-build.dto';
import { EnqueueResearchDto } from './dto/enqueue-research.dto';
import { EnqueueHealDto } from './dto/enqueue-heal.dto';
import {
  BuildQueueItemDto,
  CancelQueueResponseDto,
  GetHospitalResponseDto,
  GetQueueResponseDto,
  HospitalQueueItemDto,
  ResearchQueueItemDto,
} from './dto/queue-response.dto';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('queues')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1/cities')
export class QueueController {
  constructor(
    private readonly queueService: QueueService,
    private readonly hospitalService: HospitalService,
  ) {}

  @Post(':cityId/build')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a building upgrade and deduct the resource cost' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiCreatedResponse({ type: BuildQueueItemDto, description: 'Build queue item created' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or building type not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({
    description: 'Max level reached, queue slot occupied, or insufficient resources',
  })
  enqueueBuild(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueBuildDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.enqueueBuild(player.sub, cityId, dto.buildingTypeSlug);
  }

  @Get(':cityId/buildings')
  @ApiOperation({ summary: 'List all buildings in a city with current level and next-level cost' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getBuildings(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.getCityBuildings(player.sub, cityId);
  }

  @Get(':cityId/research')
  @ApiOperation({
    summary: "List all research types with the player's current level and next-level cost",
  })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getResearch(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.queueService.getCityResearch(player.sub, cityId);
  }

  @Get(':cityId/queue')
  @ApiOperation({ summary: 'Get the active build and research queue status for a city' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiOkResponse({
    type: GetQueueResponseDto,
    description: 'Active build and research queue items (null if idle)',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getQueue(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.queueService.getQueue(player.sub, cityId);
  }

  @Delete(':cityId/build/:queueId')
  @ApiOperation({
    summary: 'Cancel an active build order and receive a proportional resource refund',
  })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiParam({ name: 'queueId', type: String, description: 'Build queue item UUID' })
  @ApiOkResponse({
    type: CancelQueueResponseDto,
    description: 'Build cancelled; refund credited to ledger',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or queue item not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({ description: 'Queue item is not in progress' })
  cancelBuild(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.cancelBuild(player.sub, cityId, queueId);
  }

  @Post(':cityId/research')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Enqueue a research upgrade (player-scoped, resources deducted from this city)',
  })
  @ApiParam({
    name: 'cityId',
    type: String,
    description: 'City UUID (used for resource deduction)',
  })
  @ApiCreatedResponse({ type: ResearchQueueItemDto, description: 'Research queue item created' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or research type not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({
    description: 'Max level reached, queue slot occupied, or insufficient resources',
  })
  enqueueResearch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueResearchDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.enqueueResearch(player.sub, cityId, dto.researchTypeSlug);
  }

  @Delete(':cityId/research/:queueId')
  @ApiOperation({
    summary: 'Cancel an active research order and receive a proportional resource refund',
  })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiParam({ name: 'queueId', type: String, description: 'Research queue item UUID' })
  @ApiOkResponse({
    type: CancelQueueResponseDto,
    description: 'Research cancelled; refund credited to ledger',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'Queue item not found' })
  @ApiForbiddenResponse({ description: 'Queue item does not belong to the authenticated player' })
  @ApiBadRequestResponse({ description: 'Queue item is not in progress or origin city unknown' })
  cancelResearch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.cancelResearch(player.sub, queueId);
  }

  // ── Hospital endpoints ────────────────────────────────────────────────────

  @Get(':cityId/hospital')
  @ApiOperation({ summary: 'Get wounded pool, hospital storage cap, and active healing order' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiOkResponse({
    type: GetHospitalResponseDto,
    description: 'Wounded pool status and active healing order',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getHospital(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.hospitalService.getHospital(player.sub, cityId);
  }

  @Post(':cityId/hospital')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a healing order for wounded units in a city' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiCreatedResponse({ type: HospitalQueueItemDto, description: 'Healing order enqueued' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or unit type not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({
    description:
      'No hospital, insufficient wounded units, slot occupied, or insufficient resources',
  })
  enqueueHeal(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueHealDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.hospitalService.enqueueHeal(player.sub, cityId, dto.unitSlug, dto.count);
  }

  @Delete(':cityId/hospital/:queueId')
  @ApiOperation({
    summary: 'Cancel an active healing order and receive a proportional resource refund',
  })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiParam({ name: 'queueId', type: String, description: 'Hospital queue item UUID' })
  @ApiOkResponse({
    type: CancelQueueResponseDto,
    description: 'Healing cancelled; refund credited and wounded units returned',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or hospital queue item not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({ description: 'Hospital queue item is not in progress' })
  cancelHeal(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.hospitalService.cancelHeal(player.sub, cityId, queueId);
  }
}
