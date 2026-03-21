import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/jwt.guard';
import { MapService } from './map.service';
import { ViewportQueryDto } from './dto/viewport-query.dto';
import { SearchQueryDto } from './dto/search-query.dto';

const MAX_VIEWPORT_CELLS = 10_000;

@ApiTags('map')
@Controller('v1/map')
@UseGuards(JwtGuard)
@ApiBearerAuth()
export class MapController {
  constructor(private readonly mapService: MapService) {}

  /**
   * GET /v1/map/view?x1=&y1=&x2=&y2=
   *
   * Returns all cells in the rectangular bounding box [x1,x2] × [y1,y2].
   * Maximum window: 10,000 cells (100×100). Each call is Redis-cached for 5 s.
   */
  @Get('view')
  @ApiOperation({
    summary: 'Viewport query — all cells in a bounding box',
    description:
      'Returns terrain, occupancy, and resource bonus for every cell in the requested window. ' +
      'Maximum window size is 10,000 cells. Responses are Redis-cached for 5 seconds.',
  })
  async viewport(@Query() query: ViewportQueryDto) {
    const { x1, y1, x2, y2 } = query;

    if (x2 < x1 || y2 < y1) {
      throw new BadRequestException('x2 must be ≥ x1 and y2 must be ≥ y1');
    }

    const cellCount = (x2 - x1 + 1) * (y2 - y1 + 1);
    if (cellCount > MAX_VIEWPORT_CELLS) {
      throw new BadRequestException({
        message: `Viewport exceeds maximum of ${MAX_VIEWPORT_CELLS} cells (requested ${cellCount})`,
        errorCode: 'map/viewport-too-large',
      });
    }

    return this.mapService.viewport(x1, y1, x2, y2);
  }

  /**
   * GET /v1/map/cell/:x/:y
   *
   * Returns full detail for a single cell, including barbarian camp data if present.
   * Not cached — PK lookup is < 3 ms.
   */
  @Get('cell/:x/:y')
  @ApiOperation({
    summary: 'Single cell detail — terrain, occupant, and barbarian camp',
  })
  @ApiParam({ name: 'x', type: Number, description: '0–799' })
  @ApiParam({ name: 'y', type: Number, description: '0–799' })
  async cell(@Param('x', ParseIntPipe) x: number, @Param('y', ParseIntPipe) y: number) {
    if (x < 0 || x > 799 || y < 0 || y > 799) {
      throw new BadRequestException('Coordinates must be in range 0–799');
    }
    const result = await this.mapService.cell(x, y);
    if (!result) throw new NotFoundException('Cell not found');
    return result;
  }

  /**
   * GET /v1/map/search?cx=&cy=&terrain=
   *
   * Finds the nearest empty, buildable cell to (cx, cy).
   * Optional terrain slug filters by terrain type.
   */
  @Get('search')
  @ApiOperation({
    summary: 'Find nearest empty buildable cell',
    description:
      'Returns the (x, y) of the empty buildable cell closest to the given centre point. ' +
      'Optionally filters by terrain slug. Returns 404 if no matching cell exists.',
  })
  async search(@Query() query: SearchQueryDto) {
    const result = await this.mapService.findNearestEmpty(query.cx, query.cy, query.terrain);
    if (!result) {
      throw new NotFoundException({
        message: 'No empty cell matching the requested criteria',
        errorCode: 'map/no-matching-cell',
      });
    }
    return result;
  }
}
