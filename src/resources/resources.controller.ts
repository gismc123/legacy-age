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
import { ResourcesService } from './resources.service';
import { ResourcesResponseDto } from './dto/resources-response.dto';
import { JwtGuard, JwtPayload } from '../auth/jwt.guard';
import { CurrentPlayer } from '../auth/current-player.decorator';

@ApiTags('resources')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('v1/cities')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Get(':id/resources')
  @ApiOperation({
    summary: 'Get current resource balances and per-tick production rates for a city',
  })
  @ApiParam({ name: 'id', type: String, description: 'City UUID' })
  @ApiOkResponse({
    type: ResourcesResponseDto,
    description: 'Resource balances and per-tick rates',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiNotFoundResponse({ description: 'City or resource ledger not found' })
  @ApiForbiddenResponse({ description: 'City does not belong to the authenticated player' })
  getCityResources(@Param('id', ParseUUIDPipe) id: string, @CurrentPlayer() player: JwtPayload) {
    return this.resourcesService.getCityResources(id, player.sub);
  }
}
