import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResourcesService } from './resources.service';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('resources')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1/cities')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Get(':id/resources')
  @ApiOperation({ summary: 'Resource balances and per-tick rates for a city' })
  getCityResources(@Param('id', ParseUUIDPipe) id: string, @CurrentPlayer() player: JwtPayload) {
    return this.resourcesService.getCityResources(id, player.sub);
  }
}
