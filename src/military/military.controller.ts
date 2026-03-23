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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MilitaryService } from './military.service';
import { EnqueueTrainDto } from './dto/enqueue-train.dto';
import { SendMarchDto } from './dto/send-march.dto';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('military')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1')
export class MilitaryController {
  constructor(private readonly militaryService: MilitaryService) {}

  @Get('cities/:cityId/army')
  @ApiOperation({ summary: 'Get garrison composition (all 7 unit type counts)' })
  getArmy(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getArmy(player.sub, cityId);
  }

  @Post('cities/:cityId/train')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Enqueue a unit training order' })
  enqueueTraining(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: EnqueueTrainDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.militaryService.enqueueTraining(player.sub, cityId, dto);
  }

  @Get('cities/:cityId/marches')
  @ApiOperation({ summary: 'List active marches from this city (excludes completed)' })
  getMarches(@Param('cityId', ParseUUIDPipe) cityId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getMarches(player.sub, cityId);
  }

  @Post('cities/:cityId/march')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send an army on a march to target coordinates' })
  sendMarch(
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() dto: SendMarchDto,
    @CurrentPlayer() player: JwtPayload,
  ) {
    return this.militaryService.sendMarch(player.sub, cityId, dto);
  }

  @Get('marches/:marchId')
  @ApiOperation({ summary: 'Get a single march by ID (must belong to authenticated player)' })
  getMarch(@Param('marchId', ParseUUIDPipe) marchId: string, @CurrentPlayer() player: JwtPayload) {
    return this.militaryService.getMarch(player.sub, marchId);
  }
}
