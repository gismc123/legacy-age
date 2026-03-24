import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CitiesService } from './cities.service';
import { CityDto } from './dto/city.dto';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('cities')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1/cities')
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  @Get()
  @ApiOperation({ summary: 'List all cities owned by the authenticated player' })
  @ApiOkResponse({ type: [CityDto], description: 'Array of city objects owned by the player' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  list(@CurrentPlayer() player: JwtPayload) {
    return this.citiesService.findByPlayer(player.sub);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single city by ID (must belong to authenticated player)' })
  @ApiParam({ name: 'id', type: String, description: 'City UUID' })
  @ApiOkResponse({ type: CityDto, description: 'City object returned' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentPlayer() player: JwtPayload) {
    return this.citiesService.findOne(id, player.sub);
  }
}
