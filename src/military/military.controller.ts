import {
  Body,
  Controller,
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
import { MilitaryService } from './military.service';
import { EnqueueTrainDto } from './dto/enqueue-train.dto';
import { SendMarchDto } from './dto/send-march.dto';
import { ArmyDto } from './dto/army.dto';
import { TrainQueueItemDto } from './dto/train-response.dto';
import { MarchListItemDto, SendMarchResponseDto, MarchDetailDto } from './dto/march.dto';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('military')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1')
export class MilitaryController {
  constructor(private readonly militaryService: MilitaryService) {}

  @Get('cities/:cityId/army')
  @ApiOperation({ summary: 'Get the garrison composition for a city (all 7 unit type counts)' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiOkResponse({ type: ArmyDto, description: 'Current garrison unit counts' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getArmy(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getArmy(player.sub, cityId);
  }

  @Post('cities/:cityId/train')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a unit training order and deduct the resource cost' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiCreatedResponse({ type: TrainQueueItemDto, description: 'Training order enqueued' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or unit type not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({
    description: 'Invalid unit slug, training slot occupied, or insufficient resources',
  })
  enqueueTraining(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueTrainDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.militaryService.enqueueTraining(player.sub, cityId, dto);
  }

  @Get('cities/:cityId/train')
  @ApiOperation({ summary: 'Get the active training queue status for a city' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiOkResponse({ description: 'Active training queue item (null if idle)' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getTrainingQueue(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.militaryService.getTrainingQueue(player.sub, cityId);
  }

  @Get('cities/:cityId/marches')
  @ApiOperation({ summary: 'List active marches from a city (excludes completed marches)' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID' })
  @ApiOkResponse({ type: [MarchListItemDto], description: 'Active march list' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getMarches(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getMarches(player.sub, cityId);
  }

  @Post('cities/:cityId/march')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send an army on a march to target coordinates' })
  @ApiParam({ name: 'cityId', type: String, description: 'City UUID (origin of the march)' })
  @ApiCreatedResponse({
    type: SendMarchResponseDto,
    description: 'March created; units deducted from garrison',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or unit type not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  @ApiBadRequestResponse({
    description: 'Invalid coordinates, no units sent, insufficient garrison, or targeting own city',
  })
  sendMarch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: SendMarchDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.militaryService.sendMarch(player.sub, cityId, dto);
  }

  @Get('marches/:marchId')
  @ApiOperation({ summary: 'Get a single march by ID (must belong to the authenticated player)' })
  @ApiParam({ name: 'marchId', type: String, description: 'March UUID' })
  @ApiOkResponse({
    type: MarchDetailDto,
    description: 'Full march detail including loot and battle reference',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({
    description: 'March not found or does not belong to authenticated player',
  })
  getMarch(@Param('marchId', ParseUUIDPipe) marchId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getMarch(player.sub, marchId);
  }
}
