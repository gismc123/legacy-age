import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CitiesService } from './cities.service';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('cities')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1/cities')
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  @Get()
  @ApiOperation({ summary: "List the player's cities" })
  list(@CurrentPlayer() player: JwtPayload) {
    return this.citiesService.findByPlayer(player.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single city' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentPlayer() player: JwtPayload) {
    return this.citiesService.findOne(id, player.sub);
  }
}
