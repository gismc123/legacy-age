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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QueueService } from './queue.service';
import { HospitalService } from './hospital.service';
import { EnqueueBuildDto } from './dto/enqueue-build.dto';
import { EnqueueResearchDto } from './dto/enqueue-research.dto';
import { EnqueueHealDto } from './dto/enqueue-heal.dto';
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
  @ApiOperation({ summary: 'Enqueue a building upgrade' })
  enqueueBuild(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueBuildDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.enqueueBuild(player.sub, cityId, dto.buildingTypeSlug);
  }

  @Get(':cityId/queue')
  @ApiOperation({ summary: 'Get current build and research queue status for a city' })
  getQueue(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.queueService.getQueue(player.sub, cityId);
  }

  @Delete(':cityId/build/:queueId')
  @ApiOperation({ summary: 'Cancel an active build and receive a partial refund' })
  cancelBuild(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.cancelBuild(player.sub, cityId, queueId);
  }

  @Post(':cityId/research')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a research upgrade (player-scoped, resources from this city)' })
  enqueueResearch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueResearchDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.enqueueResearch(player.sub, cityId, dto.researchTypeSlug);
  }

  @Delete(':cityId/research/:queueId')
  @ApiOperation({ summary: 'Cancel an active research order and receive a partial refund' })
  cancelResearch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.queueService.cancelResearch(player.sub, queueId);
  }

  // ── Hospital endpoints ────────────────────────────────────────────────────

  @Get(':cityId/hospital')
  @ApiOperation({ summary: 'Get wounded pool, storage cap, and active healing order' })
  getHospital(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.hospitalService.getHospital(player.sub, cityId);
  }

  @Post(':cityId/hospital')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a healing order for wounded units' })
  enqueueHeal(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueHealDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.hospitalService.enqueueHeal(player.sub, cityId, dto.unitSlug, dto.count);
  }

  @Delete(':cityId/hospital/:queueId')
  @ApiOperation({ summary: 'Cancel an active healing order and receive a partial refund' })
  cancelHeal(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Param('queueId', ParseUUIDPipe) queueId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.hospitalService.cancelHeal(player.sub, cityId, queueId);
  }
}
